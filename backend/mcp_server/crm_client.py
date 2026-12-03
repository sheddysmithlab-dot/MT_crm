"""Thin HTTP client for Malwa CRM FastAPI (Bearer CRM_JWT)."""
from __future__ import annotations

import asyncio
import concurrent.futures
import json
import os
from pathlib import Path
from typing import Any, Optional

import httpx
from dotenv import load_dotenv

_BACKEND_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_BACKEND_ROOT / ".env")
load_dotenv(Path(__file__).resolve().parent / ".env")

DEFAULT_BASE = "http://127.0.0.1:8000"
MSG_CAP = 400
COMBINED_CAP = 1200

_cached_service_jwt: Optional[str] = None
_cached_service_jwt_gen: int = 0
# In-process FastAPI app (set by asgi_mount) — avoids TCP to 127.0.0.1:8000
# which deadlocks/times out when Gemini MCP tools run inside the same worker.
_asgi_app = None


class CrmClientError(RuntimeError):
    pass


def bind_asgi_app(app) -> None:
    """Use ASGI transport for tool → API calls (same container, no localhost HTTP)."""
    global _asgi_app
    _asgi_app = app


def clear_service_jwt_cache() -> None:
    """Drop cached MCP service JWT (after revoke / pause)."""
    global _cached_service_jwt, _cached_service_jwt_gen
    _cached_service_jwt = None
    _cached_service_jwt_gen = 0


def _api_base() -> str:
    # Same-container Docker / VPS: talk to local FastAPI (published host port is 8015)
    return (os.environ.get("CRM_API_BASE") or DEFAULT_BASE).rstrip("/")


def _mint_service_jwt() -> str:
    """Mint long-lived admin JWT from JWT_SECRET + DB (VPS server-to-server)."""
    global _cached_service_jwt, _cached_service_jwt_gen
    try:
        from mcp_server.runtime_gate import jwt_generation, jwt_paused
    except Exception:  # noqa: BLE001
        jwt_paused = lambda: False  # noqa: E731
        jwt_generation = lambda: 1  # noqa: E731

    if jwt_paused():
        raise CrmClientError("MCP JWT paused by admin — resume from Developer Mode")

    gen = int(jwt_generation() or 1)
    if _cached_service_jwt and _cached_service_jwt_gen == gen:
        return _cached_service_jwt
    try:
        from app.core.security import create_access_token
        from app.db.session import SessionLocal
        from app.db.models import User
    except Exception as exc:  # noqa: BLE001
        raise CrmClientError(f"Cannot mint service JWT (app import failed): {exc}") from exc

    db = SessionLocal()
    try:
        user = (
            db.query(User)
            .filter(
                User.deleted_at.is_(None),
                User.status == "active",
                User.role == "Super Admin",
            )
            .first()
        )
        if not user:
            user = (
                db.query(User)
                .filter(User.deleted_at.is_(None), User.status == "active")
                .first()
            )
        if not user:
            raise CrmClientError("No active CRM user to mint MCP service JWT")
        # Never auto-expire — only Settings → Gemini MCP Pause / Revoke kills it
        _cached_service_jwt = create_access_token(
            str(user.id),
            extra={
                "role": user.role or "Super Admin",
                "email": user.email or "",
                "mcp": True,
                "mcp_gen": gen,
            },
            never_expire=True,
        )
        _cached_service_jwt_gen = gen
        return _cached_service_jwt
    finally:
        db.close()


def _env_jwt() -> str:
    return (os.environ.get("CRM_JWT") or os.environ.get("MALWA_CRM_JWT") or "").strip()


def _jwt(*, force_mint: bool = False) -> str:
    try:
        from mcp_server.runtime_gate import jwt_paused
    except Exception:  # noqa: BLE001
        jwt_paused = lambda: False  # noqa: E731
    if jwt_paused():
        raise CrmClientError("MCP JWT paused by admin — resume from Developer Mode")
    if force_mint:
        clear_service_jwt_cache()
        return _mint_service_jwt()
    env_token = _env_jwt()
    if env_token:
        # Stale CRM_JWT in env caused Gemini 401s — validate before using
        try:
            from app.core.security import decode_access_token

            if decode_access_token(env_token):
                return env_token
        except Exception:  # noqa: BLE001
            pass
        # Fall through to mint never-expire MCP service JWT
    return _mint_service_jwt()


