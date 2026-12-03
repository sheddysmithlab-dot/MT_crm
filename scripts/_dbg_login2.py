"""Call login() with real SessionLocal + also HTTP; print DB fingerprint."""
import json
import urllib.request
import urllib.error

from sqlalchemy import text
from app.db.session import SessionLocal, engine
from app.core.config import settings
from app.api.routes.auth import login, LoginRequest, _password_matches
from app.db.models import User
from sqlalchemy import func, or_
from starlette.requests import Request
from unittest.mock import MagicMock

print("DB", str(engine.url).split("@")[-1])
print("settings", (settings.DATABASE_URL or "").split("@")[-1])

db = SessionLocal()
try:
    print("count", db.execute(text("SELECT COUNT(*) FROM crm_users")).scalar())
    print("emails", db.execute(text("SELECT email FROM crm_users")).scalars().all())
    ident_l = "sahil.malwatrolley@gmail.com"
    user = (
        db.query(User)
        .filter(User.deleted_at.is_(None))
        .filter(or_(func.lower(User.email) == ident_l, func.lower(User.username) == ident_l))
        .first()
    )
    print("orm", user.email if user else None, "match", _password_matches(user, "Sahil123") if user else None)

    # Call login endpoint function directly
    body = LoginRequest(email=ident_l, password="Sahil123")
    req = MagicMock(spec=Request)
    req.client = MagicMock(host="127.0.0.1")
    req.headers = {}
    try:
        out = login(body, req, db)
        print("direct login OK", out.user.email if out else out)
    except Exception as e:
        print("direct login ERR", type(e), getattr(e, "detail", e), getattr(e, "status_code", ""))
finally:
    db.close()

body = json.dumps({"email": ident_l, "password": "Sahil123"}).encode()
req = urllib.request.Request(
    "http://127.0.0.1:8000/api/auth/login",
    data=body,
    headers={"Content-Type": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=20) as r:
        print("http", r.status, r.read()[:180])
except urllib.error.HTTPError as e:
    print("http", e.code, e.read()[:200])
