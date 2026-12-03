"""Re-sync stock_movements May-Jul to match Electron exactly."""
from __future__ import annotations

import json
import re
import sys
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:\malwa-crm\Data_base")
BACKUP = ROOT / "malwa-crm-backup-2026-07-24T05-13-26-375Z.json"
TARGET = {"2026-05", "2026-06", "2026-07"}
SYNC = "electron_may_jul_full"


def pick(row):
    for k in ("date", "created_at", "createdAt"):
        v = row.get(k)
        if v:
            s = str(v).replace("T", " ")[:10]
            if re.match(r"\d{4}-\d{2}-\d{2}", s):
                return s
    return None


def sid(raw):
    s = str(raw or "").strip()
    if len(s) == 36 and re.match(
        r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        s,
    ):
        return s
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"malwa-electron:{s}"))


def main():
    bak = json.loads(BACKUP.read_text(encoding="utf-8"))
    live = json.loads((ROOT / "inventory" / "stock_movements.json").read_text(encoding="utf-8"))
    by = {}
    for r in (bak.get("stock_movements") or []) + (live if isinstance(live, list) else []):
        if isinstance(r, dict) and r.get("id"):
            by[str(r["id"])] = r
    rows = [r for r in by.values() if pick(r) and pick(r)[:7] in TARGET]
    print("electron stock_movements", len(rows))

    env = Path(__file__).resolve().parents[1] / ".env"
    url = next(
        line.split("=", 1)[1].strip()
        for line in env.read_text(encoding="utf-8").splitlines()
        if line.startswith("DATABASE_URL=")
    )
    raw = url.replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    conn = pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=p.path.lstrip("/").split("?")[0],
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=False,
    )
    c = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    c.execute(
        "UPDATE crm_stock_movements SET deleted_at=%s, updated_at=%s "
        "WHERE deleted_at IS NULL AND date>='2026-05-01' AND date<'2026-08-01'",
        (now, now),
    )
    print("wiped", c.rowcount)
    conn.commit()
    c.execute("SHOW COLUMNS FROM crm_stock_movements")
    cols = {r["Field"] for r in c.fetchall()}
    ins = upd = err = 0
    for r in rows:
        try:
            mid = sid(r.get("id"))
            d = pick(r)
            payload = {"id": mid}
            for col in cols:
                if col in ("id", "created_at", "updated_at", "deleted_at"):
                    continue
                if col == "synced_from":
                    payload[col] = SYNC
                    continue
                if col == "date" and d:
                    payload[col] = d
                    continue
                if col in r:
                    val = r[col]
                    if isinstance(val, (dict, list)):
                        val = json.dumps(val, ensure_ascii=False, default=str)
                    payload[col] = val
            if "synced_from" in cols:
                payload["synced_from"] = SYNC
            if "updated_at" in cols:
                payload["updated_at"] = now
            if "created_at" in cols:
                payload["created_at"] = str(r.get("created_at") or now)[:19].replace("T", " ")
            if "deleted_at" in cols:
                payload["deleted_at"] = None
            payload = {k: v for k, v in payload.items() if k in cols}
            c.execute("SELECT id FROM crm_stock_movements WHERE id=%s", (mid,))
            if c.fetchone():
                sets = [f"`{x}`=%({x})s" for x in payload if x != "id"]
                c.execute(
                    f"UPDATE crm_stock_movements SET {', '.join(sets)} WHERE id=%(id)s",
                    payload,
                )
                upd += 1
            else:
                c.execute(
                    f"INSERT INTO crm_stock_movements ({', '.join('`'+x+'`' for x in payload)}) "
                    f"VALUES ({', '.join('%('+x+')s' for x in payload)})",
                    payload,
                )
                ins += 1
            conn.commit()
        except Exception as e:
            err += 1
            conn.rollback()
            if err <= 3:
                print("err", e)
    print("insert", ins, "update", upd, "err", err)
    c.execute(
        "SELECT LEFT(CAST(date AS CHAR),7) ym, COUNT(*) n FROM crm_stock_movements "
        "WHERE deleted_at IS NULL AND date>='2026-05-01' AND date<'2026-08-01' "
        "GROUP BY ym ORDER BY ym"
    )
    print(c.fetchall())
    conn.close()


if __name__ == "__main__":
    main()
