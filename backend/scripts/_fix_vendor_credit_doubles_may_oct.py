"""Soft-delete May–Oct vendor CREDIT doubles (same vendor+date+vehicle+work+amount)."""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from app.db.session import SessionLocal
from app.db.models_module_lists import VendorLedgerEntry
from app.db.models_extra import Vendor


def day(v) -> str:
    return str(v or "")[:10]


def norm(s) -> str:
    return " ".join(str(s or "").lower().split())


def veh_of(r) -> str:
    return (r.vehicle_no or r.vehicleNo or r.reference_no or "").strip().upper().replace(" ", "")


def credit(r) -> float:
    return round(float(r.credit_amount or r.credit or 0), 2)


def is_compound(r) -> bool:
    vid = r.vendor_id or ""
    return bool(vid) and str(r.id).startswith(vid) and len(str(r.id)) > len(vid)


def dump_row(r) -> dict:
    out = {}
    for col in r.__table__.columns.keys():
        val = getattr(r, col, None)
        if hasattr(val, "isoformat"):
            val = val.isoformat()
        elif val is not None and not isinstance(val, (str, int, float, bool)):
            val = str(val)
        out[col] = val
    return out


def score(r) -> tuple:
    tagged = 1 if str(r.reference_id or "").strip() else 0
    stable = 1 if str(r.id).startswith("vle_js_") else 0
    compound = 0 if is_compound(r) else 1
    return (tagged, stable, compound, day(r.created_at) or "", str(r.id))


def main() -> None:
    db = SessionLocal()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    try:
        vendors = {
            v.id: (v.name or "").strip()
            for v in db.query(Vendor).all()
            if not getattr(v, "deleted_at", None)
        }
        creds = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at
            and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
            and credit(r) > 0
        ]
        g = defaultdict(list)
        for r in creds:
            g[(r.vendor_id, day(r.entry_date), veh_of(r), norm(r.work or r.particulars), credit(r))].append(r)

        drop = []
        keep_map = []
        for k, group in g.items():
            if len(group) < 2:
                continue
            ranked = sorted(group, key=score, reverse=True)
            keep = ranked[0]
            for extra in ranked[1:]:
                drop.append(extra)
                keep_map.append(
                    {
                        "vendor": vendors.get(k[0], k[0]),
                        "date": k[1],
                        "veh": k[2],
                        "amount": k[4],
                        "keep_id": keep.id,
                        "drop_id": extra.id,
                        "work": (k[3] or "")[:50],
                    }
                )

        seen = set()
        uniq = []
        for r in drop:
            if r.id in seen:
                continue
            seen.add(r.id)
            uniq.append(r)
        drop = uniq

        backup = {
            "at": now.isoformat(),
            "keep_map": keep_map,
            "drop": [dump_row(r) for r in drop],
        }
        out = Path(__file__).with_name("_backup_vendor_credit_doubles_2026-11-16.json")
        out.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        print("backup", out)
        print("drop credits", len(drop), "groups", len({(m["vendor"], m["date"], m["veh"], m["amount"]) for m in keep_map}))
        for m in keep_map:
            print(" ", str(m["vendor"])[:18], m["date"], m["veh"] or "-", m["amount"], "drop", str(m["drop_id"])[:28])

        for r in drop:
            r.deleted_at = now
            r.updated_at = now
        db.commit()
        print("COMMITTED")

        live = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at
            and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
            and credit(r) > 0
        ]
        g2 = defaultdict(list)
        for r in live:
            g2[(r.vendor_id, day(r.entry_date), veh_of(r), norm(r.work or r.particulars), credit(r))].append(r)
        still = sum(1 for v in g2.values() if len(v) > 1)
        print("remaining credit exact groups", still, "live credits", len(live))
    finally:
        db.close()


if __name__ == "__main__":
    main()
