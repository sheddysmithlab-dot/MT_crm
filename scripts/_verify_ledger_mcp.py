import app.main  # noqa: F401
from mcp_server import crm_client

data = crm_client.get_customer_ledger(q="7869950141", limit=100)
print("customer", data["customer"])
print(
    "counts",
    data["entry_count"],
    "debit",
    data["total_debit"],
    "credit",
    data["total_credit"],
    "balance",
    data["current_balance"],
    data["balance_side"],
)
for e in data["entries"][:5]:
    print(e.get("entry_date"), e.get("vehicle_no"), e.get("type"), e.get("debit"), e.get("credit"), (e.get("description") or "")[:60])
