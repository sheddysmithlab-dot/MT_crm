import app.main  # noqa: F401
from mcp_server import crm_client

print("resources", crm_client.list_crm_resources()["writes_enabled"], "count", crm_client.list_crm_resources()["count"])
created = crm_client.create_customer(
    payload={
        "name": "MCP Write Probe",
        "phone": "9000000001",
        "type": "customer",
        "status": "active",
        "company": "probe-only",
    }
)
cid = created["id"]
print("created customer", cid)
entry = crm_client.create_customer_ledger_entry(
    payload={
        "customer_id": cid,
        "entry_date": "2026-11-04",
        "type": "sale",
        "description": "MCP probe entry — safe to delete",
        "debit": 1,
        "credit": 0,
        "vehicle_no": "TEST MCP",
    }
)
print("created ledger", entry["id"])
# cleanup
crm_client.delete_resource(resource="customer_ledger_entries", record_id=entry["id"])
crm_client.delete_resource(resource="customers", record_id=cid)
print("cleaned up")
