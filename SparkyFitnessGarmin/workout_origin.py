"""Tell a workout Sparky sent to Garmin Connect from one made there.

A sent workout carries a line in its description, which the person can see on
Garmin: "Sent from SparkyFitness [1f2e3d4c 19b7a3c1f00]". The first code stands
for the exercises it was sent with, so an import can tell a workout that is
still as sent from one whose exercises were changed on Garmin. The second says
when the send was asked for, so a late retry of an older send cannot replace a
newer one.
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from collections.abc import Iterator
from typing import Any

MARKER_RE = re.compile(r"\s*Sent from SparkyFitness \[([0-9a-f]{8})(?: ([0-9a-f]{1,12}))?\]")
POUND_KG = 0.45359237
# A stamp further ahead than this came from a clock that was wrong.
CLOCK_SLACK_MS = 60_000


def _steps(steps: Any) -> Iterator[dict[str, Any]]:
    for step in steps or []:
        if isinstance(step, dict):
            yield step
            yield from _steps(step.get("workoutSteps"))


def _workout_steps(workout: dict[str, Any]) -> Iterator[dict[str, Any]]:
    for segment in workout.get("workoutSegments") or []:
        yield from _steps((segment or {}).get("workoutSteps"))


def _exercise_code(workout: dict[str, Any]) -> str:
    """Stands for the named exercises, which is all an import reads to fill a preset.

    Order, repeats, reps and weights are left out: changing them on Garmin adds
    nothing to a preset, and Garmin may write them back in its own way.
    """
    exercises = sorted(
        {
            f"{step.get('category') or ''}/{step['exerciseName']}"
            for step in _workout_steps(workout)
            if step.get("exerciseName")
        }
    )
    return hashlib.sha256("\n".join(exercises).encode("utf-8")).hexdigest()[:8]


def without_marker(description: Any) -> str:
    """The description without the line Sparky added."""
    return MARKER_RE.sub("", str(description or "")).strip()


def is_marked(workout: dict[str, Any]) -> bool:
    return bool(MARKER_RE.search(str(workout.get("description") or "")))


def with_marker(workout: dict[str, Any], sent_at: int | None = None) -> dict[str, Any]:
    """The workout as it is sent, with the line that says it came from Sparky.

    `sent_at` is when the send was asked for, in milliseconds.
    """
    stamp = f" {sent_at:x}" if sent_at else ""
    lines = [
        without_marker(workout.get("description")),
        f"Sent from SparkyFitness [{_exercise_code(workout)}{stamp}]",
    ]
    return {**workout, "description": "\n".join(line for line in lines if line)}


def is_newer_send(saved: dict[str, Any], sent_at: int | None) -> bool:
    """Whether `saved` came from a send asked for after the one of `sent_at`."""
    marker = MARKER_RE.search(str(saved.get("description") or ""))
    if not sent_at or not marker or not marker.group(2):
        return False
    stamp = int(marker.group(2), 16)
    return sent_at < stamp <= time.time() * 1000 + CLOCK_SLACK_MS


def describe_origin(workout: dict[str, Any]) -> dict[str, Any]:
    """The saved workout for the import, with what Sparky knows about its origin.

    `sparky_origin` is "sent" for a workout Sparky sent that still has the same
    exercises, and "edited" for one whose exercises were changed on Garmin. A
    workout made on Garmin is returned as it is.
    """
    marker = MARKER_RE.search(str(workout.get("description") or ""))
    if not marker:
        return workout
    unchanged = marker.group(1) == _exercise_code(workout)
    return {
        **workout,
        "description": without_marker(workout.get("description")) or None,
        "sparky_origin": "sent" if unchanged else "edited",
    }


def _number(value: Any, digits: int = 2) -> float | None:
    return round(float(value), digits) if isinstance(value, (int, float)) else None


def _weight_kg(step: dict[str, Any]) -> float | None:
    weight = step.get("weightValue")
    # Garmin answers -1 for a step without a weight.
    if not isinstance(weight, (int, float)) or weight <= 0:
        return None
    unit = (step.get("weightUnit") or {}).get("unitKey")
    return round(weight * POUND_KG if unit == "pound" else weight, 1)


def _content(workout: dict[str, Any]) -> str:
    def outline(steps: Any) -> list[Any]:
        return [
            [
                step.get("type"),
                (step.get("stepType") or {}).get("stepTypeKey"),
                (step.get("endCondition") or {}).get("conditionTypeKey"),
                _number(step.get("endConditionValue")),
                (step.get("targetType") or {}).get("workoutTargetTypeKey")
                or "no.target",
                _number(step.get("targetValueOne")),
                _number(step.get("targetValueTwo")),
                step.get("category") or "",
                step.get("exerciseName") or "",
                _weight_kg(step),
                step.get("description") or "",
                step.get("numberOfIterations"),
                outline(step.get("workoutSteps")),
            ]
            for step in steps or []
        ]

    return json.dumps(
        [
            without_marker(workout.get("description")),
            [
                outline((segment or {}).get("workoutSteps"))
                for segment in workout.get("workoutSegments") or []
            ],
        ]
    )


def same_content(saved: dict[str, Any], sending: dict[str, Any]) -> bool:
    """Whether replacing `saved` with `sending` would lose nothing.

    A workout sent before the marker existed looks like this when nothing
    changed since. Anything that cannot be compared counts as different.
    """
    return bool(saved.get("workoutSegments")) and _content(saved) == _content(sending)
