"""Developer Mode — Gemini MCP connection controls."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.deps import get_current_user
from app.db.models import User

router = APIRouter()

PRIVILEGED = {"super admin", "director"}


def _require_admin(user: User) -> None:
    role = str(getattr(user, "role", "") or "").strip().lower()
    email = str(getattr(user, "email", "") or "").strip().lower()
    if role in PRIVILEGED:
        return
    if email in {"admin@malwatrolley.com", "malwatrolley@gmail.com"}:
        return
    raise HTTPException(status_code=403, detail="Developer / admin only")


class McpConfigPatch(BaseModel):
    mcp_enabled: Optional[bool] = Field(None, description="Master MCP on/off")
    gemini_allow: Optional[bool] = Field(
        None, description="Allow Gemini Connectors without Bearer token"
    )
    allow_writes: Optional[bool] = Field(None, description="Allow MCP create/update/delete tools")
    jwt_paused: Optional[bool] = Field(None, description="Pause MCP service JWT minting/use")


def _actor(user: User) -> str:
    return str(getattr(user, "email", None) or getattr(user, "name", None) or user.id)


@router.get("/status")
def mcp_admin_status(user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_admin(user)
    from mcp_server.runtime_gate import public_status

    status = public_status()
    status["ok"] = True
    status["actor"] = _actor(user)
    return status


@router.patch("/config")
def mcp_admin_config(
    body: McpConfigPatch,
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from mcp_server.runtime_gate import update_config

    patch = {k: v for k, v in body.model_dump().items() if v is not None}
    if not patch:
        raise HTTPException(status_code=400, detail="No fields to update")
    cfg = update_config(patch, updated_by=_actor(user))
    return {"ok": True, "config": cfg}


@router.post("/jwt/pause")
def mcp_jwt_pause(user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_admin(user)
    from mcp_server.runtime_gate import pause_jwt
    from mcp_server import crm_client

    cfg = pause_jwt(updated_by=_actor(user))
    crm_client.clear_service_jwt_cache()
    return {"ok": True, "config": cfg}


@router.post("/jwt/resume")
def mcp_jwt_resume(user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_admin(user)
    from mcp_server.runtime_gate import resume_jwt

    cfg = resume_jwt(updated_by=_actor(user))
    return {"ok": True, "config": cfg}


@router.post("/jwt/revoke")
def mcp_jwt_revoke(user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_admin(user)
    from mcp_server.runtime_gate import revoke_jwt

    cfg = revoke_jwt(updated_by=_actor(user))
    return {
        "ok": True,
        "message": "MCP service JWT revoked — next Gemini tool call mints a new token",
        "config": cfg,
    }
