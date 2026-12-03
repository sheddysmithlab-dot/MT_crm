"""SEPARATE migrator — only module list/form typed columns (models_module_lists).

Usage (inside API container):
  python -m scripts.migrate_missing_module_lists

Safe: ADD COLUMN only if missing. Does not drop data.
Also writes sql/ALTER_missing_module_list_columns.generated.sql for manual run.
"""
from __future__ import annotations

from pathlib import Path

from sqlalchemy import text, inspect

from app.db.session import engine
from app.db.models_module_lists import MODULE_LIST_MODELS
from app.db.models_jobflow import CustomerLedgerEntry  # extra cols on existing typed table


EXTRA_MODELS = [CustomerLedgerEntry]


def _tables():
    seen = set()
    tables = []
    for model in list(MODULE_LIST_MODELS.values()) + EXTRA_MODELS:
        t = model.__table__
        if t.name in seen:
            continue
        seen.add(t.name)
        tables.append(t)
    return tables


def main():
    insp = inspect(engine)
    sql_lines = [
        "-- AUTO: missing module list/form columns",
        "-- Safe to re-run; each ADD is guarded by information_schema check.",
        "USE malwa_crm;",
        "",
    ]
    with engine.begin() as conn:
        for table in _tables():
            if not insp.has_table(table.name):
                table.create(bind=conn)
                print(f"CREATED {table.name}")
                sql_lines.append(f"-- CREATED table {table.name} via SQLAlchemy")
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing:
                    continue
                col_type = col.type.compile(dialect=engine.dialect)
                alter = (
                    f"ALTER TABLE `{table.name}` "
                    f"ADD COLUMN `{col.name}` {col_type} NULL;"
                )
                try:
                    conn.execute(text(alter.rstrip(";")))
                    print(f"ADDED {table.name}.{col.name}")
                except Exception as e:  # noqa: BLE001
                    print(f"SKIP {table.name}.{col.name}: {e}")
                # Portable guarded SQL for manual / phpMyAdmin
                sql_lines.append(
                    f"""SET @exist := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = '{table.name}'
    AND COLUMN_NAME = '{col.name}'
);
SET @sql := IF(@exist = 0,
  'ALTER TABLE `{table.name}` ADD COLUMN `{col.name}` {col_type} NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
"""
                )
    out = Path(__file__).resolve().parent.parent / "sql" / "ALTER_missing_module_list_columns.generated.sql"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(sql_lines) + "\n", encoding="utf-8")
    print(f"WROTE {out}")
    print("DONE")


if __name__ == "__main__":
    main()
