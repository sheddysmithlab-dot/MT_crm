from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "Malwa CRM API"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_PREFIX: str = "/api"

    DATABASE_URL: str = "mysql+pymysql://crm_user:password@127.0.0.1:3306/malwa_crm?charset=utf8mb4"

    # Remote Hostinger MySQL — keep pool modest; pre_ping handles idle drops
    DB_POOL_SIZE: int = 8
    DB_MAX_OVERFLOW: int = 16
    DB_POOL_TIMEOUT: int = 30
    DB_POOL_RECYCLE: int = 1800

    JWT_SECRET: str = "dev-secret-change-me"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24 * 7

    # Auth user row cache (seconds) — avoids MySQL round-trip every request
    AUTH_USER_CACHE_TTL: int = 45

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    SEED_ADMIN_EMAIL: str = "admin@malwatrolley.com"
    SEED_ADMIN_PASSWORD: str = "Malwa#822"
    SEED_ADMIN_NAME: str = "Malwa Admin"

    # Redis — optional; cache helpers no-op when unreachable
    REDIS_URL: str = "redis://127.0.0.1:6379/0"
    REDIS_ENABLED: bool = True
    CACHE_DEFAULT_TTL: int = 300

    # Perf / monitoring
    PERF_SLOW_MS: float = 800.0
    PERF_LOG_ALL: bool = False

    # Login rate limit (in-memory per process)
    LOGIN_RATE_LIMIT: int = 20
    LOGIN_RATE_WINDOW_SEC: int = 60

    # eTimeOffice / Team Office biometric attendance (DownloadPunchData)
    ETIMEOFFICE_ENABLED: bool = True
    ETIMEOFFICE_BASE_URL: str = "https://api.etimeoffice.com/api"
    ETIMEOFFICE_CORP_ID: str = ""
    ETIMEOFFICE_USERNAME: str = ""
    ETIMEOFFICE_PASSWORD: str = ""
    ETIMEOFFICE_AUTO_SYNC: bool = False  # button-only; machine never runs in background
    ETIMEOFFICE_SYNC_INTERVAL_MIN: int = 30
    ETIMEOFFICE_LOOKBACK_DAYS: int = 7
    ETIMEOFFICE_LATE_AFTER: str = "10:00"  # HH:MM — punch after this → late
    ETIMEOFFICE_STANDARD_HOURS: float = 9.0

    # Employee hisaab cut-off: attendance / labour vouchers / labour ledger entries dated
    # BEFORE this day were copied verbatim from the offline CRM. Machine sync and
    # account merge never write there. Manual create / edit / delete through the CRM
    # is allowed unless LABOUR_LEDGER_LOCK_MANUAL is true. Empty string disables.
    LABOUR_LEDGER_LOCK_BEFORE: str = "2026-10-01"
    LABOUR_LEDGER_LOCK_MANUAL: bool = False

    # Non-overtime employees: machine days are counted as a full 9h day, but the
    # short hours (9 - actual IN→OUT) accrue per month. This many hours per month
    # are paid leave; anything above is deducted (x hourly rate) on the month's
    # last machine attendance row.
    LABOUR_SHORT_HOURS_ALLOWANCE: float = 24.0

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
