"""
Drop tables that exist in MySQL but are NOT in malwa_crm_full_schema.sql.

Default = dry-run (lists only). Use --execute to actually DROP.

Examples:
  python -m scripts.drop_orphan_tables
  python -m scripts.drop_orphan_tables --execute
  python -m scripts.drop_orphan_tables --execute --yes
"""
from __future__ import annotations

import argparse
import re
import sys

from sqlalchemy import inspect, text

from app.db.session import engine
from scripts.apply_full_schema import _schema_path


def _expected_tables() -> set[str]:
    sql = _schema_path().read_text(encoding="utf-8")
    return set(
        re.findall(
            r"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?(\w+)`?",
            sql,
            flags=re.I,
        )
    )


def _live_tables() -> list[str]:
    insp = inspect(engine)
    return sorted(insp.get_table_names())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Drop DB tables not present in malwa_crm_full_schema.sql"
    )
    parser.add_argument(
        "--execute",
        action="store_true",
        help="Actually DROP orphan tables (without this flag: dry-run only)",
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Skip interactive confirmation when used with --execute",
    )
    parser.add_argument(
        "--only-crm",
        action="store_true",
        default=True,
        help="Only consider tables starting with crm_ (default)",
    )
    parser.add_argument(
        "--all",
        dest="only_crm",
        action="store_false",
        help="Also drop non-crm_ tables missing from schema",
    )
    args = parser.parse_args(argv)

    expected = _expected_tables()
    live = _live_tables()
    candidates = [t for t in live if (not args.only_crm or t.startswith("crm_"))]
    orphans = [t for t in candidates if t not in expected]

    print(f"[drop-orphan] schema={_schema_path().name} expected={len(expected)} live={len(live)}")
    print(f"[drop-orphan] keep={len(candidates) - len(orphans)} orphan={len(orphans)}")

    if not orphans:
        print("[drop-orphan] nothing to drop — DB matches schema table list")
        return 0

    print("[drop-orphan] will DROP:")
    for name in orphans:
        print(f"  - {name}")

    if not args.execute:
        print("[drop-orphan] dry-run only. Re-run with --execute --yes to delete.")
        return 0

    if not args.yes:
        answer = input("Type YES to permanently DROP these tables: ").strip()
        if answer != "YES":
            print("[drop-orphan] aborted")
            return 1

    dropped = 0
    with engine.begin() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS=0"))
        for name in orphans:
            try:
                conn.execute(text(f"DROP TABLE IF EXISTS `{name}`"))
                print(f"[drop-orphan] DROPPED {name}")
                dropped += 1
            except Exception as e:  # noqa: BLE001
                print(f"[drop-orphan] FAIL {name}: {e}")
        conn.execute(text("SET FOREIGN_KEY_CHECKS=1"))

    print(f"[drop-orphan] DONE dropped={dropped}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
