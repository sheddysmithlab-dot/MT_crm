import app.main  # noqa: F401 — binds MCP ASGI + crm_client
from mcp_server import crm_client

print("asgi_bound", crm_client._asgi_app is not None)
try:
    data = crm_client.list_inbox(limit=2)
    print("ok", type(data), str(data)[:400])
except Exception as e:
    print("ERR", type(e).__name__, e)
