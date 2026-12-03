"""
Sync existing crm_* tables to malwa_crm_full_schema.sql column set.
CREATE IF NOT EXISTS does not upgrade old tables — this ADD COLUMNs that are missing.
Never DROPs columns (safe).
"""
from __future__ import annotations

import re
from pathlib import Path

from sqlalchemy import text, inspect

from app.db.session import engine
from scripts.apply_full_schema import _schema_path, _split_statements


def _parse_create_columns(stmt: str) -> tuple[str, list[tuple[str, str]]] | None:
    m = re.search(
        r"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?(\w+)`?\s*\((.*)\)\s*ENGINE",
        stmt,
        flags=re.I | re.S,
    )
    if not m:
        return None
    table = m.group(1)
    body = m.group(2)
    cols: list[tuple[str, str]] = []
    for raw in body.split("\n"):
        line = raw.strip().rstrip(",")
        if not line:
            continue
        up = line.upper()
        if up.startswith("PRIMARY KEY") or up.startswith("INDEX ") or up.startswith("UNIQUE ") or up.startswith("KEY "):
            continue
        # column name may be backticked
        cm = re.match(r"`?(\w+)`?\s+(.+)$", line)
        if not cm:
            continue
        name, rest = cm.group(1), cm.group(2).rstrip(",")
        # skip table options leftovers
        if name.upper() in {"ENGINE", "DEFAULT", "CHARSET"}:
            continue
        cols.append((name, rest))
    return table, cols


def main() -> None:
    path = _schema_path()
    statements = _split_statements(path.read_text(encoding="utf-8"))
    insp = inspect(engine)
    added = 0
    with engine.begin() as conn:
        for stmt in statements:
            if not stmt.lstrip().upper().startswith("CREATE TABLE"):
                continue
            parsed = _parse_create_columns(stmt)
            if not parsed:
                continue
            table, cols = parsed
            if not insp.has_table(table):
                # create via original statement
                try:
                    conn.execute(text(stmt))
                    print(f"CREATED {table}")
                except Exception as e:  # noqa: BLE001
                    print(f"CREATE FAIL {table}: {e}")
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            for name, coldef in cols:
                if name in existing:
                    continue
                # Make additive columns nullable for safety on existing rows
                ddl = coldef
                if "NOT NULL" in ddl.upper() and "PRIMARY" not in ddl.upper():
                    ddl = re.sub(r"\s+NOT\s+NULL", "", ddl, flags=re.I)
                sql = f"ALTER TABLE `{table}` ADD COLUMN `{name}` {ddl}"
                try:
                    conn.execute(text(sql))
                    print(f"ADDED {table}.{name}")
                    added += 1
                    existing.add(name)
                except Exception as e:  # noqa: BLE001
                    print(f"SKIP {table}.{name}: {e}")
    print(f"DONE column sync added={added}")


if __name__ == "__main__":
    main()
