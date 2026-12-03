"""Apply malwa_crm_full_schema.sql (CREATE IF NOT EXISTS) — source of truth for all modules."""
from __future__ import annotations

import re
from pathlib import Path

from sqlalchemy import text

from app.db.session import engine

SCHEMA_CANDIDATES = [
    Path(__file__).resolve().parent.parent / "sql" / "malwa_crm_full_schema.sql",
    Path(__file__).resolve().parent.parent / "sql" / "malwa_crm_Data_base.sql",
    Path(__file__).resolve().parents[2] / "malwa_crm_full_schema.sql",
]


def _schema_path() -> Path:
    for p in SCHEMA_CANDIDATES:
        if p.is_file():
            return p
    raise FileNotFoundError("malwa_crm_full_schema.sql not found under backend/sql/")


def _split_statements(sql: str) -> list[str]:
    # Strip block/line comments carefully enough for our generated file
    sql = re.sub(r"/\*.*?\*/", "", sql, flags=re.S)
    lines = []
    for line in sql.splitlines():
        stripped = line.strip()
        if stripped.startswith("--"):
            continue
        lines.append(line)
    body = "\n".join(lines)
    parts = []
    for chunk in body.split(";"):
        stmt = chunk.strip()
        if stmt:
            parts.append(stmt)
    return parts


def main() -> None:
    path = _schema_path()
    print(f"[schema] applying {path}")
    statements = _split_statements(path.read_text(encoding="utf-8"))
    ok, skip, fail = 0, 0, 0
    with engine.begin() as conn:
        for stmt in statements:
            upper = stmt.lstrip().upper()
            if upper.startswith("SET ") or upper.startswith("SELECT "):
                try:
                    conn.execute(text(stmt))
                    ok += 1
                except Exception as e:  # noqa: BLE001
                    skip += 1
                    print(f"[schema] SKIP set/select: {e}")
                continue
            try:
                conn.execute(text(stmt))
                ok += 1
            except Exception as e:  # noqa: BLE001
                msg = str(e).lower()
                # Duplicate column / already exists → ignore
                if "already exists" in msg or "duplicate" in msg:
                    skip += 1
                    continue
                fail += 1
                preview = stmt.replace("\n", " ")[:120]
                print(f"[schema] FAIL: {e} :: {preview}")
    print(f"[schema] DONE ok={ok} skip={skip} fail={fail} file={path.name}")


if __name__ == "__main__":
    main()
