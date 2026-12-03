from app.db.registry import RESOURCE_MODELS
from app.services.account_period_lock import period_of

print("lock_model", "account_period_locks" in RESOURCE_MODELS)
print("period", period_of("2026-05-14"))
print("table", RESOURCE_MODELS["account_period_locks"].__tablename__)
