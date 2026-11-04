from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Mapping

from backend.core.config import settings

logger = logging.getLogger(__name__)

_partner_client = None
_partner_client_failed = False


def get_partner_mongo_collection() -> Any:
    """Return the PyMongo collection for partner API logs, or None if unavailable."""
    global _partner_client, _partner_client_failed

    if not getattr(settings, "PARTNER_MONGO_ENABLED", True) or _partner_client_failed:
        return None

    if _partner_client is None:
        try:
            from pymongo import MongoClient

            _partner_client = MongoClient(
                settings.PARTNER_MONGO_URI,
                serverSelectionTimeoutMS=getattr(settings, "PARTNER_MONGO_TIMEOUT_MS", 2000),
                connectTimeoutMS=getattr(settings, "PARTNER_MONGO_TIMEOUT_MS", 2000),
            )
        except Exception:
            logger.warning(
                "Partner logs disabled: cannot create MongoDB client",
                exc_info=True,
            )
            _partner_client_failed = True
            return None

    try:
        db_name = getattr(settings, "PARTNER_MONGO_DB_NAME", "partner_logs_db")
        coll_name = getattr(settings, "PARTNER_MONGO_COLLECTION", "partner_api_logs")
        return _partner_client[db_name][coll_name]
    except Exception:
        logger.warning("Partner logs disabled: MongoDB unreachable", exc_info=True)
        _partner_client_failed = True
        return None


def _format_doc(doc: Mapping[str, Any]) -> dict[str, Any]:
    """Convert a MongoDB document into a JSON-friendly dict for API responses."""
    res = dict(doc)
    # Convert _id ObjectId to str
    if "_id" in res:
        res["id"] = str(res["_id"])
        res["_id"] = str(res["_id"])
    else:
        res["id"] = res.get("request_id") or ""

    # Normalize timestamp
    ts = res.get("timestamp")
    if isinstance(ts, datetime):
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        res["timestamp"] = ts.isoformat()
    elif ts is not None:
        res["timestamp"] = str(ts)

    return res


def list_partner_logs(
    *,
    search: str | None = None,
    api_type: str | None = None,
    method: str | None = None,
    status: str | None = None,
    user_id: int | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    page: int = 1,
    per_page: int = 25,
) -> tuple[int, list[dict[str, Any]]]:
    """Query partner API logs from MongoDB with filtering, searching, and pagination."""
    collection = get_partner_mongo_collection()
    if collection is None:
        return 0, []

    query: dict[str, Any] = {}

    if status:
        # Case insensitive exact match or standard SUCCESS / FAILED
        query["status"] = {"$regex": f"^{re.escape(status.strip())}$", "$options": "i"}

    if method:
        query["method"] = method.strip().upper()

    if api_type:
        query["api_type"] = {"$regex": re.escape(api_type.strip()), "$options": "i"}

    if user_id is not None:
        query["user_id"] = user_id

    # Date range filtering on timestamp
    date_filter: dict[str, Any] = {}
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from.replace("Z", "+00:00"))
            date_filter["$gte"] = dt_from
        except Exception:
            pass

    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to.replace("Z", "+00:00"))
            date_filter["$lte"] = dt_to
        except Exception:
            pass

    if date_filter:
        query["timestamp"] = date_filter

    # Text / regex search across request_id, correlation_id, path, client_ip, user_agent
    if search and search.strip():
        term = re.escape(search.strip())
        rgx = {"$regex": term, "$options": "i"}
        search_or = [
            {"request_id": rgx},
            {"correlation_id": rgx},
            {"path": rgx},
            {"client_ip": rgx},
            {"user_agent": rgx},
            {"api_type": rgx},
        ]
        # Also try matching integer user_id if term is numeric
        if search.strip().isdigit():
            search_or.append({"user_id": int(search.strip())})
            search_or.append({"status_code": int(search.strip())})

        if "$and" in query:
            query["$and"].append({"$or": search_or})
        elif query:
            existing = {k: v for k, v in query.items()}
            query.clear()
            query["$and"] = [existing, {"$or": search_or}]
        else:
            query["$or"] = search_or

    try:
        total = collection.count_documents(query)
        skip = (page - 1) * per_page
        cursor = (
            collection.find(query)
            .sort([("timestamp", -1), ("_id", -1)])
            .skip(skip)
            .limit(per_page)
        )
        items = [_format_doc(doc) for doc in cursor]
        return total, items
    except Exception:
        logger.warning("Error fetching partner logs from MongoDB", exc_info=True)
        return 0, []


def get_partner_log_detail(log_id: str) -> dict[str, Any] | None:
    """Fetch a single partner log by its MongoDB ObjectId string or request_id."""
    collection = get_partner_mongo_collection()
    if collection is None:
        return None

    doc = None
    # Try ObjectId match first
    try:
        from bson import ObjectId

        if ObjectId.is_valid(log_id):
            doc = collection.find_one({"_id": ObjectId(log_id)})
    except Exception:
        pass

    # Fallback to request_id or correlation_id
    if not doc:
        doc = collection.find_one({"request_id": log_id})
    if not doc:
        doc = collection.find_one({"correlation_id": log_id})

    if not doc:
        return None

    return _format_doc(doc)


def get_partner_log_stats() -> dict[str, Any]:
    """Return summary stats (total, success count, failure count, avg response time) for partner logs."""
    collection = get_partner_mongo_collection()
    if collection is None:
        return {
            "total_logs": 0,
            "success_count": 0,
            "failed_count": 0,
            "avg_response_time_ms": 0,
        }

    try:
        pipeline = [
            {
                "$group": {
                    "_id": None,
                    "total": {"$sum": 1},
                    "success": {
                        "$sum": {
                            "$cond": [
                                {
                                    "$or": [
                                        {"$eq": ["$status", "SUCCESS"]},
                                        {"$eq": ["$status", "success"]},
                                        {"$lt": ["$status_code", 400]},
                                    ]
                                },
                                1,
                                0,
                            ]
                        }
                    },
                    "avg_response_time": {"$avg": "$response_time_ms"},
                }
            }
        ]
        results = list(collection.aggregate(pipeline))
        if results:
            agg = results[0]
            total = agg.get("total", 0)
            success = agg.get("success", 0)
            return {
                "total_logs": total,
                "success_count": success,
                "failed_count": max(0, total - success),
                "avg_response_time_ms": round(agg.get("avg_response_time") or 0, 1),
            }
    except Exception:
        logger.warning("Error computing partner log stats", exc_info=True)

    return {
        "total_logs": 0,
        "success_count": 0,
        "failed_count": 0,
        "avg_response_time_ms": 0,
    }
