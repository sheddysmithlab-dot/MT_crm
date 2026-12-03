"""Malwa CRM MCP tools — Streamable HTTP (Gemini remote / VPS)."""

import json
import os

from mcp.server.fastmcp import FastMCP

from mcp_server import crm_client
from mcp_server.crm_client import CrmClientError

# When mounted on FastAPI at /mcp, path must be "/". Standalone http_app uses "/mcp".
_STREAM_PATH = (os.environ.get("MCP_STREAM_PATH") or "/mcp").strip() or "/mcp"

mcp = FastMCP(
    "malwa-crm",
    instructions=(
        "Malwa CRM tools talk to the live MySQL CRM via /api/resources. "
        "READ: for customer hisab/balance ALWAYS use get_customer_ledger "
        "(search_customers master balance is often stale). "
        "WRITE: use list_crm_resources then create_crm_record / update_crm_record "
        "with payload_json as a JSON object string. "
        "Prefer create_customer / create_customer_ledger_entry for those entities. "
        "Confirm vehicle/phone/amount with the user before writing money entries. "
        "Do not invent ids that already exist; omit id to auto-generate UUID. "
        "users/profiles/roles/permissions are blocked. Soft-delete via delete_crm_record."
    ),
    host=os.environ.get("MCP_HOST", "0.0.0.0"),
    port=int(os.environ.get("MCP_PORT", "8016")),
    streamable_http_path=_STREAM_PATH,
    stateless_http=True,
    json_response=True,
)


def _ok(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)


def _err(exc: Exception) -> str:
    return json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False)


def _opt(value: str):
    text = (value or "").strip()
    return text or None


