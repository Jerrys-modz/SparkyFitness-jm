"""Read the coming Garmin Coach (adaptive plan) workouts.

Garmin documents neither answer, and only the schedule's uuid, name and date
are known for sure. Everything else is read when it is there and left out when
it is not, so an unexpected shape costs a detail and never the whole read.
"""
from __future__ import annotations

import re
from typing import Any

# One detail request per workout, so a long plan cannot flood the account.
MAX_COACH_WORKOUTS = 21
NAME_MAX = 200

# Garmin's sport type keys, as the ordinary workout service spells them.
_SPORTS = {
    "running": "running",
    "cycling": "cycling",
    "walking": "walking",
    "strength_training": "strength",
    "swimming": "cardio",
    "cardio_training": "cardio",
    "hiit": "cardio",
}
_NAME_SPORTS = (
    ("running", re.compile(r"\b(run|runs|running|jog|jogging)\b", re.I)),
    ("cycling", re.compile(r"\b(ride|cycling|bike)\b", re.I)),
    ("strength", re.compile(r"\bstrength\b", re.I)),
    ("walking", re.compile(r"\bwalk(ing)?\b", re.I)),
)
_HARD = re.compile(
    r"\b(threshold|tempo|intervals?|vo2|sprints?|anaerobic|speed|hills?|race pace|goal pace|time trial)\b",
    re.I,
)


def _seconds(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        return None
    return float(value)


def _sport(detail: dict[str, Any], name: str) -> str | None:
    """The sport Garmin names, else one the workout's name gives away."""
    sport_type = detail.get("sportType")
    key = sport_type.get("sportTypeKey") if isinstance(sport_type, dict) else None
    if isinstance(key, str) and key in _SPORTS:
        return _SPORTS[key]
    for sport, pattern in _NAME_SPORTS:
        if pattern.search(name):
            return sport
    return None


def _has_uuid(row: dict[str, Any]) -> bool:
    return isinstance(row.get("workoutUuid"), str) and bool(row["workoutUuid"])


def split_schedule(rows: Any) -> tuple[list[dict[str, Any]], list[str]]:
    """The scheduled workouts to look up, and the days Garmin calls rest days."""
    workouts: list[dict[str, Any]] = []
    rest_days: list[str] = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        day = str(row.get("scheduleDate") or "")[:10]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
            continue
        if row.get("isRestDay"):
            rest_days.append(day)
        elif _has_uuid(row):
            workouts.append({**row, "scheduleDate": day})
    workouts.sort(key=lambda row: row["scheduleDate"])
    return workouts[:MAX_COACH_WORKOUTS], rest_days


def coach_workout(row: dict[str, Any], detail: Any) -> dict[str, Any]:
    """One workout as the server stores it. `detail` may be anything."""
    detail = detail if isinstance(detail, dict) else {}
    name = str(row.get("workoutName") or detail.get("workoutName") or "Garmin Coach").strip()
    sport = _sport(detail, name)
    seconds = _seconds(detail.get("estimatedDurationInSecs"))
    return {
        "uuid": row["workoutUuid"],
        "date": row["scheduleDate"],
        "name": name[:NAME_MAX],
        "sport": sport,
        "minutes": round(seconds / 60) or None if seconds else None,
        "hard": sport == "running" and bool(_HARD.search(name)),
    }
