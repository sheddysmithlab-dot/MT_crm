"""Normalize Gemini jobsheet 830de924… into CRM edit-compatible shape."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from sqlalchemy import text

from app.db.session import SessionLocal

JS_ID = "830de924-989a-4e19-aacc-fd6d606d9da4"


def _loads_deep(value):
    cur = value
    for _ in range(5):
        if isinstance(cur, (bytes, bytearray)):
            cur = cur.decode("utf-8", errors="ignore")
        if isinstance(cur, str):
            text = cur.strip()
            # strip accidental wrapping quotes
            if len(text) >= 2 and text[0] == text[-1] == '"':
                try:
                    cur = json.loads(text)
                    continue
                except Exception:
                    pass
            if text[:1] in "{[":
                try:
                    cur = json.loads(text)
                    continue
                except Exception:
                    return cur
            return cur
        return cur
    return cur


def _map_line(raw: dict) -> dict:
    item = str(raw.get("item") or raw.get("work") or raw.get("name") or "").strip()
    cost = float(raw.get("cost") or raw.get("rate") or raw.get("amount") or 0) or 0
    qty = float(raw.get("qty") or raw.get("quantity") or 1) or 1
    total = float(raw.get("total") or raw.get("amount") or (cost * qty)) or 0
    work_by = raw.get("workBy") or raw.get("work_by") or raw.get("workOrder") or "Labour"
    return {
        "item": item,
        "category": raw.get("category") or "",
        "condition": raw.get("condition") or "OK",
        "cost": cost,
        "qty": qty,
        "multiplier": float(raw.get("multiplier") or 1) or 1,
        "total": total,
        "workBy": work_by,
        "notes": raw.get("notes") or "",
        "workOrder": raw.get("workOrder") or work_by,
        "assignedTo": raw.get("assignedTo") or raw.get("assigned_to") or "",
        "is_extra": bool(raw.get("is_extra") or raw.get("isExtra") or False),
    }


def main() -> None:
    db = SessionLocal()
    try:
        row = db.execute(
            text(
                "SELECT id, items, inspection_items, extra_work, data_json, total, "
                "phone, contact_no, job_no, "
                "CAST(items AS CHAR) AS items_text "
                "FROM crm_jobsheets WHERE id=:id"
            ),
            {"id": JS_ID},
        ).mappings().first()
        if not row:
            print("NOT_FOUND", JS_ID)
            return

        print("items python type", type(row["items"]).__name__, "preview", str(row["items"])[:120])
        print("items_text preview", str(row["items_text"])[:120])

        items_raw = _loads_deep(row["items"])
        if not isinstance(items_raw, (list, dict)):
            items_raw = _loads_deep(row["items_text"])
        print("parsed type", type(items_raw).__name__, "len", len(items_raw) if hasattr(items_raw, "__len__") else None)

        lines = []
        if isinstance(items_raw, list):
            lines = [x for x in items_raw if isinstance(x, dict)]
        elif isinstance(items_raw, dict):
            nested = items_raw.get("inspection_items") or items_raw.get("items") or []
            if isinstance(nested, list):
                lines = [x for x in nested if isinstance(x, dict)]

        mapped = [_map_line(x) for x in lines]
        insp = [{k: v for k, v in x.items() if k != "is_extra"} for x in mapped if not x.get("is_extra")]
        extra = [{k: v for k, v in x.items() if k != "is_extra"} for x in mapped if x.get("is_extra")]

        sub_i = round(sum(float(x.get("total") or x.get("cost") or 0) for x in insp), 2)
        sub_e = round(sum(float(x.get("total") or x.get("cost") or 0) for x in extra), 2)
        total = round(sub_i + sub_e, 2)
        if total <= 0 and row["total"] is not None:
            try:
                total = float(row["total"])
            except Exception:
                pass

        items_obj = {"inspection_items": insp, "extra_work": extra}
        data = _loads_deep(row["data_json"])
        if not isinstance(data, dict):
            data = {}
        data.update(
            {
                "id": JS_ID,
                "items": items_obj,
                "inspection_items": insp,
                "extra_work": extra,
                "subtotal_inspection": sub_i,
                "subtotal_extra": sub_e,
                "total": total,
                "grand_total": total,
                "phone": row["phone"] or "9770980331",
                "contact_no": row["contact_no"] or row["phone"] or "9770980331",
            }
        )

        job_no = row["job_no"] or f"JS/2026/{datetime.now(timezone.utc).strftime('%m%d%H%M')}"

        # Hostinger MariaDB: assign JSON text directly (CAST(? AS JSON) breaks)
        db.execute(
            text(
                """
                UPDATE crm_jobsheets SET
                  items = :items,
                  inspection_items = :insp,
                  extra_work = :extra,
                  data_json = :data,
                  subtotal_inspection = :subi,
                  subtotal_extra = :sube,
                  total = :total,
                  grand_total = :gt,
                  job_no = COALESCE(NULLIF(job_no, ''), :job_no),
                  phone = COALESCE(NULLIF(phone, ''), :phone),
                  contact_no = COALESCE(NULLIF(contact_no, ''), :phone),
                  updated_at = UTC_TIMESTAMP()
                WHERE id = :id
                """
            ),
            {
                "id": JS_ID,
                "items": json.dumps(items_obj, ensure_ascii=False),
                "insp": json.dumps(insp, ensure_ascii=False),
                "extra": json.dumps(extra, ensure_ascii=False),
                "data": json.dumps(data, ensure_ascii=False),
                "subi": sub_i,
                "sube": sub_e,
                "total": total,
                "gt": total,
                "job_no": job_no,
                "phone": "9770980331",
            },
        )
        db.commit()
        print("FIXED", JS_ID, "insp", len(insp), "extra", len(extra), "total", total, "job_no", job_no)
    finally:
        db.close()


if __name__ == "__main__":
    main()
