"""Bi-directional sync endpoints for Option B (browser IndexedDB ↔ MySQL)."""
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.db.models import User
from app.db.registry import RESOURCE_MODELS, SYNCABLE_TABLES, ONLINE_ONLY_TABLES
from app.schemas import SyncPushRequest, SyncPushResponse, SyncPushResultItem, SyncPullResponse
from app.services import resource_service as svc

router = APIRouter()

# Dexie / legacy store names → canonical RESOURCE_MODELS keys
_TABLE_ALIASES: dict[str, str] = {
    "sellchallan": "sell_challans",
    "sell_challan": "sell_challans",
    "gstledger": "gst_ledger",
    "voucher": "vouchers",
}


def _resolve_table(table: str) -> str:
    t = (table or "").strip()
    return _TABLE_ALIASES.get(t, t)


def _parse_dt(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00").replace("+00:00", ""))
    except ValueError:
        return None


@router.post("/push", response_model=SyncPushResponse)
def sync_push(
    body: SyncPushRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    results: list[SyncPushResultItem] = []
    svc.set_write_actor(getattr(user, "id", None))

    for item in body.items:
        table = _resolve_table(item.table or "")
        if table in ONLINE_ONLY_TABLES:
            results.append(
                SyncPushResultItem(
                    queue_id=item.queue_id,
                    success=False,
                    error=f"Table '{table}' is online-only; offline writes rejected",
                    skipped=True,
                )
            )
            continue

        if table not in SYNCABLE_TABLES or table not in RESOURCE_MODELS:
            results.append(
                SyncPushResultItem(
                    queue_id=item.queue_id,
                    success=False,
                    error=f"Table '{table}' is not syncable yet",
                    skipped=True,
                )
            )
            continue

        try:
            if item.operation == "delete":
                from app.core.cache import invalidate_on_resource_write

                model = RESOURCE_MODELS[table]
                row = db.get(model, item.record_id)
                if row and getattr(row, "deleted_at", None) is None:
                    if hasattr(row, "deleted_at"):
                        row.deleted_at = datetime.utcnow()
                    if hasattr(row, "status"):
                        row.status = "deleted"
                    if hasattr(row, "updated_at"):
                        row.updated_at = datetime.utcnow()
                    if hasattr(row, "synced_from"):
                        row.synced_from = "client"
                    db.commit()
                    invalidate_on_resource_write(table)
                    svc._notify(table, "deleted", item.record_id, row)
                results.append(SyncPushResultItem(queue_id=item.queue_id, success=True))
                continue

            client_updated = _parse_dt(item.updated_at or (item.data or {}).get("updated_at"))
            outcome = svc.upsert_row(
                db,
                table,
                item.record_id,
                dict(item.data or {}),
                client_updated,
            )
            results.append(
                SyncPushResultItem(
                    queue_id=item.queue_id,
                    success=True,
                    skipped=(outcome == "skipped"),
                    error="Server wins (newer updated_at)" if outcome == "skipped" else None,
                )
            )
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            results.append(
                SyncPushResultItem(queue_id=item.queue_id, success=False, error=str(exc))
            )

    return SyncPushResponse(success=all(r.success for r in results), results=results)


@router.get("/pull", response_model=SyncPullResponse)
def sync_pull(
    table: str = Query(...),
    since: str | None = Query(None),
    limit: int = Query(500, le=2000),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    table = _resolve_table(table)
    if table not in RESOURCE_MODELS:
        raise HTTPException(status_code=400, detail=f"Table '{table}' not syncable yet")

    model = RESOURCE_MODELS[table]
    since_dt = _parse_dt(since)
    query = db.query(model)
    if since_dt and hasattr(model, "updated_at"):
        query = query.filter(model.updated_at > since_dt)

    order_col = getattr(model, "updated_at", model.id)
    rows = query.order_by(order_col.asc()).limit(limit).all()
    records = []
    deleted_ids = []
    for row in rows:
        if getattr(row, "deleted_at", None) is not None or (
            getattr(row, "status", None) or ""
        ).lower() == "deleted":
            deleted_ids.append(row.id)
        else:
            records.append(svc.row_to_dict(row))

    return SyncPullResponse(
        success=True,
        table=table,
        records=records,
        deleted_ids=deleted_ids,
        pulled_at=datetime.utcnow(),
    )


@router.post("/hydrate")
def sync_hydrate(
    body: dict[str, Any],
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """
    Batch pull multiple resources in one HTTP round-trip (cuts PHP bridge hops).
    Body: { "resources": ["customers","jobs",...], "limit": 500, "fields": "summary" }
    Optional per-resource cursor: { "cursors": { "customers": 0 } }  (skip offsets)
    """
    resources = body.get("resources") or []
    if not isinstance(resources, list) or not resources:
        raise HTTPException(status_code=400, detail="resources list required")
    limit = min(int(body.get("limit") or 500), 500)
    fields = body.get("fields")
    cursors = body.get("cursors") if isinstance(body.get("cursors"), dict) else {}

    out: dict[str, Any] = {}
    next_cursors: dict[str, int] = {}
    for name in resources:
        resource = str(name).strip()
        if resource not in RESOURCE_MODELS:
            out[resource] = {"error": "unknown resource", "records": []}
            continue
        skip = int(cursors.get(resource) or 0)
        rows = svc.list_rows(db, resource, skip=skip, limit=limit, fields=fields)
        out[resource] = {"records": rows, "count": len(rows), "skip": skip}
        if len(rows) >= limit:
            next_cursors[resource] = skip + limit

    return {
        "success": True,
        "tables": out,
        "next_cursors": next_cursors,
        "pulled_at": datetime.utcnow().isoformat() + "Z",
    }