def _headers(*, force_mint: bool = False) -> dict[str, str]:
    return {
        "Accept": "application/json",
        "Authorization": f"Bearer {_jwt(force_mint=force_mint)}",
    }


def _do_http(
    method: str,
    api_path: str,
    url: str,
    *,
    headers: dict[str, str],
    params: dict[str, Any],
    json_body: Optional[dict[str, Any]],
    timeout: float,
) -> httpx.Response:
    if _asgi_app is not None:
        # httpx 0.28: ASGITransport is async-only. Run in a side thread so
        # Gemini MCP tools never TCP-loopback to the same uvicorn worker.
        async def _asgi_call() -> httpx.Response:
            transport = httpx.ASGITransport(app=_asgi_app, raise_app_exceptions=False)
            async with httpx.AsyncClient(
                transport=transport,
                base_url="http://asgi",
                timeout=timeout,
            ) as client:
                return await client.request(
                    method,
                    api_path,
                    headers=headers,
                    params=params,
                    json=json_body,
                )

        def _run() -> httpx.Response:
            return asyncio.run(_asgi_call())

        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            return pool.submit(_run).result(timeout=timeout + 15)

    with httpx.Client(timeout=timeout) as client:
        return client.request(method, url, headers=headers, params=params, json=json_body)


def _request(
    method: str,
    path: str,
    *,
    params: Optional[dict[str, Any]] = None,
    json_body: Optional[dict[str, Any]] = None,
    timeout: float = 60.0,
) -> Any:
    api_path = path if path.startswith("/") else f"/{path}"
    clean = {k: v for k, v in (params or {}).items() if v is not None and v != ""}
    url = f"asgi://crm{api_path}" if _asgi_app is not None else f"{_api_base()}{api_path}"

    try:
        resp = _do_http(
            method,
            api_path,
            url,
            headers={**_headers(), "Content-Type": "application/json"},
            params=clean,
            json_body=json_body,
            timeout=timeout,
        )
        # One automatic remint+retry if JWT was stale / missing-exp / revoked-gen
        if resp.status_code == 401:
            clear_service_jwt_cache()
            resp = _do_http(
                method,
                api_path,
                url,
                headers={**_headers(force_mint=True), "Content-Type": "application/json"},
                params=clean,
                json_body=json_body,
                timeout=timeout,
            )
    except httpx.RequestError as exc:
        raise CrmClientError(f"CRM API unreachable at {url}: {exc}") from exc
    except Exception as exc:  # noqa: BLE001
        if _asgi_app is not None:
            raise CrmClientError(f"CRM ASGI call failed at {url}: {exc}") from exc
        raise

    if resp.status_code == 401:
        raise CrmClientError(
            "CRM API 401 — MCP JWT invalid. Use Settings → Gemini MCP → Revoke/Resume JWT."
        )
    if resp.status_code == 403:
        raise CrmClientError("CRM API 403 — user lacks permission.")
    if resp.status_code >= 400:
        detail = resp.text[:400]
        try:
            detail = json.dumps(resp.json())[:400]
        except Exception:  # noqa: BLE001
            pass
        raise CrmClientError(f"CRM API HTTP {resp.status_code}: {detail}")

    if not resp.content:
        return None
    return resp.json()


# Auth / system stores — MCP must not create/update/delete these
_WRITE_BLOCKED = frozenset(
    {
        "users",
        "profiles",
        "permissions",
        "roles",
        "user_page_visibility",
        "meta",
        "conflicts",
        "offline_operations",
        "syncQueue",
        "sync_status",
        "backup_history",
        "system_logs",
        "job_operations_queue",
    }
)

# Primary business resources Gemini should prefer (full list via list_crm_resources)
_WRITE_HINTS = [
    "customers",
    "customer_ledger_entries",
    "leads",
    "jobs",
    "inspections",
    "estimates",
    "jobsheets",
    "material_plans",
    "invoices",
    "sell_challans",
    "sellchallan",
    "challans",
    "challan",
    "cash_receipts",
    "vouchers",
    "purchases",
    "vendors",
    "vendor_ledger_entries",
    "labour",
    "labour_ledger_entries",
    "suppliers",
    "supplier_ledger_entries",
    "inventory_items",
    "inventory_categories",
    "stock_movements",
    "products",
    "daily_tasks",
    "approval_requests",
    "work_orders",
    "om_recent_jobs",
]


