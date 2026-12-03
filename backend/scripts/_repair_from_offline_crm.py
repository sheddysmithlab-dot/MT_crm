"""Reconcile live ledgers to offline Electron CRM for clear gaps.

Scope:
  LABOUR May-Aug:
    - restore soft-deleted rows that still exist in offline
    - insert missing offline ids
    - BASHARAT Jul-21 dual 9000 same vehicle: restore only ONE
    - skip Akram Sep (offline is 2x live — offline has doubles)
  VENDOR May-Jul (skip SHANU — PDF already reconciled):
    - update same-id credit/debit amounts to offline values
    - restore soft-deleted offline rows when no live twin (date+veh+amount)

Usage:
  python /tmp/_repair_from_offline_crm.py
  python /tmp/_repair_from_offline_crm.py apply
"""
from __future__ import annotations

import json
import re
import sys
import uuid
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from sqlalchemy import text

from app.db.session import SessionLocal

APPLY = "apply" in sys.argv
NOW = datetime.utcnow()
OFFLINE = Path("/tmp/offline_crm")
SKIP_VENDOR = {"d6ffb705-755a-4fbb-8ef7-104ff37b565d"}
LABOUR_TO = "2026-08-31"
VENDOR_TO = "2026-07-31"
FROM_D = "2026-05-01"


def load_list(path: Path):
    raw = json.loads(path.read_text(encoding="utf-8"))
    return raw if isinstance(raw, list) else []


