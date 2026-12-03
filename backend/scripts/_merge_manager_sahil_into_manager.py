"""Merge Manager sahil → Manager, assign Sahil to Manager, soft-delete custom role."""
from __future__ import annotations

import json
from datetime import datetime
from uuid import uuid4

from sqlalchemy import text

from app.db.session import SessionLocal

NOW = datetime.utcnow()
SAHIL_ID = "8b67a706-40d6-4906-9485-e0474788bdf0"
MANAGER_ID = "manager"
MANAGER_NAME = "Manager"
CUSTOM_ID = "role_1784815151373"
CUSTOM_NAME = "Manager sahil"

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
            access[mod] = {"enabled": on, "subPages": {}} if mod == "summary" else on
            continue
        full = legacy or ("VIEW" in actions) or ("access" in actions)
        sub = {t: (full or t in actions) for t in tabs}
        entry = {"enabled": any(sub.values()), "subPages": sub}
        if mod == "dataLock":
            entry["capability"] = True
        access[mod] = entry
    return access


db = SessionLocal()
try:
    custom_rows = db.execute(
        text(
            """
            SELECT resource, action, page_tab, granted
            FROM crm_permissions
            WHERE deleted_at IS NULL AND roleId=:rid
            """
        ),
        {"rid": CUSTOM_ID},
    ).mappings().all()
    manager_rows = db.execute(
        text(
            """
            SELECT resource, action, page_tab, granted
            FROM crm_permissions
            WHERE deleted_at IS NULL AND roleId=:rid
            """
        ),
        {"rid": MANAGER_ID},
    ).mappings().all()

    existing = {(r["resource"], r["action"]) for r in manager_rows}
    copied = 0
    for r in custom_rows:
        key = (r["resource"], r["action"])
        if key in existing:
            continue
        if r["granted"] in (0, False):
            continue
        pid = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO crm_permissions
                  (id, status, roleId, resource, module, action, page_tab, granted,
                   created_at, updated_at, deleted_at)
                VALUES
                  (:id, 'active', :rid, :resource, :module, :action, :page_tab, 1,
                   :now, :now, NULL)
                """
            ),
            {
                "id": pid,
                "rid": MANAGER_ID,
                "resource": r["resource"],
                "module": r["resource"],
                "action": r["action"],
                "page_tab": r["page_tab"] or r["action"],
                "now": NOW,
            },
        )
        existing.add(key)
        copied += 1
        print("COPY_TO_MANAGER", key)

    # Ensure dataLock exists on Manager
    if ("dataLock", "lockUnlock") not in existing:
        pid = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO crm_permissions
                  (id, status, roleId, resource, module, action, page_tab, granted,
                   created_at, updated_at, deleted_at)
                VALUES
                  (:id, 'active', :rid, 'dataLock', 'dataLock', 'lockUnlock', 'lockUnlock', 1,
                   :now, :now, NULL)
                """
            ),
            {"id": pid, "rid": MANAGER_ID, "now": NOW},
        )
        print("INSERT dataLock on Manager")
        copied += 1

    print("COPIED", copied)

    # Soft-delete custom role permissions + role
    db.execute(
        text(
            """
            UPDATE crm_permissions
            SET deleted_at=:now, updated_at=:now, status='deleted'
            WHERE roleId=:rid AND deleted_at IS NULL
            """
        ),
        {"now": NOW, "rid": CUSTOM_ID},
    )
    db.execute(
        text(
            """
            UPDATE crm_roles
            SET deleted_at=:now, updated_at=:now, status='deleted',
                name=CONCAT(name, '__deleted__', LEFT(id, 8))
            WHERE id=:rid AND deleted_at IS NULL
            """
        ),
        {"now": NOW, "rid": CUSTOM_ID},
    )
    print("SOFT_DELETED_CUSTOM_ROLE")

    # Reassign any profiles still on Manager sahil
    db.execute(
        text(
            """
            UPDATE crm_profiles
            SET role=:rname, roleId=:rid, updated_at=:now
            WHERE deleted_at IS NULL
              AND (
                roleId=:old_rid
                OR LOWER(TRIM(COALESCE(role,''))) LIKE '%manager sahil%'
              )
            """
        ),
        {"rname": MANAGER_NAME, "rid": MANAGER_ID, "old_rid": CUSTOM_ID, "now": NOW},
    )

    # Refresh Manager grants after copy
    manager_rows = db.execute(
        text(
            """
            SELECT resource, action, page_tab, granted
            FROM crm_permissions
            WHERE deleted_at IS NULL AND roleId=:rid
            """
        ),
        {"rid": MANAGER_ID},
    ).mappings().all()
    codes = codes_from_rows(manager_rows)
    page_access = page_access_from_rows(manager_rows)
    print("MANAGER_CODES", len(codes), "HAS_LOCK", "DATA_LOCK_LOCKUNLOCK" in codes)

    db.execute(
        text(
            """
            UPDATE crm_profiles
            SET role=:rname, roleId=:rid, permissions=:perms, updated_at=:now
            WHERE id=:id
            """
        ),
        {
            "rname": MANAGER_NAME,
            "rid": MANAGER_ID,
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
        {"rname": MANAGER_NAME, "now": NOW, "id": SAHIL_ID},
    )

    payload = json.dumps(page_access)
    # id column is often VARCHAR(36); full "visibility_<uuid>" truncates — match by userId
    existing_vis = db.execute(
        text(
            """
            SELECT id FROM crm_user_page_visibility
            WHERE userId=:uid
            ORDER BY (deleted_at IS NULL) DESC, updated_at DESC
            LIMIT 1
            """
        ),
        {"uid": SAHIL_ID},
    ).first()
    if existing_vis:
        db.execute(
            text(
                """
                UPDATE crm_user_page_visibility
                SET pageAccess=:pa, userId=:uid, updated_at=:now, deleted_at=NULL
                WHERE id=:id
                """
            ),
            {"pa": payload, "uid": SAHIL_ID, "now": NOW, "id": existing_vis[0]},
        )
        print("VIS_UPDATED", existing_vis[0])
    else:
        # Keep id <= 36 chars for MySQL PK
        vis_id = f"vis_{SAHIL_ID}"[:36]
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
        print("VIS_INSERTED", vis_id)

    db.commit()
    after = db.execute(
        text("SELECT id, name, role, roleId, permissions FROM crm_profiles WHERE id=:id"),
        {"id": SAHIL_ID},
    ).mappings().first()
    perms = json.loads(after["permissions"] or "[]")
    print(
        "SAHIL_AFTER",
        {
            "role": after["role"],
            "roleId": after["roleId"],
            "n": len(perms),
            "has_DATA_LOCK": "DATA_LOCK_LOCKUNLOCK" in perms,
        },
    )
    leftover = db.execute(
        text(
            """
            SELECT id, name, deleted_at FROM crm_roles
            WHERE id=:rid OR LOWER(name) LIKE '%manager sahil%'
            """
        ),
        {"rid": CUSTOM_ID},
    ).mappings().all()
    print("ROLE_ROWS", [dict(r) for r in leftover])
    print("DONE")
finally:
    db.close()
