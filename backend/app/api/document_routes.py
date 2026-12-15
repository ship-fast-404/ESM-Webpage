"""Source-document metadata (the PDFs are static frontend assets)."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ..config.settings import Settings, get_settings
from ..services.document_service import list_documents
from .deps import general_limit

router = APIRouter(prefix="/api/documents", tags=["documents"], dependencies=[Depends(general_limit)])


@router.get("")
def documents(settings: Settings = Depends(get_settings)) -> dict:
    return {"documents": list_documents(settings.documents_dir)}