def money(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


def veh_key(s):
    raw = str(s or "").upper()
    toks = re.findall(r"[A-Z0-9]+", raw)
    digits = [t for t in toks if t.isdigit() and len(t) >= 3]
    if digits:
        return digits[-1][-4:]
    joined = "".join(toks)
    return joined[-8:] if joined else ""


def jsonable(obj):
    if isinstance(obj, dict):
        return {k: jsonable(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [jsonable(v) for v in obj]
    if hasattr(obj, "isoformat"):
        return obj.isoformat()
    if type(obj).__name__ == "Decimal":
        return float(obj)
    return obj


db = SessionLocal()
actions = []
backup = []
try:
    off_l = [
        r
        for r in load_list(OFFLINE / "labour" / "labour_ledger_entries.json")
        if FROM_D <= day(r.get("entry_date")) <= LABOUR_TO
    ]
    off_v = [
        r
        for r in load_list(OFFLINE / "vendors" / "vendor_ledger_entries.json")
        if FROM_D <= day(r.get("entry_date")) <= VENDOR_TO
        and r.get("vendor_id") not in SKIP_VENDOR
    ]

    live_l = {
        r["id"]: dict(r)
        for r in db.execute(
            text(
                """
                SELECT id, labour_id, entry_date, deleted_at, status,
                       credit_amount, debit_amount, credit, debit,
                       entry_type, particulars, notes, payment_mode,
                       reference_type, reference_id, vehicle_no, work
                FROM crm_labour_ledger_entries
                WHERE LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                """
            ),
            {"a": FROM_D, "b": LABOUR_TO},
        ).mappings()
    }
    live_v = {
        r["id"]: dict(r)
        for r in db.execute(
            text(
                """
                SELECT id, vendor_id, entry_date, deleted_at, status,
                       credit_amount, debit_amount, credit, debit,
                       entry_type, particulars, work, vehicle_no,
                       reference_type, reference_id, payment_mode, owner_name, wheeler
                FROM crm_vendor_ledger_entries
                WHERE LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                """
            ),
            {"a": FROM_D, "b": VENDOR_TO},
        ).mappings()
    }

    # ---- LABOUR restore / insert ----
    # Prefer unique: for same labour+date+veh+credit job_sheet soft-deleted twins, keep earliest id
    basharat_jul21 = []
    labour_touch = set()

    for r in off_l:
        rid = r.get("id")
        if not rid:
            continue
        lid = r.get("labour_id")
        d = day(r.get("entry_date"))
        cr = money(r.get("credit_amount"))
        dr = money(r.get("debit_amount"))
        et = str(r.get("entry_type") or "")
        # skip obvious offline-only fudge outside range already filtered

        live = live_l.get(rid)
        if live is None:
            # corrupt offline rows reused master labour id — insert under stable derived id
            new_id = rid
            if rid == lid:
                new_id = str(
                    uuid.uuid5(
                        uuid.NAMESPACE_URL,
                        f"offline-labour:{lid}:{d}:{et}:{cr}:{dr}:{r.get('particulars') or ''}",
                    )
                )
            if new_id in live_l and live_l[new_id].get("deleted_at") is None:
                actions.append(
                    {
                        "op": "labour_skip_already",
                        "id": new_id,
                        "labour_id": lid,
                        "date": d,
                    }
                )
                continue
            actions.append(
                {
                    "op": "labour_insert",
                    "id": new_id,
                    "from_id": rid,
                    "labour_id": lid,
                    "date": d,
                    "cr": cr,
                    "dr": dr,
                    "etype": et,
                }
            )
            labour_touch.add(lid)
            if APPLY:
                if new_id in live_l and live_l[new_id].get("deleted_at") is not None:
                    db.execute(
                        text(
                            """
                            UPDATE crm_labour_ledger_entries
                            SET deleted_at=NULL, status='active', updated_at=:now,
                                credit_amount=:c, debit_amount=:d, credit=:c, debit=:d,
                                particulars=COALESCE(:p, particulars), notes=COALESCE(:n, notes)
                            WHERE id=:id
                            """
                        ),
                        {
                            "now": NOW,
                            "c": cr,
                            "d": dr,
                            "p": r.get("particulars"),
                            "n": r.get("notes"),
                            "id": new_id,
                        },
                    )
                else:
                    db.execute(
                        text(
                            """
                            INSERT INTO crm_labour_ledger_entries
                              (id, labour_id, entry_date, entry_type, particulars, notes,
                               credit_amount, debit_amount, credit, debit, payment_mode,
                               reference_type, reference_id, vehicle_no, work,
                               status, created_at, updated_at, deleted_at)
                            VALUES
                              (:id, :labour_id, :entry_date, :entry_type, :particulars, :notes,
                               :credit_amount, :debit_amount, :credit, :debit, :payment_mode,
                               :reference_type, :reference_id, :vehicle_no, :work,
                               'active', :now, :now, NULL)
                            """
                        ),
                        {
                            "id": new_id,
                            "labour_id": lid,
                            "entry_date": d,
                            "entry_type": et or None,
                            "particulars": r.get("particulars"),
                            "notes": r.get("notes"),
                            "credit_amount": cr,
                            "debit_amount": dr,
                            "credit": cr,
                            "debit": dr,
                            "payment_mode": r.get("payment_mode"),
                            "reference_type": r.get("reference_type"),
                            "reference_id": r.get("reference_id"),
                            "vehicle_no": r.get("vehicle_no"),
                            "work": r.get("work"),
                            "now": NOW,
                        },
                    )
            continue

        if live.get("deleted_at") is None:
            continue

        # soft-deleted on live — restore unless basharat twin pair
        if (
            lid == "5bef545c-64d4-4ee6-96cc-fb3107e48c9a"
            and d == "2026-07-21"
            and abs(cr - 9000) < 0.05
            and "9818" in str(rid)
        ):
            basharat_jul21.append(r)
            continue

        backup.append({"op": "labour_restore", "live": live, "offline": r})
        actions.append(
            {
                "op": "labour_restore",
                "id": rid,
                "labour_id": lid,
                "date": d,
                "cr": cr,
                "dr": dr,
                "etype": et,
            }
        )
        labour_touch.add(lid)
        if APPLY:
            db.execute(
                text(
                    """
                    UPDATE crm_labour_ledger_entries
                    SET deleted_at=NULL, status='active', updated_at=:now,
                        credit_amount=:c, debit_amount=:d, credit=:c, debit=:d,
                        particulars=COALESCE(:p, particulars),
                        notes=COALESCE(:n, notes)
                    WHERE id=:id
                    """
                ),
                {
                    "now": NOW,
                    "c": cr,
                    "d": dr,
                    "p": r.get("particulars"),
                    "n": r.get("notes"),
                    "id": rid,
                },
            )

    # BASHARAT Jul 21: restore only one if live has no active 9818/9000 that day
    if basharat_jul21:
        active = db.execute(
            text(
                """
                SELECT id FROM crm_labour_ledger_entries
                WHERE labour_id='5bef545c-64d4-4ee6-96cc-fb3107e48c9a'
                  AND deleted_at IS NULL
                  AND LEFT(CAST(entry_date AS CHAR),10)='2026-07-21'
                  AND COALESCE(credit_amount, credit, 0) BETWEEN 8999 AND 9001
                  AND (id LIKE '%9818%' OR vehicle_no LIKE '%9818%')
                """
            )
        ).mappings().all()
        pick = sorted(basharat_jul21, key=lambda x: str(x.get("id")))[0]
        if active:
            actions.append(
                {
                    "op": "labour_skip_twin",
                    "id": pick["id"],
                    "reason": "live already has 9818/9000",
                    "active": [a["id"] for a in active],
                }
            )
        else:
            actions.append(
                {
                    "op": "labour_restore_one_twin",
                    "id": pick["id"],
                    "skipped": [x["id"] for x in basharat_jul21 if x["id"] != pick["id"]],
                }
            )
            labour_touch.add("5bef545c-64d4-4ee6-96cc-fb3107e48c9a")
            if APPLY:
                db.execute(
                    text(
                        """
                        UPDATE crm_labour_ledger_entries
                        SET deleted_at=NULL, status='active', updated_at=:now,
                            credit_amount=9000, debit_amount=0, credit=9000, debit=0
                        WHERE id=:id
                        """
                    ),
                    {"now": NOW, "id": pick["id"]},
                )

    # ---- VENDOR amount update + restore ----
    vendor_touch = set()
    live_active_index = defaultdict(list)
    for lid, row in live_v.items():
        if row.get("deleted_at") is not None:
            continue
        if row.get("vendor_id") in SKIP_VENDOR:
            continue
        vk = veh_key(row.get("vehicle_no"))
        cr = money(row.get("credit_amount")) or money(row.get("credit"))
        if cr > 0:
            live_active_index[(row["vendor_id"], day(row.get("entry_date")), vk, round(cr, 2))].append(row)

    for r in off_v:
        rid = r.get("id")
        if not rid:
            continue
        vid = r.get("vendor_id")
        d = day(r.get("entry_date"))
        cr = money(r.get("credit_amount")) or money(r.get("credit"))
        dr = money(r.get("debit_amount")) or money(r.get("debit"))
        live = live_v.get(rid)

        if live is None:
            actions.append({"op": "vendor_missing_skip", "id": rid, "vendor_id": vid, "date": d})
            continue

        if live.get("deleted_at") is not None:
            # restore only if no active row already for same vendor+date+vehicle
            # (live may keep % amount while offline soft-deleted full amount)
            vk = veh_key(r.get("vehicle_no"))
            any_same_veh = []
            if cr > 0 and vk:
                for (vid2, d2, vk2, _amt), rows in live_active_index.items():
                    if vid2 == vid and d2 == d and vk2 == vk:
                        any_same_veh.extend(rows)
            key = (vid, d, vk, round(cr, 2))
            if any_same_veh:
                actions.append(
                    {
                        "op": "vendor_skip_restore_veh_exists",
                        "id": rid,
                        "key": list(key),
                        "active": [x["id"] for x in any_same_veh],
                    }
                )
                continue
            if cr > 0 and live_active_index.get(key):
                actions.append(
                    {
                        "op": "vendor_skip_restore_twin_exists",
                        "id": rid,
                        "key": list(key),
                        "active": [x["id"] for x in live_active_index[key]],
                    }
                )
                continue
            backup.append({"op": "vendor_restore", "live": live, "offline": r})
            actions.append(
                {
                    "op": "vendor_restore",
                    "id": rid,
                    "vendor_id": vid,
                    "date": d,
                    "cr": cr,
                    "dr": dr,
                }
            )
            vendor_touch.add(vid)
            if APPLY:
                db.execute(
                    text(
                        """
                        UPDATE crm_vendor_ledger_entries
                        SET deleted_at=NULL, status='active', updated_at=:now,
                            credit_amount=:c, debit_amount=:d, credit=:c, debit=:d,
                            work=COALESCE(:w, work), particulars=COALESCE(:p, particulars),
                            synced_from='offline_crm_repair'
                        WHERE id=:id
                        """
                    ),
                    {
                        "now": NOW,
                        "c": cr,
                        "d": dr,
                        "w": r.get("work"),
                        "p": r.get("particulars"),
                        "id": rid,
                    },
                )
            continue

        # amount mismatch update (work credits mainly)
        lc = money(live.get("credit_amount")) or money(live.get("credit"))
        ld = money(live.get("debit_amount")) or money(live.get("debit"))
        if abs(lc - cr) > 0.05 or abs(ld - dr) > 0.05:
            # don't change payment debits via offline if live already matched payments
            if dr > 0 and cr == 0 and abs(ld - dr) < 0.05:
                continue
            backup.append({"op": "vendor_amt", "live": live, "offline": r})
            actions.append(
                {
                    "op": "vendor_amt",
                    "id": rid,
                    "vendor_id": vid,
                    "date": d,
                    "old_c": lc,
                    "new_c": cr,
                    "old_d": ld,
                    "new_d": dr,
                }
            )
            vendor_touch.add(vid)
            if APPLY:
                db.execute(
                    text(
                        """
                        UPDATE crm_vendor_ledger_entries
                        SET credit_amount=:c, debit_amount=:d, credit=:c, debit=:d,
                            updated_at=:now, synced_from='offline_crm_repair'
                        WHERE id=:id AND deleted_at IS NULL
                        """
                    ),
                    {"c": cr, "d": dr, "now": NOW, "id": rid},
                )

    def recalc_vendor(vid):
        opening = db.execute(
            text("SELECT opening_balance FROM crm_vendors WHERE id=:id"), {"id": vid}
        ).scalar()
        if opening is None:
            actions.append({"op": "vendor_balance_skip", "vendor_id": vid})
            return
        tot = db.execute(
            text(
                """
                SELECT COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                       COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                FROM crm_vendor_ledger_entries
                WHERE vendor_id=:id AND deleted_at IS NULL
                  AND LOWER(COALESCE(particulars,'')) <> 'opening balance'
                  AND LOWER(COALESCE(reference_type,'')) <> 'opening'
                """
            ),
            {"id": vid},
        ).mappings().first()
        bal = float(opening or 0) + float(tot["c"]) - float(tot["d"])
        if APPLY:
            db.execute(
                text("UPDATE crm_vendors SET current_balance=:b, updated_at=:now WHERE id=:id"),
                {"b": bal, "now": NOW, "id": vid},
            )
        actions.append(
            {
                "op": "vendor_balance",
                "vendor_id": vid,
                "opening": float(opening or 0),
                "credit": float(tot["c"]),
                "debit": float(tot["d"]),
                "current": bal,
            }
        )

    def recalc_labour(lid):
        opening = db.execute(
            text("SELECT opening_balance FROM crm_labour WHERE id=:id"), {"id": lid}
        ).scalar()
        if opening is None:
            actions.append({"op": "labour_balance_skip", "labour_id": lid})
            return
        tot = db.execute(
            text(
                """
                SELECT COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                       COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                FROM crm_labour_ledger_entries
                WHERE labour_id=:id AND deleted_at IS NULL
                """
            ),
            {"id": lid},
        ).mappings().first()
        bal = float(opening or 0) + float(tot["c"]) - float(tot["d"])
        if APPLY:
            db.execute(
                text("UPDATE crm_labour SET current_balance=:b, updated_at=:now WHERE id=:id"),
                {"b": bal, "now": NOW, "id": lid},
            )
        actions.append(
            {
                "op": "labour_balance",
                "labour_id": lid,
                "opening": float(opening or 0),
                "credit": float(tot["c"]),
                "debit": float(tot["d"]),
                "current": bal,
            }
        )

    if APPLY:
        for vid in sorted(vendor_touch):
            recalc_vendor(vid)
        for lid in sorted(labour_touch):
            recalc_labour(lid)
        db.commit()
        path = "/tmp/_backup_offline_crm_repair_2026-11-16.json"
        with open(path, "w", encoding="utf-8") as f:
            json.dump(
                {"when": NOW.isoformat(), "backup": jsonable(backup), "actions": jsonable(actions)},
                f,
                ensure_ascii=False,
                indent=2,
            )
        print("BACKUP", path)
    else:
        for vid in sorted(vendor_touch):
            recalc_vendor(vid)
        for lid in sorted(labour_touch):
            recalc_labour(lid)
        db.rollback()
        print("DRY_RUN")

    by_op = defaultdict(int)
    for a in actions:
        by_op[a["op"]] += 1
    print("ACTIONS", len(actions))
    print("BY_OP", dict(by_op))
    for a in actions:
        if a["op"] in ("vendor_balance", "labour_balance"):
            print(a)
        elif a["op"].endswith("skip") or "skip" in a["op"]:
            print(a)
        else:
            print(a)
finally:
    db.close()
