"""Lock vendor payments to vouchers and merge remaining May–Oct doubles.

1) Work credits: same vendor+date+vehicle+similar work → keep UUID/job-sheet, drop compound twin
   (covers SHANU 01/06/2026 GE 2478 ₹3,500 vs ₹3,900).
2) Payments: one ledger debit + one voucher, linked by reference_id.
   Same-day nagad vs online (different channel) are kept as two genuine payments.
3) MATCH orphan UUID vouchers (already covered by a linked v_* ) are soft-deleted.
4) True orphan vouchers get a ledger debit created.
"""
from __future__ import annotations

import json
import os
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from app.db.models_extra import Vendor
from app.db.models_module_lists import VendorLedgerEntry
from app.db.registry import RESOURCE_MODELS
from app.db.session import SessionLocal

START, END = "2026-05-01", "2026-11-01"
SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"
DRY = os.environ.get("DRY_RUN", "0") == "1"

CHANNEL_ALIASES = (
    ("cash", ("cash", "nagd", "nagad", "नकद")),
    ("upi", ("upi", "phone pe", "phonepe", "gpay", "google pe", "googlepay", "paytm")),
    ("bank", ("bank", "online", "neft", "rtgs", "imps", "cheque", "check")),
)


def day(v) -> str:
    return str(v or "")[:10]


def norm(s) -> str:
    return " ".join(str(s or "").lower().split())


def veh_of(r) -> str:
    return (getattr(r, "vehicle_no", None) or getattr(r, "vehicleNo", None) or getattr(r, "reference_no", None) or "").strip().upper().replace(" ", "")


def debit(r) -> float:
    return round(float(getattr(r, "debit_amount", None) or getattr(r, "debit", None) or 0), 2)


def credit(r) -> float:
    return round(float(getattr(r, "credit_amount", None) or getattr(r, "credit", None) or 0), 2)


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


def is_compound(r) -> bool:
    vid = str(getattr(r, "vendor_id", None) or "")
    return bool(vid) and str(r.id).startswith(vid) and len(str(r.id)) > len(vid)


def payment_channel(text, mode="") -> str:
    blob = norm(f"{mode or ''} {text or ''}")
    for channel, aliases in CHANNEL_ALIASES:
        if any(alias in blob for alias in aliases):
            return channel
    return ""


def works_similar(a, b) -> bool:
    x, y = norm(a), norm(b)
    if not x or not y:
        return False
    if x == y:
        return True
    if len(x) >= 24 and len(y) >= 24 and x[:40] == y[:40]:
        return True
    if len(x) >= 20 and len(y) >= 20 and (x in y or y in x):
        return True
    return False


def credit_score(r) -> tuple:
    tagged = 1 if str(getattr(r, "reference_id", None) or "").strip() else 0
    stable = 1 if str(r.id).startswith("vle_js_") else 0
    js = 1 if str(getattr(r, "reference_type", None) or getattr(r, "entry_type", None) or "").lower() == "job_sheet" else 0
    uuidish = 0 if is_compound(r) else 1
    return (tagged, stable, js, uuidish, day(getattr(r, "created_at", None)), str(r.id))


def payment_score(r) -> tuple:
    ref = 1 if str(getattr(r, "reference_type", None) or "").lower() == "voucher" else 0
    has_refid = 1 if str(getattr(r, "reference_id", None) or "").strip() else 0
    has_mode = 1 if str(getattr(r, "payment_mode", None) or "").strip() else 0
    is_vle = 1 if str(r.id).startswith("vle_") else 0
    return (ref, has_refid, has_mode, is_vle, day(getattr(r, "created_at", None)), str(r.id))


def voucher_score(v) -> tuple:
    is_v = 1 if str(v.id).startswith("v_") else 0
    return (is_v, day(getattr(v, "created_at", None)), str(v.id))


def cluster_similar_work(rows):
    clusters = []
    for row in rows:
        placed = False
        for cluster in clusters:
            if works_similar(cluster[0].work or cluster[0].particulars, row.work or row.particulars):
                cluster.append(row)
                placed = True
                break
        if not placed:
            clusters.append([row])
    return clusters


