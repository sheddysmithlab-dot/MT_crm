from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session
import os

from app.db.session import get_db, pool_status
from app.core.config import settings
from app.core.cache import ping_redis
from app.core.perf_middleware import get_perf_stats
from app.api.deps import get_current_user
from app.db.models import User

router = APIRouter()


@router.get("/health/live")
def health_live():
    """Liveness for Docker — does not require MySQL."""
    return {
        "success": True,
        "status": "alive",
        "app": settings.APP_NAME,
        "build_id": os.getenv("BUILD_ID", "unknown"),
    }


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db_ok = False
    db_error = None
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:  # noqa: BLE001
        db_error = str(exc)

    return {
        "success": True,
        "app": settings.APP_NAME,
        "env": settings.APP_ENV,
        "build_id": os.getenv("BUILD_ID", "unknown"),
        "database": "ok" if db_ok else "error",
        "database_error": db_error,
        "redis": ping_redis(),
    }


@router.get("/health/perf")
def health_perf(_: User = Depends(get_current_user)):
    """Authenticated performance snapshot — timing samples + pool + redis."""
    return {
        "success": True,
        "build_id": os.getenv("BUILD_ID", "unknown"),
        "redis": ping_redis(),
        "pool": pool_status(),
        "requests": get_perf_stats(),
        "slow_threshold_ms": settings.PERF_SLOW_MS,
    }
