"""Query live CRM DB (Hostinger) for sahil / users via app SessionLocal."""
from __future__ import annotations

from sqlalchemy import text

from app.db.session import SessionLocal, engine
from app.core.config import settings


def main() -> None:
    url = settings.DATABASE_URL or ""
    safe = url
    if "@" in url:
        safe = url.split("@", 1)[-1]
    print("DB host/path:", safe)

    db = SessionLocal()
    try:
        rows = db.execute(
            text(
                """
                SELECT id, email, username, name, role, status,
                       LEFT(password, 25) AS pwd_prefix,
                       CHAR_LENGTH(password) AS pwd_len,
                       deleted_at
                FROM crm_users
                WHERE LOWER(IFNULL(email,'')) LIKE '%sahil%'
                   OR LOWER(IFNULL(username,'')) LIKE '%sahil%'
                   OR LOWER(IFNULL(name,'')) LIKE '%sahil%'
                """
            )
        ).mappings().all()
        print("sahil users:", len(rows))
        for r in rows:
            print(dict(r))

        print("--- all users ---")
        allu = db.execute(
            text(
                "SELECT id, email, username, name, role, status, deleted_at, "
                "CHAR_LENGTH(password) AS pwd_len FROM crm_users ORDER BY email LIMIT 100"
            )
        ).mappings().all()
        for r in allu:
            print(dict(r))

        print("--- profiles sahil ---")
        profs = db.execute(
            text(
                """
                SELECT id, user_id, email, username, name, role, status, deleted_at
                FROM crm_profiles
                WHERE LOWER(IFNULL(email,'')) LIKE '%sahil%'
                   OR LOWER(IFNULL(username,'')) LIKE '%sahil%'
                   OR LOWER(IFNULL(name,'')) LIKE '%sahil%'
                """
            )
        ).mappings().all()
        for r in profs:
            print(dict(r))
    finally:
        db.close()


if __name__ == "__main__":
    main()