@mcp.tool()
def list_data_review(
    module: str = "",
    status: str = "",
    q: str = "",
    limit: int = 30,
) -> str:
    """List WhatsApp Data / intake inbox rows.

    Args:
        module: Optional filter: jobs, accounts, customer, vendors, supplier, labour, other.
        status: Optional: pending, approved, rejected, ignored, analyzing.
        q: Optional search (sender, phone, message, vehicle, chat).
        limit: Max rows 1–100 (default 30).
    """
    try:
        data = crm_client.list_inbox(
            module=_opt(module), status=_opt(status), q=_opt(q), limit=limit
        )
        return _ok({"ok": True, **data})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def get_capture(capture_id: str) -> str:
    """Get one inbox capture (OCR/transcript/header/items; media stripped).

    Args:
        capture_id: Capture id from list_data_review.
    """
    try:
        return _ok({"ok": True, "capture": crm_client.get_capture(capture_id)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def summarize_inbox(module: str = "", limit: int = 100) -> str:
    """Counts by module/status plus a few pending samples.

    Args:
        module: Optional module filter.
        limit: Rows to scan 1–100 (default 100).
    """
    try:
        return _ok({"ok": True, **crm_client.summarize_inbox(module=_opt(module), limit=limit)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def search_customers(q: str, limit: int = 20) -> str:
    """Search customer master by name, phone, email, or company (profile only).

    Does NOT include ledger hisab. For balance/entries use get_customer_ledger.

    Args:
        q: Search text (required).
        limit: Max rows 1–100 (default 20).
    """
    try:
        return _ok({"ok": True, **crm_client.search_customers(q=q, limit=limit)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def get_customer_ledger(q: str = "", customer_id: str = "", limit: int = 100) -> str:
    """Customer Ledger hisab from CRM DB (same data as Customer → Customer Ledger UI).

    Returns customer profile, entry list (date, vehicle, type, challan, debit, credit),
    total_debit, total_credit, and current_balance. Use for any phone/name hisab query.

    Args:
        q: Phone or customer name (e.g. 7869950141 or DIPL). Prefer this when id unknown.
        customer_id: CRM customer UUID when known.
        limit: Max ledger rows 1–500 (default 100).
    """
    try:
        return _ok(
            {
                "ok": True,
                **crm_client.get_customer_ledger(
                    customer_id=_opt(customer_id),
                    q=_opt(q),
                    limit=limit,
                ),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def search_jobs(vehicle_no: str = "", q: str = "", limit: int = 20) -> str:
    """Search jobs and sell challans by vehicle number, phone, or free text.

    Args:
        vehicle_no: Vehicle registration when known.
        q: Free-text / phone if vehicle_no empty.
        limit: Max rows 1–100 (default 20).
    """
    try:
        return _ok(
            {
                "ok": True,
                **crm_client.search_jobs(vehicle_no=_opt(vehicle_no), q=_opt(q), limit=limit),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def list_crm_resources() -> str:
    """List CRM resource names available for read/write via MCP (blocked auth stores excluded)."""
    try:
        return _ok({"ok": True, **crm_client.list_crm_resources()})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def search_crm(
    resource: str,
    q: str = "",
    customer_id: str = "",
    status: str = "",
    limit: int = 50,
) -> str:
    """Search/list any CRM resource (customers, vendors, sell_challans, vouchers, …).

    Args:
        resource: Store name from list_crm_resources (e.g. customers, vendors, invoices).
        q: Optional free-text search.
        customer_id: Optional FK filter when resource has customer_id.
        status: Optional status filter.
        limit: Max rows 1–500 (default 50).
    """
    try:
        return _ok(
            {
                "ok": True,
                **crm_client.search_resource(
                    resource=resource,
                    q=_opt(q),
                    customer_id=_opt(customer_id),
                    status=_opt(status),
                    limit=limit,
                ),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def get_crm_record(resource: str, record_id: str) -> str:
    """Fetch one CRM row by resource + id.

    Args:
        resource: Store name (e.g. customers, jobsheets, sell_challans).
        record_id: Row UUID / id.
    """
    try:
        return _ok(
            {
                "ok": True,
                **crm_client.get_resource_record(resource=resource, record_id=record_id),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def create_crm_record(resource: str, payload_json: str) -> str:
    """INSERT a new CRM row into any writable resource (full CRM write API).

    Args:
        resource: Target store (customers, customer_ledger_entries, jobs, estimates,
            jobsheets, sell_challans, invoices, vouchers, vendors, labour, suppliers,
            cash_receipts, purchases, inventory_items, daily_tasks, …).
        payload_json: JSON object string of fields. Example:
            {"name":"DIPL","phone":"7869950141","type":"customer","status":"active"}
            Omit id to auto-generate UUID.
    """
    try:
        payload = crm_client._parse_payload(payload_json)
        return _ok({"ok": True, **crm_client.create_resource(resource=resource, payload=payload)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def update_crm_record(resource: str, record_id: str, payload_json: str) -> str:
    """UPDATE fields on an existing CRM row.

    Args:
        resource: Store name.
        record_id: Existing row id.
        payload_json: JSON object of fields to merge/update.
    """
    try:
        payload = crm_client._parse_payload(payload_json)
        return _ok(
            {
                "ok": True,
                **crm_client.update_resource(
                    resource=resource, record_id=record_id, payload=payload
                ),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def delete_crm_record(resource: str, record_id: str) -> str:
    """Soft-delete a CRM row (sets deleted_at when supported).

    Args:
        resource: Store name (users/profiles blocked).
        record_id: Row id to delete.
    """
    try:
        return _ok(
            {
                "ok": True,
                **crm_client.delete_resource(resource=resource, record_id=record_id),
            }
        )
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def create_customer(payload_json: str) -> str:
    """Create a customer/lead in crm_customers.

    Args:
        payload_json: JSON e.g. {"name":"Acme","phone":"98xxxxxxxx","type":"customer",
            "company":"","address":"Indore","status":"active"}
    """
    try:
        payload = crm_client._parse_payload(payload_json)
        return _ok({"ok": True, **crm_client.create_customer(payload=payload)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)


@mcp.tool()
def create_customer_ledger_entry(payload_json: str) -> str:
    """Insert a Customer Ledger debit/credit row (hisab entry).

    Args:
        payload_json: JSON with customer_id (required) plus e.g.
            {"customer_id":"...","entry_date":"2026-11-04","type":"sale",
             "vehicle_no":"MP 09 HH 9756","description":"...","debit":16500,"credit":0}
            or type payment with credit amount.
    """
    try:
        payload = crm_client._parse_payload(payload_json)
        return _ok({"ok": True, **crm_client.create_customer_ledger_entry(payload=payload)})
    except CrmClientError as exc:
        return _err(exc)
    except Exception as exc:  # noqa: BLE001
        return _err(exc)
