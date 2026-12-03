"""One-shot: set admin@malwatrolley.com login password (CRM login, not User Management gate)."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.db.models import User


def main():
    email = os.environ.get("SEED_ADMIN_EMAIL", "admin@malwatrolley.com").strip()
    password = os.environ.get("SEED_ADMIN_PASSWORD", "Malwa#822")
    if len(password) >= 2 and password[0] == password[-1] and password[0] in "\"'":
        password = password[1:-1]

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email, User.deleted_at.is_(None)).first()
        if not user:
            print(f"FAIL: user not found: {email}")
            sys.exit(1)
        user.password = hash_password(password)
        db.commit()
        print(f"OK: login password updated for {email} id={user.id}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
