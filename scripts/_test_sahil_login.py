"""Diagnose sahil login: bcrypt verify + /api/auth/login probe."""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request

from sqlalchemy import text

from app.core.security import verify_password, hash_password
from app.db.session import SessionLocal

EMAIL = "Sahil.malwatrolley@gmail.com"
# Common / documented candidates — only used locally in container to diagnose
CANDIDATES = [
    "Malwa#822",
    "Malwa#8224",
    "malwa#822",
    "Sahil@123",
    "sahil@123",
    "Sahil123",
    "sahil123",
    "Malwa@123",
    "malwatrolley",
    "MalwaTrolley",
    "Malwa@822",
]


def main() -> None:
    db = SessionLocal()
    try:
        row = db.execute(
            text(
                "SELECT id, email, password, status FROM crm_users "
                "WHERE LOWER(email)=LOWER(:e) LIMIT 1"
            ),
            {"e": EMAIL},
        ).mappings().first()
        if not row:
            print("USER_MISSING")
            return
        print("user", row["email"], "status", row["status"], "hash", (row["password"] or "")[:30])
        hashed = row["password"] or ""
        matched = []
        for p in CANDIDATES:
            ok = verify_password(p, hashed)
            print(f"verify {p!r}: {ok}")
            if ok:
                matched.append(p)
        print("matched:", matched)

        # Self-test bcrypt roundtrip
        t = hash_password("TestPass#1")
        print("roundtrip TestPass#1:", verify_password("TestPass#1", t))
    finally:
        db.close()

    # HTTP login with first matched or Malwa#822
    for pwd in (matched[:1] or ["Malwa#822"]):
        body = json.dumps({"email": EMAIL, "password": pwd}).encode()
        req = urllib.request.Request(
            "http://127.0.0.1:8000/api/auth/login",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                print("login HTTP", resp.status, resp.read()[:200])
        except urllib.error.HTTPError as e:
            print("login HTTP", e.code, e.read()[:300])


if __name__ == "__main__":
    main()
