"""Set Malwa#822 bcrypt password for common admin identities."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.db.models import User

EMAILS = [
    "admin@malwatrolley.com",
    "malwatrolley@gmail.com",
]
PASSWORD = os.environ.get("SEED_ADMIN_PASSWORD", "Malwa#822")
if len(PASSWORD) >= 2 and PASSWORD[0] == PASSWORD[-1] and PASSWORD[0] in "\"'":
    PASSWORD = PASSWORD[1:-1]


def main():
    db = SessionLocal()
    try:
        hashed = hash_password(PASSWORD)
        for email in EMAILS:
            user = (
                db.query(User)
                .filter(User.email == email, User.deleted_at.is_(None))
                .first()
            )
            if not user:
                print(f"SKIP missing: {email}")
                continue
            user.password = hashed
            if not user.role:
                user.role = "Super Admin"
            if not user.status:
                user.status = "active"
            print(f"OK: {email} id={user.id}")
        db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    main()
