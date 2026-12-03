"""
Bind SQLAlchemy resource models to live MySQL tables from malwa_crm_full_schema.

After apply_full_schema.py, every crm_* table is reflected so API CRUD
columns match the SQL file 1:1 (no data_json-only flexible stubs).
"""
from __future__ import annotations

from sqlalchemy import MetaData, Table
from sqlalchemy.orm import registry as SaRegistry

from app.db.session import engine
from app.db.architecture_registry import all_store_names, mysql_table_name

# store name → physical table overrides (Dexie name ≠ MySQL name)
TABLE_OVERRIDES: dict[str, str] = {
    "syncQueue": "crm_sync_queue",
    # Populated tables. The unsuffixed twins are empty and must not be read.
    "gstledger": "crm_gst_ledger",
    "gst_ledger": "crm_gst_ledger",
    "sellchallan": "crm_sell_challans",
    "sell_challans": "crm_sell_challans",
}

# Extra Dexie stores present in full schema but not always in MODULE_STORES
EXTRA_STORES: tuple[str, ...] = (
    "job_operations_queue",
    "user_page_visibility",
    "documents",
)

# Disk vault metadata — not a Dexie JSON store; dedicated /files API owns it.
SKIP_BIND_TABLES = frozenset({"crm_file_vault"})

_mapper_registry = SaRegistry()
_metadata = MetaData()
_bound = False
SCHEMA_MODELS: dict[str, type] = {}


def resolve_table_name(store: str) -> str:
    if store in TABLE_OVERRIDES:
        return TABLE_OVERRIDES[store]
    return mysql_table_name(store)


def bind_schema_models(*, force: bool = False) -> dict[str, type]:
    """Reflect crm_* tables and build mapped classes keyed by store name."""
    global _bound, SCHEMA_MODELS
    if _bound and not force and SCHEMA_MODELS:
        return SCHEMA_MODELS

    _metadata.clear()
    _metadata.reflect(bind=engine, only=lambda t, _meta: t.startswith("crm_"))

    models: dict[str, type] = {}
    mapped_tables: dict[str, type] = {}
    stores = list(all_store_names())
    for extra in EXTRA_STORES:
        if extra not in stores:
            stores.append(extra)

    # Also map every reflected table back if store naming matches
    table_to_store: dict[str, str] = {}
    for store in stores:
        table_to_store[resolve_table_name(store)] = store

    for tname, table in list(_metadata.tables.items()):
        if tname in SKIP_BIND_TABLES:
            continue
        store = table_to_store.get(tname)
        if not store:
            # crm_foo_bar → store guess foo_bar
            if tname.startswith("crm_"):
                store = tname[4:]
            else:
                continue
        if store in models:
            continue
        if tname in mapped_tables:
            models[store] = mapped_tables[tname]
            continue
        if "id" not in table.c and "key" not in table.c:
            continue

        cls_name = "Schema" + "".join(p.title() for p in store.replace("-", "_").split("_"))
        # sequences uses `key` as PK in Dexie; MySQL table uses id or key
        pk_cols = [c for c in table.primary_key.columns]
        if not pk_cols:
            continue

        attrs = {
            "__table__": table,
            "__mapper_args__": {"primary_key": pk_cols},
            "__module__": __name__,
        }
        cls = type(cls_name, (object,), attrs)
        _mapper_registry.map_imperatively(cls, table)
        mapped_tables[tname] = cls
        models[store] = cls

    SCHEMA_MODELS = models
    _bound = True
    print(f"[schema-bind] mapped {len(models)} stores from live MySQL")
    return SCHEMA_MODELS


def ensure_bound() -> dict[str, type]:
    try:
        return bind_schema_models()
    except Exception as e:  # noqa: BLE001
        print(f"[schema-bind] failed: {e}")
        return SCHEMA_MODELS