def writes_enabled() -> bool:
    try:
        from mcp_server.runtime_gate import allow_writes

        return bool(allow_writes())
    except Exception:  # noqa: BLE001
        return (os.environ.get("MCP_ALLOW_WRITES") or "1").strip().lower() in (
            "1",
            "true",
            "yes",
        )


def _require_writes() -> None:
    if not writes_enabled():
        raise CrmClientError("MCP writes disabled (Developer Mode / MCP_ALLOW_WRITES)")


def _parse_payload(payload_json: str | dict[str, Any] | None) -> dict[str, Any]:
    if payload_json is None or payload_json == "":
        return {}
    if isinstance(payload_json, dict):
        return dict(payload_json)
    text = str(payload_json).strip()
    if not text:
        return {}
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise CrmClientError(f"payload_json is not valid JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise CrmClientError("payload_json must be a JSON object {...}")
    return data


def _normalize_resource(resource: str) -> str:
    name = (resource or "").strip()
    if not name:
        raise CrmClientError("resource is required")
    # common aliases
    aliases = {
        "customer": "customers",
        "customer_ledger": "customer_ledger_entries",
        "ledger": "customer_ledger_entries",
        "sell_challan": "sell_challans",
        "sellchallan": "sell_challans",
        "job": "jobs",
        "vendor": "vendors",
        "supplier": "suppliers",
        "invoice": "invoices",
        "estimate": "estimates",
        "inspection": "inspections",
        "jobsheet": "jobsheets",
        "voucher": "vouchers",
        "purchase": "purchases",
        "cash_receipt": "cash_receipts",
        "receipt": "cash_receipts",
    }
    return aliases.get(name.lower(), name)


def _assert_writable(resource: str) -> str:
    name = _normalize_resource(resource)
    if name in _WRITE_BLOCKED:
        raise CrmClientError(f"Resource {name!r} is blocked for MCP writes (auth/system)")
    return name


def list_crm_resources() -> dict[str, Any]:
    data = _request("GET", "/api/resources")
    names = []
    if isinstance(data, dict):
        names = list(data.get("resources") or [])
    writable = sorted(n for n in names if n not in _WRITE_BLOCKED)
    preferred = [n for n in _WRITE_HINTS if n in set(writable)]
    return {
        "writes_enabled": writes_enabled(),
        "count": len(writable),
        "preferred": preferred,
        "resources": writable,
        "blocked": sorted(_WRITE_BLOCKED),
        "modules": data.get("modules") if isinstance(data, dict) else None,
    }


def search_resource(
    *,
    resource: str,
    q: Optional[str] = None,
    customer_id: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = 50,
) -> dict[str, Any]:
    name = _normalize_resource(resource)
    lim = min(max(int(limit or 50), 1), 500)
    data = _request(
        "GET",
        f"/api/resources/{name}",
        params={
            "q": (q or "").strip() or None,
            "customer_id": (customer_id or "").strip() or None,
            "status": (status or "").strip() or None,
            "limit": lim,
            "fields": "summary",
        },
    )
    rows = data if isinstance(data, list) else (data.get("items") or data.get("data") or [])
    if not isinstance(rows, list):
        rows = []
    return {"resource": name, "count": len(rows), "items": rows}


def get_resource_record(*, resource: str, record_id: str) -> dict[str, Any]:
    name = _normalize_resource(resource)
    rid = (record_id or "").strip()
    if not rid:
        raise CrmClientError("record_id is required")
    row = _request("GET", f"/api/resources/{name}/{rid}")
    if not isinstance(row, dict):
        raise CrmClientError("Unexpected get response")
    return {"resource": name, "record": row}


def _normalize_jobsheet_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Map Gemini flat items[] into inspection_items / extra_work that Job Sheet edit loads."""
    body = dict(payload)

    def _as_list(value: Any) -> list:
        cur = value
        for _ in range(3):
            if isinstance(cur, str) and cur.strip()[:1] in "{[":
                try:
                    cur = json.loads(cur)
                    continue
                except Exception:  # noqa: BLE001
                    return []
            break
        if isinstance(cur, list):
            return [x for x in cur if isinstance(x, dict)]
        if isinstance(cur, dict):
            nested = cur.get("inspection_items") or cur.get("items") or []
            return [x for x in nested if isinstance(x, dict)] if isinstance(nested, list) else []
        return []

    def _map_line(raw: dict[str, Any]) -> dict[str, Any]:
        cost = float(raw.get("cost") or raw.get("rate") or raw.get("amount") or 0) or 0.0
        qty = float(raw.get("qty") or raw.get("quantity") or 1) or 1.0
        total = float(raw.get("total") or raw.get("amount") or (cost * qty)) or 0.0
        work_by = raw.get("workBy") or raw.get("work_by") or raw.get("workOrder") or "Labour"
        return {
            "item": str(raw.get("item") or raw.get("work") or raw.get("name") or "").strip(),
            "category": raw.get("category") or "",
            "condition": raw.get("condition") or "OK",
            "cost": cost,
            "qty": qty,
            "multiplier": float(raw.get("multiplier") or 1) or 1.0,
            "total": total,
            "workBy": work_by,
            "notes": raw.get("notes") or "",
            "workOrder": raw.get("workOrder") or work_by,
            "assignedTo": raw.get("assignedTo") or raw.get("assigned_to") or "",
            "_is_extra": bool(raw.get("is_extra") or raw.get("isExtra") or False),
        }

    insp = _as_list(body.get("inspection_items"))
    extra = _as_list(body.get("extra_work"))
    if not insp and not extra:
        flat = _as_list(body.get("items"))
        mapped = [_map_line(x) for x in flat]
        insp = [{k: v for k, v in x.items() if k != "_is_extra"} for x in mapped if not x["_is_extra"]]
        extra = [{k: v for k, v in x.items() if k != "_is_extra"} for x in mapped if x["_is_extra"]]
    else:
        insp = [{k: v for k, v in _map_line(x).items() if k != "_is_extra"} for x in insp]
        extra = [{k: v for k, v in _map_line(x).items() if k != "_is_extra"} for x in extra]

    body["inspection_items"] = insp
    body["extra_work"] = extra
    body["items"] = {"inspection_items": insp, "extra_work": extra}
    sub_i = round(sum(float(x.get("total") or x.get("cost") or 0) for x in insp), 2)
    sub_e = round(sum(float(x.get("total") or x.get("cost") or 0) for x in extra), 2)
    total = round(sub_i + sub_e, 2)
    body.setdefault("subtotal_inspection", sub_i)
    body.setdefault("subtotal_extra", sub_e)
    body.setdefault("total", body.get("total") or total)
    body.setdefault("grand_total", body.get("grand_total") or body.get("total") or total)
    body.setdefault("status", body.get("status") or "in-progress")
    if body.get("phone") and not body.get("contact_no"):
        body["contact_no"] = body["phone"]
    if body.get("contact_no") and not body.get("phone"):
        body["phone"] = body["contact_no"]
    return body


def create_resource(*, resource: str, payload: dict[str, Any]) -> dict[str, Any]:
    _require_writes()
    name = _assert_writable(resource)
    if not payload:
        raise CrmClientError("payload is required for create")
    body = dict(payload)
    # Ensure id for clients that expect UUID (API also accepts without)
    if not body.get("id"):
        import uuid

        body["id"] = str(uuid.uuid4())
    if name in ("jobsheets", "jobsheet"):
        body = _normalize_jobsheet_payload(body)
    if "status" not in body and name in (
        "customers",
        "vendors",
        "labour",
        "suppliers",
        "jobs",
        "leads",
    ):
        body.setdefault("status", "active")
    row = _request("POST", f"/api/resources/{name}", json_body=body)
    if not isinstance(row, dict):
        raise CrmClientError("Unexpected create response")
    return {"resource": name, "created": True, "id": row.get("id") or body.get("id"), "record": row}


def update_resource(*, resource: str, record_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    _require_writes()
    name = _assert_writable(resource)
    rid = (record_id or "").strip()
    if not rid:
        raise CrmClientError("record_id is required")
    if not payload:
        raise CrmClientError("payload is required for update")
    body = dict(payload)
    if name in ("jobsheets", "jobsheet") and (
        "items" in body or "inspection_items" in body or "extra_work" in body
    ):
        body = _normalize_jobsheet_payload(body)
    row = _request("PUT", f"/api/resources/{name}/{rid}", json_body=body)
    if not isinstance(row, dict):
        raise CrmClientError("Unexpected update response")
    return {"resource": name, "updated": True, "id": rid, "record": row}


def delete_resource(*, resource: str, record_id: str) -> dict[str, Any]:
    _require_writes()
    name = _assert_writable(resource)
    rid = (record_id or "").strip()
    if not rid:
        raise CrmClientError("record_id is required")
    row = _request("DELETE", f"/api/resources/{name}/{rid}")
    return {"resource": name, "deleted": True, "id": rid, "result": row}


def create_customer(*, payload: dict[str, Any]) -> dict[str, Any]:
    body = dict(payload)
    body.setdefault("type", body.get("type") or "customer")
    body.setdefault("status", "active")
    return create_resource(resource="customers", payload=body)


def create_customer_ledger_entry(*, payload: dict[str, Any]) -> dict[str, Any]:
    body = dict(payload)
    if not body.get("customer_id") and not body.get("customerId"):
        raise CrmClientError("customer_id is required for ledger entry")
    body["customer_id"] = body.get("customer_id") or body.get("customerId")
    # Normalize money fields used by UI
    if "debit" in body and "debit_amount" not in body:
        body["debit_amount"] = body["debit"]
    if "credit" in body and "credit_amount" not in body:
        body["credit_amount"] = body["credit"]
    if "debit_amount" in body and "debit" not in body:
        body["debit"] = body["debit_amount"]
    if "credit_amount" in body and "credit" not in body:
        body["credit"] = body["credit_amount"]
    body.setdefault("entry_date", body.get("date"))
    body.setdefault("date", body.get("entry_date"))
    return create_resource(resource="customer_ledger_entries", payload=body)


def _clip(text: Any, n: int = MSG_CAP) -> str:
    s = str(text or "").strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def _slim_capture(row: dict[str, Any], *, detail: bool = False) -> dict[str, Any]:
    extracted = row.get("extracted_json") or row.get("extracted") or {}
    if not isinstance(extracted, dict):
        extracted = {}
    header = extracted.get("header") if isinstance(extracted.get("header"), dict) else {}
    items_raw = row.get("items") or extracted.get("items") or []
    items: list[dict[str, Any]] = []
    if isinstance(items_raw, list):
        for it in items_raw[:20]:
            if not isinstance(it, dict):
                continue
            items.append(
                {
                    "work_name": it.get("work_name") or it.get("work") or it.get("name"),
                    "qty": it.get("qty"),
                    "unit": it.get("unit"),
                    "rate": it.get("rate"),
                    "amount": it.get("amount"),
                    "source": it.get("source"),
                }
            )
    out: dict[str, Any] = {
        "id": row.get("id"),
        "status": row.get("status"),
        "analysis_status": row.get("analysis_status"),
        "target_module": row.get("target_module"),
        "suggested_page": row.get("suggested_page"),
        "ai_doc_type": row.get("ai_doc_type") or extracted.get("doc_type"),
        "vehicle_no": row.get("vehicle_no"),
        "sender_name": row.get("sender_name"),
        "sender_phone": row.get("sender_phone"),
        "chat_name": row.get("chat_name"),
        "captured_at": row.get("captured_at"),
        "message_text": _clip(row.get("message_text")),
        "header": header,
        "items": items,
        "ai_confidence": row.get("ai_confidence"),
    }
    if detail:
        out["ocr_text"] = _clip(row.get("ocr_text"), COMBINED_CAP)
        out["transcript_text"] = _clip(row.get("transcript_text"), COMBINED_CAP)
        out["combined_text"] = _clip(extracted.get("combined_text"), COMBINED_CAP)
        out["used_ai"] = extracted.get("used_ai")
        out["rate_matches"] = extracted.get("rate_matches")
        out["ai_error"] = extracted.get("ai_error") or row.get("analysis_error")
    return out


def _slim_customer(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "name": row.get("name"),
        "company": row.get("company"),
        "phone": row.get("phone"),
        "email": row.get("email"),
        "type": row.get("type"),
        "status": row.get("status"),
        "gstin": row.get("gstin") or row.get("gst_number"),
        "city": row.get("city"),
    }


def _slim_job(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "job_no": row.get("job_no"),
        "vehicle_no": row.get("vehicle_no"),
        "customer_name": row.get("customer_name") or row.get("party_name"),
        "party_name": row.get("party_name"),
        "status": row.get("status"),
        "phone": row.get("phone") or row.get("contact_no"),
        "updated_at": row.get("updated_at") or row.get("date"),
    }


def list_inbox(
    *,
    module: Optional[str] = None,
    status: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 30,
) -> dict[str, Any]:
    data = _request(
        "GET",
        "/api/integrations/whatsapp-web/inbox",
        params={
            "module": module,
            "status": status,
            "q": q,
            "limit": min(max(int(limit or 30), 1), 100),
        },
    )
    items = data.get("items") if isinstance(data, dict) else data
    if not isinstance(items, list):
        items = []
    return {
        "total": (data.get("total") if isinstance(data, dict) else len(items)) or len(items),
        "items": [_slim_capture(x) for x in items if isinstance(x, dict)],
    }


def get_capture(capture_id: str) -> dict[str, Any]:
    if not str(capture_id or "").strip():
        raise CrmClientError("capture_id is required")
    data = _request("GET", f"/api/integrations/whatsapp-web/inbox/{str(capture_id).strip()}")
    if not isinstance(data, dict):
        raise CrmClientError("Unexpected capture response")
    return _slim_capture(data, detail=True)


def summarize_inbox(*, module: Optional[str] = None, limit: int = 100) -> dict[str, Any]:
    data = list_inbox(module=module, status=None, q=None, limit=limit)
    by_module: dict[str, int] = {}
    by_status: dict[str, int] = {}
    by_analysis: dict[str, int] = {}
    pending_samples: list[dict[str, Any]] = []
    for row in data["items"]:
        mod = str(row.get("target_module") or "unassigned")
        st = str(row.get("status") or "unknown")
        an = str(row.get("analysis_status") or "none")
        by_module[mod] = by_module.get(mod, 0) + 1
        by_status[st] = by_status.get(st, 0) + 1
        by_analysis[an] = by_analysis.get(an, 0) + 1
        if st == "pending" and len(pending_samples) < 8:
            pending_samples.append(
                {
                    "id": row.get("id"),
                    "module": mod,
                    "vehicle_no": row.get("vehicle_no"),
                    "sender_name": row.get("sender_name"),
                    "message_text": row.get("message_text"),
                    "ai_doc_type": row.get("ai_doc_type"),
                }
            )
    return {
        "scanned": len(data["items"]),
        "api_total": data.get("total"),
        "by_module": by_module,
        "by_status": by_status,
        "by_analysis_status": by_analysis,
        "pending_samples": pending_samples,
    }


def _money(value: Any) -> float:
    try:
        if value is None or value == "":
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _ledger_debit(row: dict[str, Any]) -> float:
    return _money(row.get("debit_amount") if row.get("debit_amount") not in (None, "") else row.get("debit"))


def _ledger_credit(row: dict[str, Any]) -> float:
    return _money(row.get("credit_amount") if row.get("credit_amount") not in (None, "") else row.get("credit"))


def _slim_ledger(row: dict[str, Any]) -> dict[str, Any]:
    debit = _ledger_debit(row)
    credit = _ledger_credit(row)
    return {
        "id": row.get("id"),
        "entry_date": row.get("entry_date") or row.get("date"),
        "vehicle_no": row.get("vehicle_no"),
        "type": row.get("type"),
        "challan_no": row.get("challan_no")
        or row.get("reference_no")
        or ((row.get("data_json") or {}) if isinstance(row.get("data_json"), dict) else {}).get("challan_no"),
        "description": _clip(
            row.get("description") or row.get("particular") or row.get("particulars"),
            COMBINED_CAP,
        ),
        "debit": debit,
        "credit": credit,
        "reference_type": row.get("reference_type"),
        "reference_id": row.get("reference_id"),
        "customer_id": row.get("customer_id") or row.get("customerId"),
        "customer_name": row.get("customer_name"),
    }


def search_customers(*, q: str, limit: int = 20) -> dict[str, Any]:
    if not (q or "").strip():
        raise CrmClientError("q is required for search_customers")
    data = _request(
        "GET",
        "/api/customers",
        params={"q": q.strip(), "limit": min(max(int(limit or 20), 1), 100)},
    )
    rows = data if isinstance(data, list) else (data.get("items") or data.get("data") or [])
    if not isinstance(rows, list):
        rows = []
    return {
        "q": q.strip(),
        "count": len(rows),
        "items": [_slim_customer(x) for x in rows if isinstance(x, dict)],
        "note": "Master row only — for hisab/balance call get_customer_ledger (customer.current_balance may be stale).",
    }


def resolve_customer(*, customer_id: Optional[str] = None, q: Optional[str] = None) -> dict[str, Any]:
    cid = (customer_id or "").strip()
    if cid:
        try:
            row = _request("GET", f"/api/customers/{cid}")
            if isinstance(row, dict) and row.get("id"):
                return _slim_customer(row)
        except CrmClientError:
            pass
    query = (q or "").strip()
    if not query and not cid:
        raise CrmClientError("customer_id or q (phone/name) is required")
    found = search_customers(q=query or cid, limit=10)
    items = found.get("items") or []
    if not items:
        raise CrmClientError(f"No customer found for {query or cid!r}")
    # Prefer exact phone match when q looks like a phone
    digits = "".join(ch for ch in (query or "") if ch.isdigit())
    if len(digits) >= 8:
        for item in items:
            phone = "".join(ch for ch in str(item.get("phone") or "") if ch.isdigit())
            if phone.endswith(digits) or digits.endswith(phone):
                return item
    return items[0]


def get_customer_ledger(
    *,
    customer_id: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 100,
) -> dict[str, Any]:
    """Customer Ledger tab data: entries + totals (same source as CRM UI)."""
    customer = resolve_customer(customer_id=customer_id, q=q)
    cid = str(customer.get("id") or "").strip()
    if not cid:
        raise CrmClientError("Resolved customer has no id")

    lim = min(max(int(limit or 100), 1), 500)
    data = _request(
        "GET",
        "/api/resources/customer_ledger_entries",
        params={
            "customer_id": cid,
            "limit": lim,
            "fields": "summary",
        },
    )
    rows = data if isinstance(data, list) else (data.get("items") or data.get("data") or [])
    if not isinstance(rows, list):
        rows = []

    # Keep only this customer (API filters by customer_id; client filter is safety net)
    filtered = [
        r
        for r in rows
        if isinstance(r, dict)
        and str(r.get("customer_id") or r.get("customerId") or "") == cid
    ]
    entries = [_slim_ledger(r) for r in filtered]
    # Newest first already from API; keep chronological for running balance display optional
    total_debit = round(sum(e["debit"] for e in entries), 2)
    total_credit = round(sum(e["credit"] for e in entries), 2)
    balance = round(total_debit - total_credit, 2)

    return {
        "customer": customer,
        "entry_count": len(entries),
        "total_debit": total_debit,
        "total_credit": total_credit,
        "current_balance": balance,
        "balance_side": "Dr" if balance > 0 else ("Cr" if balance < 0 else "Nil"),
        "entries": entries,
        "note": "Totals from crm_customer_ledger_entries (Customer Ledger). Ignore stale customers.current_balance.",
    }


def search_jobs(*, vehicle_no: Optional[str] = None, q: Optional[str] = None, limit: int = 20) -> dict[str, Any]:
    query = (vehicle_no or q or "").strip()
    if not query:
        raise CrmClientError("vehicle_no or q is required for search_jobs")
    data = _request(
        "GET",
        "/api/resources/jobs",
        params={"q": query, "limit": min(max(int(limit or 20), 1), 100), "fields": "summary"},
    )
    rows = data if isinstance(data, list) else (data.get("items") or data.get("data") or [])
    if not isinstance(rows, list):
        rows = []
    # Also try sell_challans / estimates by phone or vehicle for richer answers
    challans: list[dict[str, Any]] = []
    try:
        ch = _request(
            "GET",
            "/api/resources/sell_challans",
            params={"q": query, "limit": min(max(int(limit or 20), 1), 50), "fields": "summary"},
        )
        ch_rows = ch if isinstance(ch, list) else []
        for row in ch_rows:
            if not isinstance(row, dict):
                continue
            challans.append(
                {
                    "id": row.get("id"),
                    "challan_no": row.get("challan_no"),
                    "vehicle_no": row.get("vehicle_no"),
                    "party_name": row.get("party_name"),
                    "phone": row.get("phone") or row.get("contact_no"),
                    "final_settled_amount": row.get("final_settled_amount"),
                    "payment_received": row.get("payment_received"),
                    "balance_due": row.get("balance_due") or row.get("due_amount"),
                    "date": row.get("date") or row.get("estimate_date"),
                    "status": row.get("status"),
                }
            )
    except CrmClientError:
        challans = []

    return {
        "q": query,
        "count": len(rows),
        "items": [_slim_job(x) for x in rows if isinstance(x, dict)],
        "sell_challans": challans,
    }
