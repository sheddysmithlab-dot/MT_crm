from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    if not hashed:
        return False
    try:
        return pwd_context.verify(plain, hashed)
    except Exception:
        # Legacy/plain/unknown hashes must not 500 the login API
        return False


# MCP service tokens: clock far ahead so python-jose accepts `exp`,
# but Pause / Revoke in Developer Mode still kills them via mcp_gen.
_MCP_FAR_EXPIRE = datetime(2099, 1, 1, tzinfo=timezone.utc)


def create_access_token(
    subject: str,
    extra: Optional[dict[str, Any]] = None,
    *,
    expires_delta: Optional[timedelta] = None,
    never_expire: bool = False,
) -> str:
    """Create JWT.

    - Default: expires after JWT_EXPIRE_MINUTES (login sessions).
    - never_expire=True: exp=2099 — practically no clock expiry; Settings Pause/Revoke only.
      (python-jose requires an `exp` claim when verify_exp=True — bare missing-exp tokens 401.)
    """
    payload: dict[str, Any] = {"sub": subject}
    if never_expire:
        payload["exp"] = _MCP_FAR_EXPIRE
    else:
        delta = expires_delta or timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
        payload["exp"] = datetime.now(timezone.utc) + delta
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict[str, Any]]:
    try:
        return jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"verify_exp": True},
        )
    except JWTError:
        return None
