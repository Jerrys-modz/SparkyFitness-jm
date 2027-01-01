"""Send estimated one-rep maxes to Garmin's strength benchmarks."""
from __future__ import annotations

from typing import Any

from strength import match_garmin_exercise

LB_PER_KG = 2.2046226218
# Garmin keeps one decimal, so a smaller difference is the same number.
SAME_KG = 0.05


def _saved_kg(benchmark: dict[str, Any]) -> float | None:
    value = benchmark.get("oneRepMax")
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        return None
    return value / LB_PER_KG if _unit(benchmark) == "pound" else float(value)


def _unit(benchmark: dict[str, Any]) -> str:
    unit = benchmark.get("weightUnit")
    key = unit.get("unitKey") if isinstance(unit, dict) else None
    return "pound" if key == "pound" else "kilogram"


def plan_one_rep_maxes(
    entries: list[dict[str, Any]], benchmarks: Any
) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """What to save on Garmin, and what happened to every other exercise.

    Garmin keeps a one-rep max for its own short list of lifts only. Two
    exercises that are the same lift there send the higher one, and a saved
    value that is as high or higher is left alone.
    """
    by_key = {
        b["benchmarkKey"]: b
        for b in (benchmarks if isinstance(benchmarks, list) else [])
        if isinstance(b, dict) and isinstance(b.get("benchmarkKey"), str)
    }
    best: dict[str, dict[str, Any]] = {}
    skipped: list[dict[str, str]] = []
    for entry in sorted(entries, key=lambda e: -e["one_rep_max_kg"]):
        match = match_garmin_exercise(entry["name"])
        key = match["exercise"] if match else ""
        if key not in by_key:
            skipped.append({"name": entry["name"], "status": "not_on_garmin"})
        elif key in best:
            skipped.append({"name": entry["name"], "status": "kept"})
        else:
            best[key] = entry
    to_send = []
    for key, entry in best.items():
        saved = _saved_kg(by_key[key])
        if saved is not None and entry["one_rep_max_kg"] <= saved + SAME_KG:
            skipped.append({"name": entry["name"], "status": "kept"})
            continue
        unit = _unit(by_key[key])
        factor = LB_PER_KG if unit == "pound" else 1
        one_rep_max = round(entry["one_rep_max_kg"] * factor, 1)
        to_send.append(
            {
                "name": entry["name"],
                "key": key,
                "one_rep_max": one_rep_max,
                # Garmin refuses a lifted weight above the one-rep max.
                "max_weight": min(round(entry["weight_kg"] * factor, 1), one_rep_max),
                "reps": entry["reps"],
                "unit": unit,
            }
        )
    return to_send, skipped
