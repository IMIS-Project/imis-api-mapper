import os
import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, Mock, patch

os.environ.setdefault("ENCRYPTION_KEY", "k" * 32)
os.environ.setdefault("JWT_SECRET", "s" * 32)
os.environ.setdefault("AUTH_BASE_URL", "https://auth.example.invalid")
os.environ.setdefault("AUDIT_MONGO_ENABLED", "false")
os.environ.setdefault("AUDIT_MONGO_URI", "mongodb://audit-store.invalid:27017/")
os.environ.setdefault("AUDIT_MONGO_DATABASE", "audit_test_db")
os.environ.setdefault("AUDIT_MONGO_COLLECTION", "audit_test_collection")

from backend.services import log_service


def _make_mock_db(rows=None, total=0, deferred=False, has_search=False, ep_ids=None):
    db = MagicMock()
    count = Mock()
    count.scalar.return_value = total
    page = Mock()
    page.all.return_value = rows or []
    seq = []
    if has_search:
        ep_res = Mock()
        ep_res.scalars.return_value.all.return_value = ep_ids if ep_ids is not None else [10]
        seq.append(ep_res)
    seq.append(count)
    if deferred:
        id_page = Mock()
        id_page.scalars.return_value.all.return_value = [row[0].id for row in (rows or [])]
        seq.extend([id_page, page] if rows else [id_page])
    else:
        seq.append(page)
    results = iter(seq)

    async def execute(_statement):
        return next(results)

    db.execute = AsyncMock(side_effect=execute)
    return db


def _make_row(log_id: int = 1):
    log = SimpleNamespace(
        id=log_id,
        endpoint_id=10,
        status="SUCCESS",
        source_request_headers={},
        source_request_payload={},
        source_response={},
        client_status_code=200,
        target_request_headers={},
        target_request_payload={},
        target_query_params={},
        target_response={"ok": True},
        response_time_ms=42,
        upstream_status_code=200,
        created_at=datetime(2026, 12, 2, 10, 0, 0),
    )
    endpoint = SimpleNamespace(
        id=10,
        method="POST",
        source_api_url="/v1/orders",
        target_api_url="https://api.example.com/orders",
    )
    return (log, endpoint)


class CallLogsFilterAndSortTests(unittest.IsolatedAsyncioTestCase):
    async def test_all_sort_columns_and_directions_compile_and_execute(self):
        columns = [
            "request_id",
            "path",
            "method",
            "external_request_url",
            "status",
            "external_status_code",
            "total_time_ms",
            "created_at",
        ]
        for col in columns:
            for direction in ("asc", "desc"):
                db = _make_mock_db(rows=[_make_row(1)], total=1, deferred=(col != "request_id"))
                with patch.object(log_service.schema_probe, "ensure", AsyncMock()), \
                     patch.object(log_service.schema_probe, "apply_defaults"), \
                     patch.object(log_service.audit_enrichment, "enrich_rows", return_value={}):
                    total, items, *_ = await log_service.list_logs(
                        db,
                        sort_by=col,
                        sort_dir=direction,
                    )
                self.assertEqual(total, 1)
                self.assertEqual(len(items), 1)

    async def test_search_filters_with_missing_schema_columns(self):
        db = _make_mock_db(rows=[_make_row(200)], total=1, deferred=False, has_search=True)
        with patch.object(log_service.schema_probe, "ensure", AsyncMock()), \
             patch.object(log_service.schema_probe, "apply_defaults"), \
             patch.object(log_service.audit_enrichment, "enrich_rows", return_value={}), \
             patch.object(
                 type(log_service.schema_probe),
                 "missing",
                 new_callable=unittest.mock.PropertyMock,
                 return_value=frozenset({"error_message", "upstream_status_code", "client_status_code"}),
             ):
            total, items, *_ = await log_service.list_logs(
                db,
                search="200",
                status="ALL",
                method="ALL",
                date_from="2026-12-01",
                date_to="2026-12-02",
                sort_by="external_status_code",
                sort_dir="asc",
            )
        self.assertEqual(total, 1)
        self.assertEqual(items[0].id, 200)


if __name__ == "__main__":
    unittest.main()
