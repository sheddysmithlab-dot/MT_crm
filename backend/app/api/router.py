from fastapi import APIRouter

from app.api.routes import (
    health,
    auth,
    customers,
    sync,
    resources,
    public_leads,
    dashboard,
    whatsapp_capture,
    whatsapp_inbox,
    estimate_pdfs,
    files,
    ws,
    sequences,
    etimeoffice,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(customers.router, prefix="/customers", tags=["customers"])
api_router.include_router(sync.router, prefix="/sync", tags=["sync"])
api_router.include_router(resources.router, prefix="/resources", tags=["resources"])
api_router.include_router(sequences.router, prefix="/sequences", tags=["sequences"])
api_router.include_router(ws.router, tags=["ws"])
api_router.include_router(public_leads.router, prefix="/public", tags=["public"])
api_router.include_router(estimate_pdfs.public_router, prefix="/public", tags=["public"])
api_router.include_router(files.public_router, prefix="/public", tags=["public"])
api_router.include_router(estimate_pdfs.router, prefix="/estimate-pdfs", tags=["estimate-pdfs"])
api_router.include_router(files.router, prefix="/files", tags=["files"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
api_router.include_router(
    whatsapp_capture.router, prefix="/integrations/whatsapp-web", tags=["whatsapp-capture"]
)
api_router.include_router(
    whatsapp_inbox.router, prefix="/integrations/whatsapp-web", tags=["whatsapp-inbox"]
)
api_router.include_router(
    etimeoffice.router, prefix="/integrations/etimeoffice", tags=["etimeoffice"]
)