def channel_of_ledger(r) -> str:
    return payment_channel(getattr(r, "work", None) or getattr(r, "particulars", None), getattr(r, "payment_mode", None))


def channel_of_voucher(v) -> str:
    return payment_channel(getattr(v, "particulars", None), getattr(v, "payment_mode", None))


def split_payment_clusters(rows):
    by_ch = defaultdict(list)
    open_rows = []
    for r in rows:
        ch = channel_of_ledger(r)
        if ch:
            by_ch[ch].append(r)
        else:
            open_rows.append(r)
    if len(by_ch) == 1:
        next(iter(by_ch.values())).extend(open_rows)
    elif not by_ch:
        if open_rows:
            by_ch["_open"] = open_rows
    else:
        linked_channels = [c for c, rs in by_ch.items() if any(str(getattr(x, "reference_id", None) or "") for x in rs)]
        for r in open_rows:
            if len(linked_channels) == 1:
                by_ch[linked_channels[0]].append(r)
            else:
                by_ch.setdefault("_open", []).append(r)
    return list(by_ch.values())


def split_voucher_clusters(rows):
    by_ch = defaultdict(list)
    open_rows = []
    for r in rows:
        ch = channel_of_voucher(r)
        if ch:
            by_ch[ch].append(r)
        else:
            open_rows.append(r)
    if len(by_ch) == 1:
        next(iter(by_ch.values())).extend(open_rows)
    elif not by_ch:
        if open_rows:
            by_ch["_open"] = open_rows
    else:
        for r in open_rows:
            by_ch.setdefault("_open", []).append(r)
    return list(by_ch.values())


def soft_delete(row, now):
    row.deleted_at = now
    if hasattr(row, "updated_at"):
        row.updated_at = now
    if hasattr(row, "status"):
        try:
            row.status = "deleted"
        except Exception:
            pass


