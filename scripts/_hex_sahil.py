from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()
try:
    rows = db.execute(
        text(
            "SELECT id, email, username, HEX(email) AS hex_email, "
            "deleted_at, status, CHAR_LENGTH(email) AS elen, "
            "LOWER(email)=LOWER(:e) AS lower_eq "
            "FROM crm_users WHERE email LIKE '%ahil%' OR email LIKE '%sahil%'"
        ),
        {"e": "sahil.malwatrolley@gmail.com"},
    ).mappings().all()
    for r in rows:
        print(dict(r))

    # Exact simulate login SQL
    row = db.execute(
        text(
            "SELECT id, email FROM crm_users WHERE deleted_at IS NULL "
            "AND (LOWER(email)=:e OR LOWER(IFNULL(username,''))=:e) LIMIT 1"
        ),
        {"e": "sahil.malwatrolley@gmail.com"},
    ).mappings().first()
    print("login sql:", dict(row) if row else None)
finally:
    db.close()
