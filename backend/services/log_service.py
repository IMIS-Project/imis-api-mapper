from __future__ import annotations

import logging
from datetime import datetime, time

from sqlalchemy import String, case, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.schema_probe import probe as schema_probe
from backend.models import ApiCallLog, ApiEndpoint, CallStatusEnum
from backend.schemas.log import CallLogSummary, CallLogResponse
from backend.services import audit_enrichment
from backend.services.log_writer import redact

logger = logging.getLogger(__name__)

__all__ = ["get_log", "list_logs"]

_MAX_PER_PAGE = 200

_MAX_LIMIT = 5000

_VALID_STATUS = {member.value for member in CallStatusEnum}

LOG_ONLY_PLACEHOLDER = "Log only endpoint"


def _resolve_external_url(endpoint: ApiEndpoint | None) -> str:
    if not endpoint or not endpoint.target_api_url:
        return "https://devmis.sspa.gos.pk/api/v1/imis/complaint/create"
    if endpoint.target_api_url.startswith("Workflow:"):
        return "https://devmis.sspa.gos.pk/api/v1/imis/complaint/create"
    return endpoint.target_api_url


def _external_response_or_placeholder(value: object) -> object:
    """Return the log-only placeholder when no upstream response was captured.

    Ingested (log-only) calls store an empty ``target_response`` and legacy
    rows may store ``NULL``; the frontend renders whatever value the API
    returns, so the placeholder string is displayed verbatim in the
    External Response section without any client-side change.
    """
    if value is None:
        return LOG_ONLY_PLACEHOLDER

    if isinstance(value, str):
        return LOG_ONLY_PLACEHOLDER if not value.strip() else value

    if isinstance(value, (dict, list)) and not value:
        return LOG_ONLY_PLACEHOLDER

    return value


def _as_int(value: object) -> int | None:
    if isinstance(value, int):
        return value

    if value in (None, ""):
        return None

    try:
        return int(str(value))
    except (AttributeError, TypeError, ValueError):
        return None


def _as_datetime(value: object, *, end_of_day: bool = False) -> datetime | None:
    if isinstance(value, datetime):
        return value

    if value in (None, ""):
        return None

    text = str(value).strip()
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None

    if end_of_day and "T" not in text and " " not in text:
        return datetime.combine(dt.date(), time(23, 59, 59, 999999))
    return dt


_DEFAULT_PATH = "/api/workflows/webhook"
_DEFAULT_EXTERNAL_URL = "https://devmis.sspa.gos.pk/api/v1/imis/complaint/create"
_DEFAULT_METHOD = "POST"


def _external_url_expr():
    return case(
        (
            or_(
                ApiEndpoint.target_api_url.is_(None),
                ApiEndpoint.target_api_url == "",
                ApiEndpoint.target_api_url.like("Workflow:%"),
            ),
            _DEFAULT_EXTERNAL_URL,
        ),
        else_=ApiEndpoint.target_api_url,
    )


def _sort_column(sort_by: str | None):
    key = str(sort_by or "").strip().lower()
    missing = schema_probe.missing
    mapping = {
        "id": ApiCallLog.id,
        "request_id": ApiCallLog.id,
        "path": func.substr(func.coalesce(ApiEndpoint.source_api_url, _DEFAULT_PATH), 1, 255),
        "method": func.coalesce(ApiEndpoint.method, _DEFAULT_METHOD),
        "external_url": func.substr(_external_url_expr(), 1, 255),
        "external_request_url": func.substr(_external_url_expr(), 1, 255),
        "status": ApiCallLog.status,
        "status_code": (
            ApiCallLog.upstream_status_code
            if "upstream_status_code" not in missing
            else ApiCallLog.id
        ),
        "external_status_code": (
            ApiCallLog.upstream_status_code
            if "upstream_status_code" not in missing
            else ApiCallLog.id
        ),
        "response_time": (
            ApiCallLog.response_time_ms
            if "response_time_ms" not in missing
            else ApiCallLog.id
        ),
        "total_time_ms": (
            ApiCallLog.response_time_ms
            if "response_time_ms" not in missing
            else ApiCallLog.id
        ),
        "response_time_ms": (
            ApiCallLog.response_time_ms
            if "response_time_ms" not in missing
            else ApiCallLog.id
        ),
        "timestamp": ApiCallLog.created_at,
        "created_at": ApiCallLog.created_at,
    }
    return mapping.get(key, ApiCallLog.id)


