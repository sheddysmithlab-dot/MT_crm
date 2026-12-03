from sqlalchemy import text, func, or_
from app.db.session import SessionLocal, engine
from app.db.models import User
from app.core.config import settings

print("settings.DATABASE_URL host:", (settings.DATABASE_URL or "").split("@")[-1])
print("engine.url:", str(engine.url).split("@")[-1])

db = SessionLocal()
try:
    n = db.execute(text("SELECT COUNT(*) FROM crm_users")).scalar()
    print("count crm_users", n)
    emails = db.execute(text("SELECT email FROM crm_users")).scalars().all()
    print("emails", emails)
    ident_l = "sahil.malwatrolley@gmail.com"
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
    print("orm user", user.email if user else None)
    # raw
    raw = db.execute(
        text("SELECT email FROM crm_users WHERE LOWER(email)=:e"),
        {"e": ident_l},
    ).scalar()
    print("raw user", raw)
finally:
    db.close()
