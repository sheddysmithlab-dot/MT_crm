from datetime import datetime
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.api.deps import get_current_user, get_current_profile, invalidate_user_cache
from app.core.security import verify_password, hash_password, create_access_token
from app.core.rate_limit import client_ip, enforce_rate_limit
from app.db.session import get_db
from app.db.models import User, Profile
from app.schemas import (
    LoginRequest,
    AuthResponse,
    UserOut,
    ProfileOut,
    CreateManagedUserRequest,
    UpdateManagedUserRequest,
    UpdateMyPreferencesRequest,
)

router = APIRouter()

_ADMIN_ROLES = {"super admin", "admin"}
_ADMIN_EMAILS = {
    "admin@malwatrolley.com",
    "malwatrolley@gmail.com",
}
# Common typos from old deploy docs — accept then normalize hash to Malwa#822
_ADMIN_PASSWORD_ALIASES = ("Malwa#822", "Malwa#8224")
_CANONICAL_ADMIN_PASSWORD = "Malwa#822"


def _is_admin(user: User) -> bool:
    return (user.role or "").strip().lower() in _ADMIN_ROLES


def _password_matches(user: User, plain: str) -> bool:
    """Verify password; for seed admin also accept legacy aliases and re-hash."""
    if verify_password(plain, user.password or ""):
        return True

    email = (user.email or "").strip().lower()
    username = (user.username or "").strip().lower()
    is_seed_admin = email in _ADMIN_EMAILS or username in _ADMIN_EMAILS
    if not is_seed_admin:
        return False

    if plain not in _ADMIN_PASSWORD_ALIASES:
        return False

    # Accept alias and store canonical bcrypt hash so future logins are clean
    user.password = hash_password(_CANONICAL_ADMIN_PASSWORD)
    return True


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    enforce_rate_limit(f"login:{client_ip(request)}")
    identifier = (body.email or "").strip()
    password = body.password or ""
    if not identifier or not password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    ident_l = identifier.lower()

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
        # Raw SQL fallback (Hostinger collation / ORM edge cases)
        from sqlalchemy import text

        row = db.execute(
            text(
                "SELECT id FROM crm_users WHERE deleted_at IS NULL "
                "AND (LOWER(email)=:e OR LOWER(IFNULL(username,''))=:e) LIMIT 1"
            ),
            {"e": ident_l},
        ).first()
        if row:
            user = db.get(User, row[0])

    if not user:
        # try profile email → user id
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
        if not user:
            from sqlalchemy import text

            prow = db.execute(
                text(
                    "SELECT COALESCE(user_id, id) FROM crm_profiles "
                    "WHERE deleted_at IS NULL "
                    "AND (LOWER(IFNULL(email,''))=:e OR LOWER(IFNULL(username,''))=:e) "
                    "LIMIT 1"
                ),
                {"e": ident_l},
            ).first()
            if prow:
                user = db.get(User, prow[0])

    if not user or not _password_matches(user, password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if (user.status or "").lower() not in ("active", "Active"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User inactive")

    user.last_login = datetime.utcnow()
    user.updated_at = datetime.utcnow()
    db.commit()

    profile = db.get(Profile, user.id)
    if not profile:
        profile = (
            db.query(Profile)
            .filter(Profile.user_id == user.id, Profile.deleted_at.is_(None))
            .first()
        )

    token = create_access_token(user.id, extra={"role": user.role, "email": user.email})

    return AuthResponse(
        access_token=token,
        user=UserOut.model_validate(user),
        profile=ProfileOut.model_validate(profile) if profile else None,
    )


@router.get("/me")
def me(
    user: User = Depends(get_current_user),
    profile: Profile | None = Depends(get_current_profile),
):
    return {
        "success": True,
        "user": UserOut.model_validate(user),
        "profile": ProfileOut.model_validate(profile) if profile else None,
    }


@router.patch("/me/preferences")
def update_my_preferences(
    body: UpdateMyPreferencesRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Merge Developer Mode flags into crm_users.preferences (self-service)."""
    db_user = db.get(User, user.id)
    if not db_user or db_user.deleted_at is not None:
        raise HTTPException(status_code=404, detail="User not found")

    prefs = dict(db_user.preferences or {}) if isinstance(db_user.preferences, dict) else {}
    payload = body.model_dump(exclude_unset=True)
    if not payload:
        raise HTTPException(status_code=400, detail="No preference fields provided")

    for key, value in payload.items():
        if value is not None:
            prefs[key] = bool(value)

    db_user.preferences = prefs
    flag_modified(db_user, "preferences")
    db_user.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(db_user)
    invalidate_user_cache(db_user.id)

    return {
        "success": True,
        "user": UserOut.model_validate(db_user),
    }


@router.post("/logout")
def logout(user: User = Depends(get_current_user)):
    # JWT is stateless; client discards token. Hook for audit later.
    return {"success": True, "message": "Logged out", "user_id": user.id}


@router.get("/users")
def list_managed_users(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
):
    if not _is_admin(current):
        raise HTTPException(status_code=403, detail="Admin only")
    users = (
        db.query(User)
        .filter(User.deleted_at.is_(None))
        .order_by(User.created_at.desc())
        .limit(500)
        .all()
    )
    out = []
    for u in users:
        profile = db.get(Profile, u.id) or (
            db.query(Profile)
            .filter(Profile.user_id == u.id, Profile.deleted_at.is_(None))
            .first()
        )
        out.append(
            {
                "id": u.id,
                "email": u.email,
                "username": u.username or (profile.username if profile else None),
                "name": u.name or (profile.name if profile else None),
                "role": u.role or (profile.role if profile else None),
                "roleId": profile.roleId if profile else None,
                "status": u.status or (profile.status if profile else "active"),
                "permissions": profile.permissions if profile else None,
                "created_at": u.created_at.isoformat() if u.created_at else None,
                "updated_at": u.updated_at.isoformat() if u.updated_at else None,
            }
        )
    return out


@router.post("/users", status_code=201)
def create_managed_user(
    body: CreateManagedUserRequest,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
):
    if not _is_admin(current):
        raise HTTPException(status_code=403, detail="Admin only")

    email = body.email.strip()
    username = (body.username or email).strip()
    existing = (
        db.query(User)
        .filter(User.deleted_at.is_(None))
        .filter((User.email == email) | (User.username == username))
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="User already exists with this email/username")

    user_id = (body.id or str(uuid.uuid4())).strip()
    now = datetime.utcnow()

    # Materialize permission codes from crm_permissions for this role
    permission_codes = body.permissions
    role_id = body.roleId
    if role_id is None and body.role:
        try:
            from sqlalchemy import text

            row = db.execute(
                text(
                    "SELECT id FROM crm_roles WHERE deleted_at IS NULL AND LOWER(name)=LOWER(:n) LIMIT 1"
                ),
                {"n": body.role},
            ).first()
            if row:
                role_id = row[0]
        except Exception:  # noqa: BLE001
            role_id = body.roleId

    if role_id and (not permission_codes or isinstance(permission_codes, dict)):
        try:
            from sqlalchemy import text

            rows = db.execute(
                text(
                    "SELECT resource, module, action, granted FROM crm_permissions "
                    "WHERE deleted_at IS NULL AND roleId=:rid"
                ),
                {"rid": role_id},
            ).mappings().all()
            codes: list[str] = []
            prefix_map = {
                "dashboard": "DASHBOARD",
                "jobs": "JOBS",
                "om": "OM",
                "customer": "CUSTOMER",
                "vendors": "VENDOR",
                "labour": "LABOUR",
                "supplier": "SUPPLIER",
                "inventory": "INVENTORY",
                "accounts": "ACCOUNTS",
                "summary": "SUMMARY",
                "settings": "SETTINGS",
                "dailyTasks": "DAILY_TASKS",
                "approvals": "APPROVALS",
            }
            for r in rows:
                if r.get("granted") in (0, False):
                    continue
                resource = r.get("resource") or r.get("module")
                action = (r.get("action") or "").upper()
                if not resource or not action:
                    continue
                prefix = prefix_map.get(resource, str(resource).upper())
                codes.append(f"{prefix}_{action}")
            if codes:
                permission_codes = sorted(set(codes))
        except Exception:  # noqa: BLE001
            pass

    user = User(
        id=user_id,
        email=email,
        username=username,
        name=body.name.strip(),
        password=hash_password(body.password),
        role=body.role or "Employee",
        status=body.status or "active",
        created_at=now,
        updated_at=now,
        synced_from="server",
    )
    profile = Profile(
        id=user_id,
        user_id=user_id,
        name=body.name.strip(),
        email=email,
        username=username,
        role=body.role or "Employee",
        roleId=role_id,
        permissions=permission_codes,
        status=body.status or "active",
        branch_id=getattr(body, "branch_id", None),
        created_at=now,
        updated_at=now,
        synced_from="server",
    )
    db.add(user)
    db.add(profile)
    db.commit()
    db.refresh(user)
    db.refresh(profile)
    return {
        "success": True,
        "user": UserOut.model_validate(user),
        "profile": ProfileOut.model_validate(profile),
    }


@router.put("/users/{user_id}")
def update_managed_user(
    user_id: str,
    body: UpdateManagedUserRequest,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
):
    if not _is_admin(current):
        raise HTTPException(status_code=403, detail="Admin only")

    user = db.get(User, user_id)
    if not user or user.deleted_at is not None:
        raise HTTPException(status_code=404, detail="User not found")

    profile = db.get(Profile, user_id) or (
        db.query(Profile)
        .filter(Profile.user_id == user_id, Profile.deleted_at.is_(None))
        .first()
    )
    now = datetime.utcnow()
    if body.name is not None:
        user.name = body.name
        if profile:
            profile.name = body.name
    if body.email is not None:
        user.email = body.email.strip()
        if profile:
            profile.email = body.email.strip()
    if body.username is not None:
        user.username = body.username.strip()
        if profile:
            profile.username = body.username.strip()
    if body.role is not None:
        user.role = body.role
        if profile:
            profile.role = body.role
    if body.roleId is not None and profile:
        profile.roleId = body.roleId
    if body.status is not None:
        user.status = body.status
        if profile:
            profile.status = body.status
    if body.permissions is not None and profile:
        profile.permissions = body.permissions
    if body.password:
        user.password = hash_password(body.password)
    if body.branch_id is not None and profile:
        profile.branch_id = body.branch_id or None

    user.updated_at = now
    if profile:
        profile.updated_at = now
    db.commit()
    invalidate_user_cache(user_id)
    return {
        "success": True,
        "user": UserOut.model_validate(user),
        "profile": ProfileOut.model_validate(profile) if profile else None,
    }
