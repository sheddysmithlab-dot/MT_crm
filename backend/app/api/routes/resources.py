"""Generic REST CRUD for all registered CRM resources."""
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_get, cache_set, master_key, settings_key, perm_key
from app.db.session import get_db
from app.db.models import User
from app.db.registry import RESOURCE_MODELS, ONLINE_ONLY_TABLES, MODULE_STORES
from app.services import resource_service as svc

router = APIRouter()

# Hot master / settings tables — Redis list cache (invalidated on write)
_MASTER_CACHE = {
    "inventory_categories",
    "vehicle_brands",
    "cities",
    "roles",
    "permissions",
}
_SETTINGS_CACHE = {"settings", "company", "company_details", "multipliers", "rate_list_memory"}


@router.get("")
def list_resources(_: User = Depends(get_current_user)):
    return {
        "success": True,
        "resources": sorted(RESOURCE_MODELS.keys()),
        "modules": MODULE_STORES,
        "online_only": sorted(ONLINE_ONLY_TABLES),
        "architecture": "BACKEND_COMPLETE_ARCHITECTURE Option B",
    }


@router.get("/{resource}")
def list_items(
    resource: str,
    q: str | None = Query(None),
    status: str | None = Query(None),
    customer_id: str | None = Query(None, description="Filter by customer_id / customerId"),
    skip: int = 0,
    limit: int = Query(100, le=500),
    fields: str | None = Query(
        None,
        description="summary|slim|list = omit heavy nested blobs (items/images/findings)",
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # Cache only unfiltered first-page master/settings reads
    use_cache = (
        not q
        and not status
        and not customer_id
        and skip == 0
        and limit <= 500
        and (fields or "") in ("", None, "summary", "slim", "list")
    )
    cache_k = None
    ttl = 300
    if use_cache and resource in _MASTER_CACHE:
        cache_k = master_key(f"{resource}:{fields or 'full'}:{limit}")
        ttl = 1800
    elif use_cache and resource in _SETTINGS_CACHE:
        cache_k = settings_key(f"{resource}:{fields or 'full'}:{limit}")
        ttl = 600
    elif use_cache and resource == "profiles":
        cache_k = perm_key(f"profiles:{user.id}:{limit}")
        ttl = 300

    if cache_k:
        hit = cache_get(cache_k)
        if isinstance(hit, list):
            return hit

    rows = svc.list_rows(
        db,
        resource,
        q=q,
        status=status,
        skip=skip,
        limit=limit,
        fields=fields,
        customer_id=customer_id,
    )
    if cache_k:
        cache_set(cache_k, rows, ttl=ttl)
    return rows


@router.get("/{resource}/{record_id}")
def get_item(
    resource: str,
    record_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return svc.get_row(db, resource, record_id)


@router.post("/{resource}", status_code=201)
def create_item(
    resource: str,
    body: dict[str, Any],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if resource in ONLINE_ONLY_TABLES:
        # Still allow online create via API — only sync/offline is blocked
        pass
    svc.set_write_actor(getattr(user, "id", None))
    return svc.create_row(db, resource, body)


@router.put("/{resource}/{record_id}")
def update_item(
    resource: str,
    record_id: str,
    body: dict[str, Any],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    svc.set_write_actor(getattr(user, "id", None))
    return svc.update_row(db, resource, record_id, body)


@router.delete("/{resource}/{record_id}")
def delete_item(
    resource: str,
    record_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    svc.set_write_actor(getattr(user, "id", None))
    return svc.delete_row(db, resource, record_id)
