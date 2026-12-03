"""eTimeOffice / Team Office HTTP client (Basic auth CorpId:User:Pass:true)."""
from __future__ import annotations

import base64
import logging
from typing import Any
from urllib.parse import quote

import httpx

from app.core.config import settings

logger = logging.getLogger("etimeoffice")


class ETimeOfficeError(Exception):
    def __init__(self, message: str, *, status_code: int | None = None, payload: Any = None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload


def _auth_header() -> str:
    corp = (settings.ETIMEOFFICE_CORP_ID or "").strip()
    user = (settings.ETIMEOFFICE_USERNAME or "").strip()
    pwd = settings.ETIMEOFFICE_PASSWORD or ""
    if not corp or not user or not pwd:
        raise ETimeOfficeError("eTimeOffice credentials not configured (CORP_ID / USERNAME / PASSWORD)")
    raw = f"{corp}:{user}:{pwd}:true"
    return "Basic " + base64.b64encode(raw.encode("utf-8")).decode("ascii")


def credentials_configured() -> bool:
    return bool(
        (settings.ETIMEOFFICE_CORP_ID or "").strip()
        and (settings.ETIMEOFFICE_USERNAME or "").strip()
        and (settings.ETIMEOFFICE_PASSWORD or "")
    )


def download_punch_data(
    *,
    from_date: str,
    to_date: str,
    emp_code: str = "ALL",
    timeout: float = 60.0,
) -> dict[str, Any]:
    """
    GET DownloadPunchData.
    from_date / to_date: DD/MM/YYYY_HH:MM (eTimeOffice format).
    Returns parsed JSON with PunchData list.
    """
    base = (settings.ETIMEOFFICE_BASE_URL or "https://api.etimeoffice.com/api").rstrip("/")
    emp = quote(str(emp_code or "ALL").strip() or "ALL", safe="")
    fd = quote(str(from_date).strip(), safe="")
    td = quote(str(to_date).strip(), safe="")
    url = f"{base}/DownloadPunchData?Empcode={emp}&FromDate={fd}&ToDate={td}"

    headers = {
        "Authorization": _auth_header(),
        "Accept": "application/json",
        "Cache-Control": "no-cache",
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.get(url, headers=headers)
    except httpx.HTTPError as exc:
        raise ETimeOfficeError(f"eTimeOffice network error: {exc}") from exc

    try:
        data = resp.json()
    except Exception:  # noqa: BLE001
        raise ETimeOfficeError(
            f"eTimeOffice returned non-JSON (HTTP {resp.status_code})",
            status_code=resp.status_code,
            payload=resp.text[:500],
        )

    if resp.status_code >= 400:
        raise ETimeOfficeError(
            f"eTimeOffice HTTP {resp.status_code}: {data}",
            status_code=resp.status_code,
            payload=data,
        )

    # API uses Error:false on success; some tenants use Success/Msg
    if isinstance(data, dict) and data.get("Error") is True:
        raise ETimeOfficeError(
            str(data.get("Msg") or data.get("Message") or "eTimeOffice Error=true"),
            status_code=resp.status_code,
            payload=data,
        )

    return data if isinstance(data, dict) else {"PunchData": data}