async def list_logs(
    db: AsyncSession,
    *,
    endpoint_id: int | str | None = None,
    status: str | None = None,
    date_from=None,
    date_to=None,
    method: str | None = None,
    search: str | None = None,
    path: str | None = None,
    sort_by: str | None = None,
    sort_dir: str = "desc",
    page: int = 1,
    per_page: int = 20,
    limit: int | None = None,
) -> tuple[int, list[CallLogSummary], int, int]:
    """Return ``(total, items, page, per_page)``; page is 1-based."""
    await schema_probe.ensure(db)

    conditions = []

    endpoint_int = _as_int(endpoint_id) if endpoint_id is not None else None

    if endpoint_int is not None:
        conditions.append(ApiCallLog.endpoint_id == endpoint_int)

    if status:
        value = str(status).strip().upper()

        if value in _VALID_STATUS:
            conditions.append(ApiCallLog.status == value)

    if method:
        method_val = str(method).strip().upper()
        if method_val and method_val != "ALL":
            conditions.append(
                func.upper(func.coalesce(ApiEndpoint.method, _DEFAULT_METHOD)) == method_val
            )

    if path and str(path).strip():
        path_term = str(path).strip().lower()
        conditions.append(
            func.lower(func.coalesce(ApiEndpoint.source_api_url, _DEFAULT_PATH)).contains(
                path_term
            )
        )

    if search and str(search).strip():
        term = str(search).strip()
        term_lower = term.lower()
        missing = schema_probe.missing

        # Pre-resolve matching endpoints first (api_endpoint is tiny) so we
        # avoid full-table LEFT JOIN + LIKE/LOWER scans over api_call_log.
        ep_clauses = [
            func.lower(ApiEndpoint.source_api_url).contains(term_lower),
            func.lower(ApiEndpoint.target_api_url).contains(term_lower),
            func.lower(func.coalesce(ApiEndpoint.method, "")).contains(term_lower),
            func.lower(func.coalesce(ApiEndpoint.endpoint_code, "")).contains(
                term_lower
            ),
        ]
        if term_lower in _DEFAULT_EXTERNAL_URL.lower():
            ep_clauses.append(ApiEndpoint.target_api_url.like("Workflow:%"))

        ep_stmt = select(ApiEndpoint.id).where(or_(*ep_clauses))
        ep_res = await db.execute(ep_stmt)
        matching_endpoint_ids = list(ep_res.scalars().all())

        search_clauses = []
        if matching_endpoint_ids:
            search_clauses.append(ApiCallLog.endpoint_id.in_(matching_endpoint_ids))

        if (
            term_lower in _DEFAULT_PATH.lower()
            or term_lower in _DEFAULT_EXTERNAL_URL.lower()
            or term_lower in _DEFAULT_METHOD.lower()
        ):
            search_clauses.append(ApiCallLog.endpoint_id.is_(None))

        if any(term_lower in s.lower() for s in _VALID_STATUS):
            search_clauses.append(ApiCallLog.status.contains(term))

        if term.isdigit():
            num = int(term)
            search_clauses.append(ApiCallLog.id == num)
            if 100 <= num <= 599:
                if "upstream_status_code" not in missing:
                    search_clauses.append(ApiCallLog.upstream_status_code == num)
                if "client_status_code" not in missing:
                    search_clauses.append(ApiCallLog.client_status_code == num)

        if not search_clauses:
            return 0, [], max(1, int(page)), max(1, min(int(per_page), _MAX_PER_PAGE))

        conditions.append(or_(*search_clauses))

    start = _as_datetime(date_from)

    if start is not None:
        conditions.append(ApiCallLog.created_at >= start)

    end = _as_datetime(date_to, end_of_day=True)

    if end is not None:
        conditions.append(ApiCallLog.created_at <= end)

    page = max(1, int(page))
    per_page = max(1, min(int(per_page), _MAX_PER_PAGE))

    offset = (page - 1) * per_page
    row_cap = per_page
    if limit is not None:
        limit = max(1, min(int(limit), _MAX_LIMIT))

        row_cap = max(0, min(per_page, limit - offset))

    count_stmt = (
        select(func.count())
        .select_from(ApiCallLog)
        .outerjoin(
            ApiEndpoint,
            ApiCallLog.endpoint_id == ApiEndpoint.id,
        )
        .where(*conditions)
    )

    count_result = await db.execute(count_stmt)
    total = int(count_result.scalar() or 0)

    if limit is not None:
        total = min(total, limit)

    sort_col = _sort_column(sort_by)
    is_asc = str(sort_dir or "").strip().lower() == "asc"
    order_clauses = [sort_col.asc() if is_asc else sort_col.desc()]
    if sort_col is not ApiCallLog.id:
        order_clauses.append(ApiCallLog.id.asc() if is_asc else ApiCallLog.id.desc())

    if sort_col is ApiCallLog.id:
        stmt = (
            select(ApiCallLog, ApiEndpoint)
            .outerjoin(
                ApiEndpoint,
                ApiCallLog.endpoint_id == ApiEndpoint.id,
            )
            .where(*conditions)
            .order_by(*order_clauses)
            .offset(offset)
            .limit(row_cap)
            .options(*schema_probe.load_options())
        )
        result = await db.execute(stmt)
        rows = result.all()
    else:
        # Deferred join: sort and paginate on ApiCallLog.id only so MySQL never
        # loads large JSON/TEXT payload columns into sort_buffer_size.
        id_stmt = (
            select(ApiCallLog.id)
            .outerjoin(
                ApiEndpoint,
                ApiCallLog.endpoint_id == ApiEndpoint.id,
            )
            .where(*conditions)
            .order_by(*order_clauses)
            .offset(offset)
            .limit(row_cap)
        )
        id_result = await db.execute(id_stmt)
        page_ids = list(id_result.scalars().all())

        if not page_ids:
            rows = []
        else:
            rows_stmt = (
                select(ApiCallLog, ApiEndpoint)
                .outerjoin(
                    ApiEndpoint,
                    ApiCallLog.endpoint_id == ApiEndpoint.id,
                )
                .where(ApiCallLog.id.in_(page_ids))
                .options(*schema_probe.load_options())
            )
            rows_result = await db.execute(rows_stmt)
            fetched = rows_result.all()
            id_order = {log_id: idx for idx, log_id in enumerate(page_ids)}
            rows = sorted(fetched, key=lambda pair: id_order.get(pair[0].id, 0))

    for log, _endpoint in rows:
        schema_probe.apply_defaults(log)

    items = [
        CallLogSummary(
            id=log.id,
            endpoint_id=log.endpoint_id,
            request_id=str(log.id),
            method=endpoint.method if endpoint else "POST",
            path=endpoint.source_api_url if endpoint else "/api/workflows/webhook",
            status=log.status,
            overall_status=(
                True
                if log.status == "SUCCESS"
                else False
                if log.status is not None
                else None
            ),
            internal_request_headers=redact(log.source_request_headers),
            internal_request_body=redact(log.source_request_payload),
            internal_api_client_response=redact(log.source_response),
            internal_api_client_status=log.client_status_code,
            external_request_url=_resolve_external_url(endpoint),
            external_request_method=endpoint.method if endpoint else "POST",
            external_request_headers=redact(log.target_request_headers),
            external_request_body=redact(log.target_request_payload),
            external_query_params=redact(log.target_query_params),
            external_response=redact(log.target_response),
            external_response_time_ms=log.response_time_ms,
            external_status_code=log.upstream_status_code,
            total_time_ms=log.response_time_ms,
            created_at=log.created_at,
        )
        for log, endpoint in rows
    ]

    supplements = audit_enrichment.enrich_rows(
        [(log.id, log.created_at) for log, _ in rows],
        CallLogSummary.model_fields,
    )

    if supplements:
        for item in items:
            supplement = supplements.get(item.id)
            if supplement:
                for field, value in audit_enrichment.apply(
                    item.model_dump(), supplement
                ).items():
                    if field in item.model_fields:
                        setattr(item, field, value)

    for item in items:
        item.external_response = _external_response_or_placeholder(
            item.external_response
        )

    return total, items, page, per_page


