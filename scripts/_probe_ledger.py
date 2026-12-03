import app.main  # noqa: F401
from mcp_server.crm_client import _request, search_customers

print("customers", search_customers(q="7869950141", limit=5))
cid = "e72fa4d5-afde-4d7e-b189-1fd881fc4966"
for path, params in [
    ("/api/resources/customer_ledger_entries", {"customer_id": cid, "limit": 50, "fields": "summary"}),
    ("/api/resources/customer_ledger_entries", {"q": "7869950141", "limit": 50, "fields": "summary"}),
    ("/api/resources/customer_ledger_entries", {"q": "DIPL", "limit": 20, "fields": "summary"}),
    ("/api/resources/customers", {"q": "7869950141", "limit": 5, "fields": "summary"}),
]:
    try:
        r = _request("GET", path, params=params)
        if isinstance(r, list):
            print(path, params, "list", len(r), str(r[:1])[:300])
        elif isinstance(r, dict):
            items = r.get("items") or r.get("data") or []
            print(path, params, "dict keys", list(r.keys()), "n", len(items) if isinstance(items, list) else type(items), str(items)[:300] if items else "")
        else:
            print(path, params, type(r), str(r)[:200])
    except Exception as e:
        print(path, params, "ERR", e)
