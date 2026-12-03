#!/usr/bin/env python3
"""Patch VPS /opt/mt-crm for eTimeOffice integration (idempotent)."""
from __future__ import annotations

from pathlib import Path

ROOT = Path("/opt/mt-crm")


def patch_config() -> None:
    cfg = ROOT / "backend/app/core/config.py"
    text = cfg.read_text(encoding="utf-8")
    if "ETIMEOFFICE_ENABLED" in text:
        print("config.py already patched")
        return
    needle = "LOGIN_RATE_WINDOW_SEC: int = 60"
    if needle not in text:
        raise SystemExit("config.py: LOGIN_RATE_WINDOW_SEC not found")
    insert = (
        "LOGIN_RATE_WINDOW_SEC: int = 60\n\n"
        "    # eTimeOffice / Team Office biometric attendance (DownloadPunchData)\n"
        "    ETIMEOFFICE_ENABLED: bool = True\n"
        '    ETIMEOFFICE_BASE_URL: str = "https://api.etimeoffice.com/api"\n'
        '    ETIMEOFFICE_CORP_ID: str = ""\n'
        '    ETIMEOFFICE_USERNAME: str = ""\n'
        '    ETIMEOFFICE_PASSWORD: str = ""\n'
        "    ETIMEOFFICE_AUTO_SYNC: bool = True\n"
        "    ETIMEOFFICE_SYNC_INTERVAL_MIN: int = 30\n"
        "    ETIMEOFFICE_LOOKBACK_DAYS: int = 7\n"
        '    ETIMEOFFICE_LATE_AFTER: str = "10:00"\n'
        "    ETIMEOFFICE_STANDARD_HOURS: float = 9.0"
    )
    cfg.write_text(text.replace(needle, insert, 1), encoding="utf-8")
    print("config.py patched")


def patch_router() -> None:
    rt = ROOT / "backend/app/api/router.py"
    text = rt.read_text(encoding="utf-8")
    if "etimeoffice" in text:
        print("router.py already patched")
        return
    if "whatsapp_inbox," not in text:
        raise SystemExit("router.py: unexpected imports")
    text = text.replace("whatsapp_inbox,\n", "whatsapp_inbox,\n    etimeoffice,\n", 1)
    marker = 'whatsapp_inbox.router, prefix="/integrations/whatsapp-web", tags=["whatsapp-inbox"]\n)'
    if marker not in text:
        # alternate quote style
        marker = "whatsapp_inbox.router, prefix='/integrations/whatsapp-web', tags=['whatsapp-inbox']\n)"
    if marker not in text:
        raise SystemExit("router.py: include_router marker not found")
    add = (
        marker
        + "\napi_router.include_router(\n"
        + '    etimeoffice.router, prefix="/integrations/etimeoffice", tags=["etimeoffice"]\n)'
    )
    text = text.replace(marker, add, 1)
    rt.write_text(text, encoding="utf-8")
    print("router.py patched")


def patch_main() -> None:
    main = ROOT / "backend/app/main.py"
    text = main.read_text(encoding="utf-8")
    if "_etimeoffice_auto_sync_loop" in text:
        print("main.py already patched")
        return
    if "@asynccontextmanager\nasync def lifespan(app: FastAPI):" not in text:
        raise SystemExit("main.py: lifespan not found")

    loop_fn = '''
async def _etimeoffice_auto_sync_loop():
    """Periodic pull of biometric punches into labour_attendance."""
    import asyncio

    from app.core.config import settings as _settings
    from app.services.etimeoffice_client import credentials_configured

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
        interval = max(5, int(getattr(_settings, "ETIMEOFFICE_SYNC_INTERVAL_MIN", 30) or 30)) * 60
        await asyncio.sleep(interval)


'''
    text = text.replace(
        "@asynccontextmanager\nasync def lifespan(app: FastAPI):",
        loop_fn + "@asynccontextmanager\nasync def lifespan(app: FastAPI):",
        1,
    )
    # inject task start after mcp start block — find "yield" in lifespan and prepend task
    old = '    except Exception as exc:  # noqa: BLE001\n        print(f"[mt-crm] MCP session lifespan skipped: {exc}")\n        mcp_cm = None\n    yield\n'
    new = (
        '    except Exception as exc:  # noqa: BLE001\n'
        '        print(f"[mt-crm] MCP session lifespan skipped: {exc}")\n'
        "        mcp_cm = None\n"
        "    eto_task = None\n"
        "    try:\n"
        "        import asyncio\n"
        "        eto_task = asyncio.create_task(_etimeoffice_auto_sync_loop())\n"
        '        print("[mt-crm] eTimeOffice auto-sync loop started")\n'
        "    except Exception as exc:  # noqa: BLE001\n"
        '        print(f"[mt-crm] eTimeOffice auto-sync not started: {exc}")\n'
        "        eto_task = None\n"
        "    yield\n"
        "    if eto_task is not None:\n"
        "        eto_task.cancel()\n"
        "        try:\n"
        "            await eto_task\n"
        "        except Exception:  # noqa: BLE001\n"
        "            pass\n"
    )
    if old not in text:
        raise SystemExit("main.py: lifespan yield block not found for patch")
    text = text.replace(old, new, 1)
    # ensure mcp_cm = None init exists
    if "mcp_cm = None\n" not in text.split("async def lifespan")[1][:200]:
        text = text.replace(
            'async def lifespan(app: FastAPI):\n    """Start FastMCP session manager (ASGI wrap happens at module load)."""\n',
            'async def lifespan(app: FastAPI):\n    """Start FastMCP session manager (ASGI wrap happens at module load)."""\n    mcp_cm = None\n',
            1,
        )
    main.write_text(text, encoding="utf-8")
    print("main.py patched")


