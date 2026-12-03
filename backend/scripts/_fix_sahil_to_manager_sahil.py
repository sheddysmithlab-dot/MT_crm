"""Assign Sahil Patel → Manager sahil role and sync permissions incl. Data Lock."""
from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import text

from app.db.session import SessionLocal

NOW = datetime.utcnow()
SAHIL_ID = "8b67a706-40d6-4906-9485-e0474788bdf0"
ROLE_ID = "role_1784815151373"
ROLE_NAME = "Manager sahil"

PREFIX = {
    "dashboard": "DASHBOARD",
    "jobs": "JOBS",
    "om": "OM",
    "customer": "CUSTOMER",
    "vendors": "VENDOR",
    "labour": "LABOUR",
    "supplier": "SUPPLIER",
    "inventory": "INVENTORY",
    "accounts": "ACCOUNTS",
    "summary": "SUMMARY",
    "settings": "SETTINGS",
    "dailyTasks": "DAILY_TASKS",
    "approvals": "APPROVALS",
    "dataLock": "DATA_LOCK",
}

# Mirror frontend MODULE_PAGE_TABS for pageAccess build
MODULE_TABS = {
    "dashboard": ["access"],
    "jobs": ["inspectionStep", "estimateStep", "jobSheetStep", "chalanStep", "invoiceStep", "whatsAppData"],
    "om": ["overall", "waitingApproval", "holdForMaterial", "workInProgress", "completed", "parkingStatus", "incentiveReport"],
    "customer": ["addCustomer", "customerDetailsTab", "leadsTab", "customerLedgerTab", "overallCreditLedgerTab", "whatsAppData"],
    "vendors": ["vendorDetailsTab", "vendorLedgerTab", "whatsAppData"],
    "labour": ["labourDetailsTab", "labourLedgerTab", "whatsAppData"],
    "supplier": ["supplierDetailsTab", "supplierLedgerTab", "whatsAppData"],
    "inventory": ["stockTab", "stockMovements", "categoryManager"],
    "accounts": ["purchase", "voucher", "otherExpenses", "invoice", "challan", "sellchallan", "cashReceipt", "gstledger", "whatsAppData"],
    "summary": ["access"],
    "dailyTasks": ["access"],
    "approvals": ["inbox", "request", "sent", "history"],
    "dataLock": ["lockUnlock"],
    "settings": [
        "general", "myProfile", "companyMaster", "rateListMemory", "userManagement",
        "branchManagement", "security", "etimeoffice", "whatsappExtension", "auditLogs",
        "bugReports", "about",
    ],
}


def codes_from_rows(rows):
    codes = []
    modules = set()
    for row in rows:
        if row["granted"] in (0, False):
            continue
        resource = row["resource"]
        action = row["action"]
        if not resource or not action:
            continue
        prefix = PREFIX.get(resource, str(resource).upper())
        act = "".join(ch if ch.isalnum() else "_" for ch in str(action).upper())
        while "__" in act:
            act = act.replace("__", "_")
        codes.append(f"{prefix}_{act}")
        modules.add(resource)
    for resource in modules:
        prefix = PREFIX.get(resource, str(resource).upper())
        codes.append(f"{prefix}_VIEW")
    return sorted(set(codes))


def page_access_from_rows(rows):
    by = {}
    for row in rows:
        if row["granted"] in (0, False):
            continue
        by.setdefault(row["resource"], set()).add(row["action"])
    access = {}
    for mod, tabs in MODULE_TABS.items():
        actions = by.get(mod, set())
        legacy = bool(actions & {"VIEW", "CREATE", "EDIT", "DELETE"})
        if mod in ("dashboard", "dailyTasks", "summary"):
            on = legacy or ("access" in actions) or ("VIEW" in actions) or bool(actions & set(tabs))
            if mod == "summary":
                access[mod] = {"enabled": on, "subPages": {}}
            else:
                access[mod] = on
            continue
        full = legacy or ("VIEW" in actions) or ("access" in actions)
        sub = {t: (full or t in actions) for t in tabs}
        enabled = any(sub.values())
        entry = {"enabled": enabled, "subPages": sub}
        if mod == "dataLock":
            entry["capability"] = True
        access[mod] = entry
    return access


