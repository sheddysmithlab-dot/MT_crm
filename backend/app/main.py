"""Malwa CRM — FastAPI application entrypoint."""
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import settings
from app.core.perf_middleware import PerformanceMiddleware, SecurityHeadersMiddleware
from app.api.router import api_router
from app.db.session import engine, Base
from app.db import models  # noqa: F401
from app.db import models_extra  # noqa: F401
from app.db import models_jobflow  # noqa: F401
from app.db import models_estimate_pdf  # noqa: F401 — WhatsApp estimate PDF links
from app.db import models_file_vault  # noqa: F401 — 28-day file vault
from app.db import registry  # noqa: F401 — all architecture stores

# Mount path "/" under /mcp → public URL …/mcp (Gemini Connectors / crmws Caddy)
os.environ.setdefault("MCP_STREAM_PATH", "/")
# Same-container tools call local API (Docker publishes host :8015 → container :8000)
os.environ.setdefault("CRM_API_BASE", "http://127.0.0.1:8000")


class SkipMcpGZipMiddleware(GZipMiddleware):
    """Do not gzip Streamable HTTP MCP (/mcp) — breaks Gemini remote transport."""

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and str(scope.get("path") or "").startswith("/mcp"):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


async def _etimeoffice_auto_sync_loop():
    """Periodic pull of biometric punches into labour_attendance."""
    import asyncio

    from app.core.config import settings as _settings
    from app.services.etimeoffice_client import credentials_configured

    # Wait for app/DB to settle
    await asyncio.sleep(20)
    while True:
        try:
            if _settings.ETIMEOFFICE_ENABLED and _settings.ETIMEOFFICE_AUTO_SYNC and credentials_configured():
                from app.db.session import SessionLocal
                from app.services.etimeoffice_sync import sync_punches

                db = SessionLocal()
                try:
                    result = sync_punches(db, actor_user_id=None)
                    print(
                        "[mt-crm] eTimeOffice auto-sync "
                        f"created={result.get('created')} updated={result.get('updated')} "
                        f"unmapped={result.get('skipped_unmapped')}"
                    )
                finally:
                    db.close()
        except Exception as exc:  # noqa: BLE001
            print(f"[mt-crm] eTimeOffice auto-sync error: {exc}")
        interval = max(5, int(getattr(settings, "ETIMEOFFICE_SYNC_INTERVAL_MIN", 30) or 30)) * 60
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start FastMCP session manager (ASGI wrap happens at module load)."""
    import asyncio

    mcp_cm = None
    eto_task = None
    try:
        from mcp_server.server import mcp

        mcp_cm = mcp.session_manager.run()
        await mcp_cm.__aenter__()
        print("[mt-crm] MCP session manager running")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] MCP session lifespan skipped: {exc}")
        mcp_cm = None
    # Attendance machine is button-only (Employee → Sync Machine). Background loop
    # runs only when ETIMEOFFICE_AUTO_SYNC=true is set explicitly.
    if bool(getattr(settings, "ETIMEOFFICE_AUTO_SYNC", False)):
        try:
            eto_task = asyncio.create_task(_etimeoffice_auto_sync_loop())
            print("[mt-crm] eTimeOffice auto-sync loop started")
        except Exception as exc:  # noqa: BLE001
            print(f"[mt-crm] eTimeOffice auto-sync not started: {exc}")
            eto_task = None
    else:
        print("[mt-crm] eTimeOffice auto-sync disabled (button-only)")
    yield
    if eto_task is not None:
        eto_task.cancel()
        try:
            await eto_task
        except Exception:  # noqa: BLE001
            pass
    if mcp_cm is not None:
        try:
            await mcp_cm.__aexit__(None, None, None)
        except Exception as exc:  # noqa: BLE001
            print(f"[mt-crm] MCP session shutdown: {exc}")


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

# Last added = outermost. Order: Security → Perf → GZip → CORS → app
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    # Electron (file:// / app://) + local vite must reach the API
    allow_origin_regex=r".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SkipMcpGZipMiddleware, minimum_size=500)
app.add_middleware(PerformanceMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

app.include_router(api_router, prefix=settings.API_PREFIX)


@app.on_event("startup")
def on_startup():
    """Ensure full schema + bind models — never block API if DB is down."""
    try:
        from scripts.apply_full_schema import main as apply_schema

        apply_schema()
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] startup apply_full_schema skipped: {exc}")
    try:
        from sqlalchemy import text

        with engine.begin() as conn:
            exists = conn.execute(
                text(
                    "SELECT COUNT(*) FROM information_schema.COLUMNS "
                    "WHERE TABLE_SCHEMA = DATABASE() "
                    "AND TABLE_NAME = 'crm_sell_challans' "
                    "AND COLUMN_NAME = 'estimate_date'"
                )
            ).scalar()
            if not exists:
                conn.execute(text("ALTER TABLE crm_sell_challans ADD COLUMN estimate_date DATE NULL"))
                print("[mt-crm] added crm_sell_challans.estimate_date")
            # Parking hide/deliver and bill balances were dropped on save when the
            # live table had no column for them, so a later refresh brought the old row back.
            extra_columns = [
                ("parking_status", "VARCHAR(32) NULL"),
                ("parking_hidden", "TINYINT(1) NULL DEFAULT 0"),
                ("parking_hidden_at", "DATETIME NULL"),
                ("delivery_date", "DATE NULL"),
                ("payment_received", "DECIMAL(15,2) NULL DEFAULT 0"),
                ("due_amount", "DECIMAL(15,2) NULL DEFAULT 0"),
                ("balance_due", "DECIMAL(15,2) NULL DEFAULT 0"),
            ]
            for column_name, column_ddl in extra_columns:
                present = conn.execute(
                    text(
                        "SELECT COUNT(*) FROM information_schema.COLUMNS "
                        "WHERE TABLE_SCHEMA = DATABASE() "
                        "AND TABLE_NAME = 'crm_sell_challans' "
                        "AND COLUMN_NAME = :column_name"
                    ),
                    {"column_name": column_name},
                ).scalar()
                if present:
                    continue
                conn.execute(text(f"ALTER TABLE crm_sell_challans ADD COLUMN {column_name} {column_ddl}"))
                print(f"[mt-crm] added crm_sell_challans.{column_name}")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] estimate_date column ensure skipped: {exc}")
    try:
        from app.db.registry import adopt_full_schema_models

        n = adopt_full_schema_models()
        print(f"[mt-crm] startup schema-bound models: {n}")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] startup schema bind skipped: {exc}")
        try:
            Base.metadata.create_all(bind=engine)
            print("[mt-crm] tables ensured via create_all fallback")
        except Exception as e2:  # noqa: BLE001
            print(f"[mt-crm] create_all error: {e2}")
    try:
        # Ensure estimate PDF share table exists even if full schema SQL skipped it
        Base.metadata.create_all(bind=engine, tables=[models_estimate_pdf.EstimatePdf.__table__])
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] estimate_pdfs table ensure skipped: {exc}")
    try:
        from app.services.file_vault import ensure_schema, start_prune_loop, vault_dir, ensure_branding

        vault_dir()
        ensure_schema()
        ensure_branding()
        start_prune_loop()
        print("[mt-crm] file vault ready (28-day auto-delete; logo/header/profile stay on VPS)")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] file vault ensure skipped: {exc}")
    try:
        from app.api.routes.whatsapp_capture import start_inbox_purge_loop, INBOX_RETENTION_DAYS

        start_inbox_purge_loop()
        print(f"[mt-crm] WhatsApp Data auto-clear after {INBOX_RETENTION_DAYS} days")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] wa inbox purge loop skipped: {exc}")
    try:
        from app.core.cache import ping_redis

        print(f"[mt-crm] redis: {ping_redis()}")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] redis check skipped: {exc}")
    try:
        import asyncio

        from app.core.ws_manager import bind_main_loop

        bind_main_loop(asyncio.get_event_loop())
        print("[mt-crm] websocket hub ready at /api/ws")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] websocket hub bind skipped: {exc}")
    try:
        from app.api.routes.sequences import _ensure_table

        _ensure_table()
        print("[mt-crm] crm_sequences ready")
    except Exception as exc:  # noqa: BLE001
        print(f"[mt-crm] crm_sequences ensure skipped: {exc}")


@app.get("/")
def root():
    return {
        "name": settings.APP_NAME,
        "status": "ok",
        "docs": "/api/docs",
        "mcp": "/mcp",
        "mode": "option-b-online-with-browser-offline-sync",
    }


@app.get("/mcp-health")
def mcp_health():
    """Simple probe for Caddy / ops (does not require MCP session)."""
    return {
        "ok": True,
        "service": "malwa-crm-mcp",
        "mount": "/mcp",
        "public_hint": "https://crmws.malwatrolley.com/mcp",
        "mounted": bool(getattr(app.state, "mcp_mounted", False)),
    }


# Outer ASGI: /mcp without Starlette Mount 307 (Gemini URL validation)
try:
    from mcp_server.asgi_mount import mount_mcp

    app = mount_mcp(app)
except Exception as _mcp_exc:  # noqa: BLE001
    print(f"[mt-crm] MCP ASGI wrap skipped: {_mcp_exc}")
