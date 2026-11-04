from __future__ import annotations

from typing import Any
from pydantic import BaseModel, ConfigDict, Field


class PartnerLogItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(description="Document ID or request_id")
    request_id: str | None = None
    correlation_id: str | None = None
    timestamp: str | None = None
    api_type: str | None = None
    method: str | None = None
    path: str | None = None
    client_ip: str | None = None
    user_agent: str | None = None
    user_id: int | str | None = None
    status: str | None = None
    status_code: int | None = None
    response_time_ms: float | int | None = None
    request_payload: Any = None
    response_payload: Any = None
    error: Any = None


class PartnerLogListResponse(BaseModel):
    items: list[PartnerLogItem]
    total: int
    page: int
    per_page: int
    pages: int


class PartnerLogStatsResponse(BaseModel):
    total_logs: int
    success_count: int
    failed_count: int
    avg_response_time_ms: float