db = SessionLocal()
try:
    rows = db.execute(
        text(
            """
            SELECT resource, action, granted
            FROM crm_permissions
            WHERE deleted_at IS NULL AND roleId=:rid
            """
        ),
        {"rid": ROLE_ID},
    ).mappings().all()
    codes = codes_from_rows(rows)
    page_access = page_access_from_rows(rows)
    print("CODES", len(codes), "HAS_LOCK", "DATA_LOCK_LOCKUNLOCK" in codes)
    print("dataLock pageAccess", page_access.get("dataLock"))

    before = db.execute(
        text("SELECT id, name, email, role, roleId, permissions FROM crm_profiles WHERE id=:id"),
        {"id": SAHIL_ID},
    ).mappings().first()
    print("BEFORE", dict(before) if before else None)

    db.execute(
        text(
            """
            UPDATE crm_profiles
            SET role=:rname, roleId=:rid, permissions=:perms, updated_at=:now
            WHERE id=:id
            """
        ),
        {
            "rname": ROLE_NAME,
            "rid": ROLE_ID,
            "perms": json.dumps(codes),
            "now": NOW,
            "id": SAHIL_ID,
        },
    )
    db.execute(
        text(
            """
            UPDATE crm_users
            SET role=:rname, updated_at=:now
            WHERE id=:id AND deleted_at IS NULL
            """
        ),
        {"rname": ROLE_NAME, "now": NOW, "id": SAHIL_ID},
    )

    vis_id = f"visibility_{SAHIL_ID}"
    existing = db.execute(
        text("SELECT id FROM crm_user_page_visibility WHERE id=:id"),
        {"id": vis_id},
    ).first()
    payload = json.dumps(page_access)
    if existing:
        # column may be pageAccess / page_access / data_json depending on schema
        cols = {
            r["Field"]
            for r in db.execute(text("SHOW COLUMNS FROM crm_user_page_visibility")).mappings()
        }
        print("VIS_COLS", sorted(cols))
        if "pageAccess" in cols:
            db.execute(
                text(
                    """
                    UPDATE crm_user_page_visibility
                    SET pageAccess=:pa, userId=:uid, updated_at=:now, deleted_at=NULL
                    WHERE id=:id
                    """
                ),
                {"pa": payload, "uid": SAHIL_ID, "now": NOW, "id": vis_id},
            )
        elif "page_access" in cols:
            db.execute(
                text(
                    """
                    UPDATE crm_user_page_visibility
                    SET page_access=:pa, userId=:uid, updated_at=:now, deleted_at=NULL
                    WHERE id=:id
                    """
                ),
                {"pa": payload, "uid": SAHIL_ID, "now": NOW, "id": vis_id},
            )
        else:
            db.execute(
                text(
                    """
                    UPDATE crm_user_page_visibility
                    SET data_json=:pa, userId=:uid, updated_at=:now, deleted_at=NULL
                    WHERE id=:id
                    """
                ),
                {"pa": json.dumps({"pageAccess": page_access}), "uid": SAHIL_ID, "now": NOW, "id": vis_id},
            )
    else:
        cols = {
            r["Field"]
            for r in db.execute(text("SHOW COLUMNS FROM crm_user_page_visibility")).mappings()
        }
        print("VIS_COLS", sorted(cols))
        if "pageAccess" in cols:
            db.execute(
                text(
                    """
                    INSERT INTO crm_user_page_visibility
                      (id, userId, pageAccess, created_at, updated_at, deleted_at)
                    VALUES (:id, :uid, :pa, :now, :now, NULL)
                    """
                ),
                {"id": vis_id, "uid": SAHIL_ID, "pa": payload, "now": NOW},
            )
        elif "page_access" in cols:
            db.execute(
                text(
                    """
                    INSERT INTO crm_user_page_visibility
                      (id, userId, page_access, created_at, updated_at, deleted_at)
                    VALUES (:id, :uid, :pa, :now, :now, NULL)
                    """
                ),
                {"id": vis_id, "uid": SAHIL_ID, "pa": payload, "now": NOW},
            )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO crm_user_page_visibility
                      (id, userId, data_json, created_at, updated_at, deleted_at)
                    VALUES (:id, :uid, :pa, :now, :now, NULL)
                    """
                ),
                {
                    "id": vis_id,
                    "uid": SAHIL_ID,
                    "pa": json.dumps({"pageAccess": page_access}),
                    "now": NOW,
                },
            )

    db.commit()
    after = db.execute(
        text("SELECT id, name, email, role, roleId, permissions FROM crm_profiles WHERE id=:id"),
        {"id": SAHIL_ID},
    ).mappings().first()
    perms = json.loads(after["permissions"] or "[]")
    print(
        "AFTER",
        {
            "role": after["role"],
            "roleId": after["roleId"],
            "n": len(perms),
            "has_DATA_LOCK": "DATA_LOCK_LOCKUNLOCK" in perms,
        },
    )
    print("DONE")
finally:
    db.close()
