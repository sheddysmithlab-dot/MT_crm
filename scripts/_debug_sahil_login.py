"""Debug why verify True but /api/auth/login 401."""
from __future__ import annotations

import json
import urllib.error
import urllib.request

from sqlalchemy import func, or_

from app.core.security import verify_password
from app.db.session import SessionLocal
from app.db.models import User, Profile
from app.api.routes.auth import _password_matches

EMAILS = [
    "Sahil.malwatrolley@gmail.com",
    "sahil.malwatrolley@gmail.com",
]
PWD = "Sahil123"


def find_user(db, identifier: str):
    ident_l = identifier.lower().strip()
    user = (
        db.query(User)
        .filter(User.deleted_at.is_(None))
        .filter(
            or_(
                func.lower(User.email) == ident_l,
                func.lower(User.username) == ident_l,
            )
        )
        .first()
    )
    if not user:
        profile = (
            db.query(Profile)
            .filter(Profile.deleted_at.is_(None))
            .filter(
                or_(
                    func.lower(Profile.email) == ident_l,
                    func.lower(Profile.username) == ident_l,
                )
            )
            .first()
        )
        if profile:
            user = db.get(User, profile.user_id or profile.id)
    return user


def main() -> None:
    db = SessionLocal()
    try:
        for e in EMAILS:
            u = find_user(db, e)
            print("lookup", e, "->", None if not u else (u.id, u.email, u.status))
            if u:
                print("  verify", verify_password(PWD, u.password or ""))
                print("  matches", _password_matches(u, PWD))
    finally:
        db.close()

    for email in EMAILS:
        payload = {"email": email, "password": PWD}
        body = json.dumps(payload).encode()
        req = urllib.request.Request(
            "http://127.0.0.1:8000/api/auth/login",
            data=body,
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read()
                print("OK", email, resp.status, data[:160])
        except urllib.error.HTTPError as err:
            print("ERR", email, err.code, err.read()[:300])


if __name__ == "__main__":
    main()
