#!/usr/bin/env python3
"""Run migrate_page_tab_permissions.sql against DATABASE_URL."""
import os
from pathlib import Path
from sqlalchemy import create_engine, text

url = os.environ.get("DATABASE_URL")
if not url:
    raise SystemExit("DATABASE_URL missing")

sql_path = Path("/app/sql/migrate_page_tab_permissions.sql")
raw = sql_path.read_text(encoding="utf-8")
# Split on semicolons but keep PREPARE/EXECUTE blocks intact enough — run whole via connection executescript style
statements = []
buf = []
for line in raw.splitlines():
    if line.strip().startswith("--"):
        continue
    buf.append(line)
    if line.strip().endswith(";"):
        statements.append("\n".join(buf))
        buf = []
if buf:
    statements.append("\n".join(buf))

eng = create_engine(url)
print("DB:", url.split("@")[-1])
with eng.begin() as conn:
    for stmt in statements:
        s = stmt.strip().rstrip(";")
        if not s:
            continue
        try:
            conn.execute(text(s))
            print("OK:", s[:70].replace("\n", " "))
        except Exception as e:
            print("SKIP:", s[:50].replace("\n", " "), "->", e)
print("done")