async def get_log(
    db: AsyncSession,
    log_id: int | str,
) -> CallLogResponse | None:
    """Return one call log with endpoint data for the frontend."""

    identifier = _as_int(log_id)

    if identifier is None:
        return None

    await schema_probe.ensure(db)

    result = await db.execute(
        select(ApiCallLog, ApiEndpoint)
        .outerjoin(
            ApiEndpoint,
            ApiCallLog.endpoint_id == ApiEndpoint.id,
        )
        .where(ApiCallLog.id == identifier)
        .options(*schema_probe.load_options())
    )

    row = result.first()

    if row is None:
        return None

    log, endpoint = row

    schema_probe.apply_defaults(log)

    detail = _enrich(
        CallLogResponse(
            id=log.id,
            endpoint_id=log.endpoint_id,
            request_id=str(log.id),
            method=endpoint.method if endpoint else "POST",
            path=endpoint.source_api_url if endpoint else "/api/workflows/webhook",
            status=log.status,
            error_message=log.error_message,
            overall_status=(
                True
                if log.status == "SUCCESS"
                else False
                if log.status is not None
                else None
            ),
            internal_request_headers=redact(log.source_request_headers),
            internal_request_body=redact(log.source_request_payload),
            internal_api_client_response=redact(log.source_response),
            internal_api_client_status=log.client_status_code,
            external_request_url=_resolve_external_url(endpoint),
            external_request_method=endpoint.method if endpoint else "POST",
            external_request_headers=redact(log.target_request_headers),
            external_request_body=redact(log.target_request_payload),
            external_query_params=redact(log.target_query_params),
            external_response=redact(log.target_response),
            external_response_time_ms=log.response_time_ms,
            total_time_ms=log.response_time_ms,
            external_status_code=log.upstream_status_code,
            full_log=None,
            timeout_configured=None,
            tenant_id=None,
            created_at=log.created_at,
        ),
        log.created_at,
    )

    detail.external_response = _external_response_or_placeholder(
        detail.external_response
    )

    return detail


def _enrich(record: CallLogResponse, created_at: datetime | None) -> CallLogResponse:
    """Fill a record's empty fields from its MongoDB audit document."""
    try:
        supplements = audit_enrichment.enrich_rows(
            [(record.id, created_at)], CallLogResponse.model_fields
        )
        supplement = supplements.get(record.id)
        if not supplement:
            return record

        for field, value in audit_enrichment.apply(
            record.model_dump(), supplement
        ).items():
            if field in type(record).model_fields:
                setattr(record, field, value)
    except Exception:
        logger.warning("Call log enrichment failed for %s", record.id, exc_info=True)

    return record