def patch_compose_env() -> None:
    compose = ROOT / "docker-compose.yml"
    text = compose.read_text(encoding="utf-8")
    if "ETIMEOFFICE_CORP_ID" in text:
        print("docker-compose.yml already has ETIMEOFFICE")
    else:
        needle = '      CRM_API_BASE: "http://127.0.0.1:8000"'
        if needle not in text:
            raise SystemExit("docker-compose.yml CRM_API_BASE not found")
        add = (
            needle
            + "\n"
            + '      ETIMEOFFICE_ENABLED: "${ETIMEOFFICE_ENABLED:-true}"\n'
            + '      ETIMEOFFICE_BASE_URL: "${ETIMEOFFICE_BASE_URL:-https://api.etimeoffice.com/api}"\n'
            + '      ETIMEOFFICE_CORP_ID: "${ETIMEOFFICE_CORP_ID:-malwatrolley}"\n'
            + '      ETIMEOFFICE_USERNAME: "${ETIMEOFFICE_USERNAME:-malwatrolley}"\n'
            + '      ETIMEOFFICE_PASSWORD: "${ETIMEOFFICE_PASSWORD:-Malwa@822}"\n'
            + '      ETIMEOFFICE_AUTO_SYNC: "${ETIMEOFFICE_AUTO_SYNC:-true}"\n'
            + '      ETIMEOFFICE_SYNC_INTERVAL_MIN: "${ETIMEOFFICE_SYNC_INTERVAL_MIN:-30}"\n'
            + '      ETIMEOFFICE_LOOKBACK_DAYS: "${ETIMEOFFICE_LOOKBACK_DAYS:-7}"\n'
            + '      ETIMEOFFICE_LATE_AFTER: "${ETIMEOFFICE_LATE_AFTER:-10:00}"\n'
            + '      ETIMEOFFICE_STANDARD_HOURS: "${ETIMEOFFICE_STANDARD_HOURS:-9}"'
        )
        compose.write_text(text.replace(needle, add, 1), encoding="utf-8")
        print("docker-compose.yml patched")

    env = ROOT / ".env"
    if env.exists():
        et = env.read_text(encoding="utf-8")
        if "ETIMEOFFICE_CORP_ID" not in et:
            et += (
                "\nETIMEOFFICE_ENABLED=true\n"
                "ETIMEOFFICE_CORP_ID=malwatrolley\n"
                "ETIMEOFFICE_USERNAME=malwatrolley\n"
                "ETIMEOFFICE_PASSWORD=Malwa@822\n"
                "ETIMEOFFICE_AUTO_SYNC=true\n"
                "ETIMEOFFICE_SYNC_INTERVAL_MIN=30\n"
            )
            env.write_text(et, encoding="utf-8")
            print(".env patched")
        else:
            print(".env already has ETIMEOFFICE")
    else:
        print(".env missing — compose defaults will apply")


def main() -> None:
    patch_config()
    patch_router()
    patch_main()
    patch_compose_env()
    for p in (
        "backend/app/services/etimeoffice_client.py",
        "backend/app/services/etimeoffice_sync.py",
        "backend/app/api/routes/etimeoffice.py",
    ):
        if not (ROOT / p).is_file():
            raise SystemExit(f"missing {p}")
        print("ok", p)


if __name__ == "__main__":
    main()