def main() -> None:
    db = SessionLocal()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    Voucher = RESOURCE_MODELS["vouchers"]
    try:
        vendors = {
            v.id: (v.name or "").strip()
            for v in db.query(Vendor).all()
            if not getattr(v, "deleted_at", None)
        }
        ledgers = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at and START <= day(r.entry_date) < END
        ]
        vouchers = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and START <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < END
        ]

        drop_ledger = []
        drop_vouchers = []
        keep_map = []
        links = []
        created_ledger = []

        # --- 1) similar-work credit twins (incl. different amounts) ---
        creds = [r for r in ledgers if credit(r) > 0 and debit(r) == 0]
        by_veh = defaultdict(list)
        for r in creds:
            by_veh[(r.vendor_id, day(r.entry_date), veh_of(r))].append(r)
        for key, group in by_veh.items():
            if len(group) < 2:
                continue
            for cluster in cluster_similar_work(group):
                if len(cluster) < 2:
                    continue
                ranked = sorted(cluster, key=credit_score, reverse=True)
                keep = ranked[0]
                for extra in ranked[1:]:
                    drop_ledger.append(extra)
                    keep_map.append(
                        {
                            "kind": "work",
                            "vendor": vendors.get(key[0], key[0]),
                            "date": key[1],
                            "veh": key[2],
                            "keep_id": keep.id,
                            "keep_amt": credit(keep),
                            "drop_id": extra.id,
                            "drop_amt": credit(extra),
                            "work": (keep.work or keep.particulars or "")[:60],
                        }
                    )

        # --- 2) link unlinked payment ledgers to matching vouchers ---
        drop_ids = {r.id for r in drop_ledger}
        payments = [r for r in ledgers if debit(r) > 0 and r.id not in drop_ids]
        v_by_id = {str(v.id): v for v in vouchers}

        def matching_vouchers(pay):
            hits = []
            pch = channel_of_ledger(pay)
            for v in vouchers:
                if str(getattr(v, "payee_id", "") or "") != str(pay.vendor_id or ""):
                    continue
                if day(getattr(v, "voucher_date", None) or getattr(v, "date", None)) != day(pay.entry_date):
                    continue
                if round(float(getattr(v, "amount", None) or 0), 2) != debit(pay):
                    continue
                vch = channel_of_voucher(v)
                if pch and vch and pch != vch:
                    continue
                hits.append(v)
            hits.sort(key=voucher_score, reverse=True)
            return hits

        for pay in payments:
            if str(getattr(pay, "reference_id", None) or "").strip():
                continue
            hits = matching_vouchers(pay)
            if not hits:
                continue
            keep_v = hits[0]
            pay.reference_id = keep_v.id
            pay.reference_type = "voucher"
            pay.reference_no = getattr(keep_v, "voucher_no", None) or pay.reference_no
            pay.entry_type = pay.entry_type or "voucher"
            if not pay.payment_mode:
                pay.payment_mode = getattr(keep_v, "payment_mode", None) or pay.payment_mode
            pay.updated_at = now
            links.append(
                {
                    "ledger_id": pay.id,
                    "voucher_id": keep_v.id,
                    "vendor": vendors.get(pay.vendor_id, pay.vendor_id),
                    "date": day(pay.entry_date),
                    "amount": debit(pay),
                }
            )

        # --- 3) merge payment ledger twins (same channel only) ---
        pg = defaultdict(list)
        for r in payments:
            pg[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
        for key, group in pg.items():
            if len(group) < 2:
                continue
            for cluster in split_payment_clusters(group):
                if len(cluster) < 2:
                    continue
                ranked = sorted(cluster, key=payment_score, reverse=True)
                keep = ranked[0]
                for extra in ranked[1:]:
                    drop_ledger.append(extra)
                    keep_map.append(
                        {
                            "kind": "payment",
                            "vendor": vendors.get(key[0], key[0]),
                            "date": key[1],
                            "amount": key[2],
                            "keep_id": keep.id,
                            "drop_id": extra.id,
                            "keep_ref": keep.reference_id,
                            "drop_ref": extra.reference_id,
                            "keep_ch": channel_of_ledger(keep) or "_open",
                            "drop_work": (extra.work or extra.particulars or "")[:40],
                        }
                    )

        # exact credit amount twins (empty/near-empty work) still left after similar-text pass
        drop_ids = {r.id for r in drop_ledger}
        exact_credits = defaultdict(list)
        for r in creds:
            if r.id in drop_ids:
                continue
            exact_credits[(r.vendor_id, day(r.entry_date), veh_of(r), credit(r))].append(r)
        for key, group in exact_credits.items():
            if len(group) < 2:
                continue
            nonempty = [r for r in group if norm(r.work or r.particulars)]
            empty = [r for r in group if not norm(r.work or r.particulars)]
            if nonempty:
                keep = sorted(nonempty, key=credit_score, reverse=True)[0]
                extras = empty
            elif len(empty) >= 2:
                ranked = sorted(empty, key=credit_score, reverse=True)
                keep = ranked[0]
                extras = ranked[1:]
            else:
                continue
            for extra in extras:
                drop_ledger.append(extra)
                keep_map.append(
                    {
                        "kind": "work_exact",
                        "vendor": vendors.get(key[0], key[0]),
                        "date": key[1],
                        "veh": key[2],
                        "keep_id": keep.id,
                        "keep_amt": key[3],
                        "drop_id": extra.id,
                        "drop_amt": key[3],
                        "work": (keep.work or keep.particulars or "")[:60],
                    }
                )

        seen = set()
        uniq = []
        for r in drop_ledger:
            if r.id in seen:
                continue
            seen.add(r.id)
            uniq.append(r)
        drop_ledger = uniq
        drop_ids = {r.id for r in drop_ledger}

        live_payments = [r for r in payments if r.id not in drop_ids]
        live_ref = {str(r.reference_id) for r in live_payments if r.reference_id}

        # --- 4) voucher twins: keep v_*, drop UUID clone, relink ledger ---
        vg = defaultdict(list)
        for v in vouchers:
            vg[
                (
                    str(getattr(v, "payee_id", "") or ""),
                    day(getattr(v, "voucher_date", None) or getattr(v, "date", None)),
                    round(float(getattr(v, "amount", None) or 0), 2),
                )
            ].append(v)
        for key, group in vg.items():
            if len(group) < 2:
                continue
            for cluster in split_voucher_clusters(group):
                if len(cluster) < 2:
                    continue
                ranked = sorted(cluster, key=voucher_score, reverse=True)
                keep = ranked[0]
                for extra in ranked[1:]:
                    drop_vouchers.append(extra)
                    keep_map.append(
                        {
                            "kind": "voucher",
                            "vendor": vendors.get(key[0], key[0]),
                            "date": key[1],
                            "amount": key[2],
                            "keep_id": keep.id,
                            "drop_id": extra.id,
                        }
                    )
                    for pay in live_payments:
                        if str(pay.reference_id or "") == str(extra.id):
                            pay.reference_id = keep.id
                            pay.reference_type = "voucher"
                            pay.updated_at = now
                            links.append(
                                {
                                    "ledger_id": pay.id,
                                    "voucher_id": keep.id,
                                    "relink_from": extra.id,
                                }
                            )

        # leftover MATCH orphans: unlinked UUID while a linked twin exists
        drop_v_ids = {v.id for v in drop_vouchers}
        live_ref = {str(r.reference_id) for r in live_payments if r.reference_id}
        for v in vouchers:
            if v.id in drop_v_ids:
                continue
            if str(v.id) in live_ref:
                continue
            siblings = matching_live = [
                x
                for x in vouchers
                if x.id not in drop_v_ids
                and str(x.id) in live_ref
                and str(getattr(x, "payee_id", "") or "") == str(getattr(v, "payee_id", "") or "")
                and day(getattr(x, "voucher_date", None) or getattr(x, "date", None))
                == day(getattr(v, "voucher_date", None) or getattr(v, "date", None))
                and round(float(getattr(x, "amount", None) or 0), 2) == round(float(getattr(v, "amount", None) or 0), 2)
            ]
            vch = channel_of_voucher(v)
            siblings = [
                x
                for x in matching_live
                if not (vch and channel_of_voucher(x) and vch != channel_of_voucher(x))
            ]
            if siblings:
                drop_vouchers.append(v)
                keep_map.append(
                    {
                        "kind": "orphan_match",
                        "vendor": vendors.get(getattr(v, "payee_id", None), getattr(v, "payee_id", None)),
                        "date": day(getattr(v, "voucher_date", None) or getattr(v, "date", None)),
                        "amount": round(float(getattr(v, "amount", None) or 0), 2),
                        "drop_id": v.id,
                        "keep_id": siblings[0].id,
                    }
                )

        seen_v = set()
        dv = []
        for v in drop_vouchers:
            if v.id in seen_v:
                continue
            seen_v.add(v.id)
            dv.append(v)
        drop_vouchers = dv
        drop_v_ids = {v.id for v in drop_vouchers}

        # vouchers left over from dropped payment extras, unused
        remaining_ref = {str(r.reference_id) for r in live_payments if r.reference_id}
        for extra in drop_ledger:
            rid = str(getattr(extra, "reference_id", None) or "")
            if not rid or rid in remaining_ref or rid in drop_v_ids:
                continue
            v = v_by_id.get(rid) or db.get(Voucher, rid)
            if v and getattr(v, "deleted_at", None) is None:
                drop_vouchers.append(v)
                drop_v_ids.add(v.id)

        # --- 5) true orphan vouchers → create ledger ---
        remaining_ref = {
            str(r.reference_id)
            for r in live_payments
            if r.reference_id and r.id not in drop_ids
        }
        for v in vouchers:
            if v.id in drop_v_ids or str(v.id) in remaining_ref:
                continue
            lid = f"vle_{uuid.uuid4().hex[:12]}"
            amt = round(float(getattr(v, "amount", None) or 0), 2)
            if amt <= 0:
                continue
            text = getattr(v, "particulars", None) or "Payment Voucher"
            vdate = day(getattr(v, "voucher_date", None) or getattr(v, "date", None))
            row = VendorLedgerEntry(
                id=lid,
                vendor_id=getattr(v, "payee_id", None),
                vendorId=getattr(v, "payee_id", None),
                entry_date=vdate,
                date=vdate,
                work=text,
                particulars=text,
                category="Payment",
                debit_amount=amt,
                credit_amount=0,
                debit=amt,
                credit=0,
                payment_mode=getattr(v, "payment_mode", None) or "cash",
                reference_type="voucher",
                reference_id=v.id,
                reference_no=getattr(v, "voucher_no", None),
                entry_type="voucher",
                created_at=now,
                updated_at=now,
            )
            if not DRY:
                db.add(row)
            created_ledger.append(
                {
                    "ledger_id": lid,
                    "voucher_id": v.id,
                    "vendor": vendors.get(getattr(v, "payee_id", None), getattr(v, "payee_id", None)),
                    "date": vdate,
                    "amount": amt,
                    "text": str(text)[:40],
                }
            )
            remaining_ref.add(str(v.id))

        backup = {
            "at": now.isoformat(),
            "dry_run": DRY,
            "keep_map": keep_map,
            "links": links,
            "created_ledger": created_ledger,
            "drop_ledger": [dump_row(r) for r in drop_ledger],
            "drop_vouchers": [dump_row(r) for r in drop_vouchers],
        }
        out = Path("/tmp/_backup_vendor_lock_merge_2026-11-16.json")
        out.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        print("backup", out)
        print("DRY_RUN", DRY)
        print("drop work/payment ledger", len(drop_ledger), "drop vouchers", len(drop_vouchers))
        print("linked", len(links), "created ledger for orphan vouchers", len(created_ledger))
        for m in keep_map:
            print(
                " ",
                m.get("kind"),
                str(m.get("vendor") or "")[:16],
                m.get("date"),
                m.get("veh") or m.get("amount"),
                "keep",
                str(m.get("keep_id") or "")[:28],
                "drop",
                str(m.get("drop_id") or "")[:28],
                m.get("keep_amt") or "",
                m.get("drop_amt") or "",
            )

        if not DRY:
            for r in drop_ledger:
                soft_delete(r, now)
            for v in drop_vouchers:
                soft_delete(v, now)
            db.commit()
            print("COMMITTED")
        else:
            db.rollback()
            print("ROLLED BACK (dry run)")

        live = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at and START <= day(r.entry_date) < END
        ]
        hit = [
            r
            for r in live
            if r.vendor_id == SHANU and day(r.entry_date) == "2026-06-01" and "2478" in veh_of(r)
        ]
        print("GE 2478 01-Jun live rows", len(hit))
        for r in hit:
            print(
                " ",
                str(r.id)[:36],
                "cr",
                credit(r),
                "dr",
                debit(r),
                r.reference_type,
                bool(r.reference_id),
                (r.work or r.particulars or "")[:70],
            )

        creds2 = [r for r in live if credit(r) > 0]
        g2 = defaultdict(list)
        for r in creds2:
            g2[(r.vendor_id, day(r.entry_date), veh_of(r))].append(r)
        similar_left = 0
        for group in g2.values():
            if len(group) < 2:
                continue
            for cluster in cluster_similar_work(group):
                if len(cluster) > 1:
                    similar_left += 1
        pays2 = [r for r in live if debit(r) > 0]
        pg2 = defaultdict(list)
        for r in pays2:
            pg2[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
        pay_multi = 0
        pay_multi_same_ch = 0
        for group in pg2.values():
            if len(group) > 1:
                pay_multi += 1
                for cluster in split_payment_clusters(group):
                    if len(cluster) > 1:
                        pay_multi_same_ch += 1
        live_v = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and START <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < END
        ]
        linked = {str(r.reference_id or "") for r in pays2 if r.reference_id}
        orphans = [r for r in live_v if str(r.id) not in linked]
        print("similar-work credit groups left", similar_left)
        print("payment same-day-amt groups", pay_multi, "same-channel extras", pay_multi_same_ch)
        print("live vendor vouchers", len(live_v), "orphan vouchers", len(orphans), "unlinked payments", sum(1 for r in pays2 if not r.reference_id))
        print("live may-oct ledger", len(live), "payments", len(pays2), "credits", len(creds2))
    finally:
        db.close()


if __name__ == "__main__":
    main()
