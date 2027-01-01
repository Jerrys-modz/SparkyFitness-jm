"""Shape the courses, course features and multi-day activities Garmin returns."""
from __future__ import annotations

from typing import Any

MAX_MULTI_DAY = 10
MAX_COURSES = 200
FEATURE_KINDS = {
    "climbs": "climbs",
    "hazards": "hazards",
    "unpaved": "unpavedSections",
    "busy": "highTrafficSections",
}


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def courses(rows: Any) -> list[dict[str, Any]]:
    """The account's own courses: id, name and length in kilometers."""
    if isinstance(rows, dict):
        rows = next((v for v in rows.values() if isinstance(v, list)), [])
    found = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or not str(row.get("courseId") or "").isdigit():
            continue
        meters = _number(row.get("distanceInMeters")) or _number(row.get("distanceMeter"))
        found.append(
            {
                "id": int(row["courseId"]),
                "name": str(row.get("courseName") or row["courseId"]),
                "distance_km": round(meters / 1000, 2) if meters else None,
            }
        )
    return found[:MAX_COURSES]


def course_features(answer: Any) -> dict[str, list[dict[str, Any]] | None]:
    """Each kind as a list in course order, or None when Garmin left it out.

    Garmin gives a running course only its hazards, so a missing kind means
    "not known", never "none".
    """
    answer = answer if isinstance(answer, dict) else {}
    result: dict[str, list[dict[str, Any]] | None] = {}
    for name, key in FEATURE_KINDS.items():
        rows = answer.get(key)
        if not isinstance(rows, list):
            result[name] = None
            continue
        items = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            meters = _number(row.get("distanceIntoCourse"))
            kind = row.get("type")
            items.append(
                {
                    "type": kind if isinstance(kind, str) else None,
                    "at_km": round(meters / 1000, 2) if meters is not None else None,
                }
            )
        items.sort(key=lambda item: (item["at_km"] is None, item["at_km"] or 0))
        result[name] = items
    return result


def multi_day_uuid(row: Any) -> str | None:
    holder = row.get("multiDayActivityUUID") if isinstance(row, dict) else None
    uuid = holder.get("uuid") if isinstance(holder, dict) else None
    return uuid if isinstance(uuid, str) and uuid else None


def multi_day_activity(row: dict[str, Any], totals: Any) -> dict[str, Any]:
    """One trip with its totals. Garmin sends milliseconds and centimeters."""
    first = totals[0] if isinstance(totals, list) and totals else totals
    stats = first.get("stats") if isinstance(first, dict) else None
    every = stats.get("all") if isinstance(stats, dict) else None

    def total(metric: str) -> float | None:
        value = every.get(metric) if isinstance(every, dict) else None
        return _number(value.get("sum")) if isinstance(value, dict) else None

    duration, distance, gain = total("duration"), total("distance"), total("elevationGain")
    ids = row.get("activityIds")
    return {
        "id": multi_day_uuid(row),
        "name": str(row.get("name") or ""),
        "start_date": str(row.get("startDate") or "")[:10] or None,
        "end_date": str(row.get("endDate") or "")[:10] or None,
        "activity_count": len(ids) if isinstance(ids, list) else None,
        "duration_minutes": round(duration / 60000, 1) if duration is not None else None,
        "distance_km": round(distance / 100000, 2) if distance is not None else None,
        "elevation_gain_m": round(gain / 100) if gain is not None else None,
    }
