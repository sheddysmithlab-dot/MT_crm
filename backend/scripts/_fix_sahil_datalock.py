"""Diagnose + fix Sahil profile Data Lock permission sync."""
from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import text

from app.db.session import SessionLocal

NOW = datetime.utcnow()
APPLY = True  # sync profile when role has dataLock


def as_list(val):
    if val is None:
        return []
    if isinstance(val, list):
        return val
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return []
        try:
            parsed = json.loads(s)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
        return [x.strip() for x in s.split(",") if x.strip()]
    return []


db = SessionLocal()
try:
    roles = db.execute(
        text("SELECT id, name FROM crm_roles WHERE deleted_at IS NULL")
    ).mappings().all()
    print("ROLES")
    for r in roles:
        print(" ", dict(r))

    sahil_role = None
    for r in roles:
        name = (r["name"] or "").strip().lower()
        if "sahil" in name:
            sahil_role = r
            break

    profiles = db.execute(
        text(
            """
            SELECT id, name, email, role, roleId, permissions, status
            FROM crm_profiles
            WHERE deleted_at IS NULL
              AND (
                LOWER(COALESCE(name,'')) LIKE '%sahil%'
                OR LOWER(COALESCE(email,'')) LIKE '%sahil%'
                OR LOWER(COALESCE(role,'')) LIKE '%sahil%'
              )
            """
        )
    ).mappings().all()
    print("PROFILES", len(profiles))
    for p in profiles:
        d = dict(p)
        codes = as_list(d.get("permissions"))
        d["permissions_count"] = len(codes)
        d["has_DATA_LOCK"] = any("DATA_LOCK" in str(c).upper() for c in codes)
        d["permissions_sample"] = codes[:8]
        print(d)

    users = db.execute(
        text(
            """
            SELECT id, email, name, role, status
            FROM crm_users
            WHERE deleted_at IS NULL
              AND (
                LOWER(COALESCE(email,'')) LIKE '%sahil%'
                OR LOWER(COALESCE(name,'')) LIKE '%sahil%'
              )
            """
        )
    ).mappings().all()
    print("USERS", [dict(u) for u in users])

    # Also find profiles whose role name matches Manager sahil even if name isn't sahil
    if sahil_role:
        rid = sahil_role["id"]
        rname = sahil_role["name"]
        print("SAHIL_ROLE", dict(sahil_role))
        perms = db.execute(
            text(
                """
                SELECT id, resource, action, page_tab, granted
                FROM crm_permissions
                WHERE deleted_at IS NULL AND roleId=:rid
                ORDER BY resource, action
                """
            ),
            {"rid": rid},
        ).mappings().all()
        dl = [dict(p) for p in perms if p["resource"] == "dataLock"]
        print("ROLE_PERM_COUNT", len(perms), "dataLock", dl)

        matched = db.execute(
            text(
                """
                SELECT id, name, email, role, roleId, permissions
                FROM crm_profiles
                WHERE deleted_at IS NULL
                  AND (
                    roleId=:rid
                    OR LOWER(TRIM(COALESCE(role,''))) = LOWER(TRIM(:rname))
                  )
                """
            ),
            {"rid": rid, "rname": rname},
        ).mappings().all()
        print("MATCHED_PROFILES", len(matched))
        for p in matched:
            codes = as_list(p.get("permissions"))
            print(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "email": p["email"],
                    "role": p["role"],
                    "roleId": p["roleId"],
                    "has_DATA_LOCK": any("DATA_LOCK" in str(c).upper() for c in codes),
                    "n_codes": len(codes),
                }
            )

        # Build codes from role permission rows (same as frontend)
        codes = []
        modules = set()
        for row in perms:
            if row["granted"] in (0, False):
                continue
            resource = row["resource"]
            action = row["action"]
            if not resource or not action:
                continue
            prefix = {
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
            }.get(resource, str(resource).upper())
            act = "".join(ch if ch.isalnum() else "_" for ch in str(action).upper())
            while "__" in act:
                act = act.replace("__", "_")
            codes.append(f"{prefix}_{act}")
            modules.add(resource)
        for resource in modules:
            prefix = {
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
            }.get(resource, str(resource).upper())
            codes.append(f"{prefix}_VIEW")
        codes = sorted(set(codes))
        print("BUILT_CODES_HAS_LOCK", "DATA_LOCK_LOCKUNLOCK" in codes, "n=", len(codes))

        if APPLY and matched:
            for p in matched:
                db.execute(
                    text(
                        """
                        UPDATE crm_profiles
                        SET permissions=:perms, roleId=:rid, role=:rname, updated_at=:now
                        WHERE id=:id
                        """
                    ),
                    {
                        "perms": json.dumps(codes),
                        "rid": rid,
                        "rname": rname,
                        "now": NOW,
                        "id": p["id"],
                    },
                )
                print("UPDATED_PROFILE", p["id"], p["name"], p["email"])
            db.commit()
            print("COMMITTED")
        else:
            db.rollback()
            print("NO_MATCH_OR_DRY")
    else:
        print("NO_SAHIL_ROLE_FOUND")
finally:
    db.close()
