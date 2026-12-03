"""Bell notification feed — New Leads + personal Approvals Inbox."""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import Customer, User, Profile
from app.db.models_jobflow import ApprovalRequest
from app.db.session import get_db

logger = logging.getLogger(__name__)
router = APIRouter()


def _as_list(raw: Any) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return [str(x) for x in raw if x is not None and str(x)]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x) for x in parsed if x is not None and str(x)]
        except Exception:  # noqa: BLE001
            return [s.strip() for s in raw.split(",") if s.strip()]
    return []


def _is_addressed_to(row: ApprovalRequest, user_id: str, branch_id: str, is_admin: bool) -> bool:
    recipients = _as_list(row.recipient_ids)
    if not recipients and isinstance(row.data_json, dict):
        recipients = _as_list(row.data_json.get("recipient_ids"))
    to_branches = _as_list(row.to_branch_ids)
    if not to_branches and isinstance(row.data_json, dict):
        to_branches = _as_list(row.data_json.get("to_branch_ids"))

    if recipients or to_branches:
        if user_id and user_id in recipients:
            return True
        if branch_id and branch_id in to_branches:
            return True
        return False
    # Legacy (no recipients) → admin inbox
    return is_admin


def _iso(dt: Any) -> str | None:
    if not dt:
        return None
    try:
        return dt.isoformat()
    except Exception:  # noqa: BLE001
        return str(dt)


@router.get("/feed")
def notification_feed(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
):
    """Return recent new leads + pending approvals addressed to this user/branch."""
    user_id = str(current.id or "")
    profile = None
    try:
        profile = (
            db.query(Profile)
            .filter(Profile.deleted_at.is_(None))
            .filter((Profile.id == user_id) | (Profile.user_id == user_id))
            .first()
        )
    except Exception:  # noqa: BLE001
        try:
            profile = (
                db.query(Profile)
                .filter((Profile.id == user_id) | (Profile.user_id == user_id))
                .first()
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("notifications profile lookup failed: %s", exc)

    branch_id = str(getattr(profile, "branch_id", None) or "") if profile else ""
    role = (getattr(profile, "role", None) or getattr(current, "role", None) or "").strip()
    is_admin = role in ("Super Admin", "Director") or (
        getattr(current, "email", "") in ("admin@malwatrolley.com", "Shahidmultaniii")
    )

    since = datetime.utcnow() - timedelta(days=14)
    items: list[dict[str, Any]] = []

    # New leads (crm_customers.type = lead)
    try:
        q = (
            db.query(Customer)
            .filter(Customer.type == "lead")
            .filter(Customer.created_at >= since)
            .order_by(Customer.created_at.desc())
            .limit(25)
        )
        try:
            leads = q.filter(Customer.deleted_at.is_(None)).all()
        except Exception:  # noqa: BLE001
            db.rollback()
            leads = q.all()
        for lead in leads:
            items.append(
                {
                    "id": lead.id,
                    "kind": "lead",
                    "title": lead.name or "New Lead",
                    "subtitle": " · ".join(
                        [
                            x
                            for x in [
                                lead.phone,
                                getattr(lead, "city", None),
                                getattr(lead, "source", None),
                            ]
                            if x
                        ]
                    ),
                    "created_at": _iso(lead.created_at),
                    "href": "/customer?tab=leads",
                }
            )
    except Exception as exc:  # noqa: BLE001
        logger.warning("notifications leads query failed: %s", exc)
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass

    # Personal approvals inbox
    try:
        q = (
            db.query(ApprovalRequest)
            .filter((ApprovalRequest.status == "pending") | (ApprovalRequest.status.is_(None)))
            .order_by(ApprovalRequest.created_at.desc())
            .limit(80)
        )
        try:
            rows = q.filter(ApprovalRequest.deleted_at.is_(None)).all()
        except Exception:  # noqa: BLE001
            db.rollback()
            rows = q.all()
        count = 0
        for row in rows:
            if not _is_addressed_to(row, user_id, branch_id, is_admin):
                continue
            items.append(
                {
                    "id": row.id,
                    "kind": "inbox",
                    "title": row.subject or "Approval request",
                    "subtitle": " · ".join(
                        [
                            x
                            for x in [row.requester_name, row.branch_name, row.vehicle_no]
                            if x
                        ]
                    ),
                    "created_at": _iso(row.created_at),
                    "href": "/approvals?tab=inbox",
                    "priority": row.priority,
                }
            )
            count += 1
            if count >= 25:
                break
    except Exception as exc:  # noqa: BLE001
        logger.warning("notifications approvals query failed: %s", exc)
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass

    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    return {"success": True, "items": items, "count": len(items)}
