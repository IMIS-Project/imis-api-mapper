from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.api.deps import get_current_active_user
from backend.services.central_auth import CentralUser
from backend.schemas.partner_log import (
    PartnerLogItem,
    PartnerLogListResponse,
    PartnerLogStatsResponse,
)
from backend.services import partner_log_service

User = CentralUser

__all__ = ["router"]

router = APIRouter(prefix="/partner-logs", tags=["Partner Logs"])


@router.get("", response_model=PartnerLogListResponse)
async def list_partner_logs(
    search: str | None = Query(default=None, description="Search across IDs, paths, IPs, user agent"),
    api_type: str | None = Query(default=None, description="Filter by api_type"),
    method: str | None = Query(default=None, description="HTTP method e.g. POST, GET"),
    status_filter: str | None = Query(default=None, alias="status", description="Status e.g. SUCCESS, FAILED"),
    user_id: int | None = Query(default=None, description="User ID"),
    date_from: str | None = Query(default=None, description="ISO timestamp start"),
    date_to: str | None = Query(default=None, description="ISO timestamp end"),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=25, ge=1, le=200),
    _current_user: User = Depends(get_current_active_user),
) -> PartnerLogListResponse:
    """Retrieve paginated and filtered partner API logs from MongoDB."""
    total, items = partner_log_service.list_partner_logs(
        search=search,
        api_type=api_type,
        method=method,
        status=status_filter,
        user_id=user_id,
        date_from=date_from,
        date_to=date_to,
        page=page,
        per_page=per_page,
    )

    pages = (total + per_page - 1) // per_page if total else 0

    return PartnerLogListResponse(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        pages=pages,
    )


@router.get("/stats", response_model=PartnerLogStatsResponse)
async def get_partner_log_stats(
    _current_user: User = Depends(get_current_active_user),
) -> PartnerLogStatsResponse:
    """Retrieve summary statistics for partner API logs."""
    stats = partner_log_service.get_partner_log_stats()
    return PartnerLogStatsResponse(**stats)


@router.get("/{log_id}", response_model=PartnerLogItem)
async def get_partner_log_detail(
    log_id: str,
    _current_user: User = Depends(get_current_active_user),
) -> PartnerLogItem:
    """Retrieve detailed partner API log entry by Mongo ObjectId, request_id, or correlation_id."""
    item = partner_log_service.get_partner_log_detail(log_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Partner log not found for ID: {log_id}",
        )
    return PartnerLogItem(**item)
