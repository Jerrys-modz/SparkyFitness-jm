"""Garmin Connect records beside the daily metrics: personal records, badges,
ECG, Health Snapshots, acclimation, cycling power and the like.

Every projection turns one Garmin answer into rows of the same shape:
{"kind", "key", "date", "time", "data"}, with "detail" added for an ECG's
trace. `key` is stable, so reading the same thing again updates the row.

Garmin does not document these answers. Fields seen in other clients are read
by name. For running economy and jet lag no field names are known, so their
plain values are passed on under Garmin's own names ("fields") rather than
guessed at.
"""

import logging
import re
from datetime import datetime, timedelta

from garminconnect import (
    GarminConnectAuthenticationError,
    GarminConnectTooManyRequestsError,
)

from service import (
    _finite_number,
    _first_present,
    _gmt_iso,
    _short_text,
    get_dates_in_range,
)

logger = logging.getLogger(__name__)

POWER_CURVE_DAYS = 90
# Each trace is a request of its own; older ones follow with later syncs.
MAX_ECG_TRACES = 10
MAX_ECG_PAGES = 5
MAX_ECG_SAMPLES = 20000
MAX_FIELDS = 20
POUNDS_PER_KG = 2.2046226218

_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}")
# Identifiers and the like say nothing to a person, and some name the account.
_HIDDEN_FIELD = re.compile(
    r"(id|pk|uuid|key|url|token|version|date|time|timestamp\w*)$"
    r"|user|owner|profile|device|email|name",
    re.IGNORECASE,
)


def _rows(payload):
    """The dicts in a Garmin answer: a list, one dict, or a dict holding a list."""
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]
    if not isinstance(payload, dict):
        return []
    for value in payload.values():
        if isinstance(value, list) and any(isinstance(row, dict) for row in value):
            return [row for row in value if isinstance(row, dict)]
    return [payload] if payload else []


def _day(value):
    """The calendar day of a Garmin date or local timestamp string."""
    if isinstance(value, str) and _DAY.match(value):
        return value[:10]
    return None


def _day_or_instant(value):
    """A day from a string, or from epoch milliseconds in UTC."""
    day = _day(value)
    if day is None and _finite_number(value) is not None:
        day = _day(_gmt_iso(value))
    return day


def _record(kind, key, date, data, time=None):
    return {
        "kind": kind,
        "key": str(key)[:200],
        "date": date,
        "time": time,
        "data": {k: v for k, v in data.items() if v is not None},
    }


def _fields(row):
    """A row's plain numbers and short texts, under Garmin's own names."""
    out = {}
    for name, value in row.items():
        if not isinstance(name, str) or _HIDDEN_FIELD.search(name):
            continue
        plain = _finite_number(value)
        if plain is None:
            plain = _short_text(value)
        if plain is not None:
            out[name[:60]] = plain
        if len(out) >= MAX_FIELDS:
            break
    return out


def project_personal_records(payload):
    out = []
    for row in _rows(payload):
        type_id = _finite_number(row.get("typeId"))
        value = _finite_number(row.get("value"))
        if type_id is None or value is None or value <= 0:
            continue
        activity_id = _finite_number(row.get("activityId"))
        started = _first_present(
            [row], ("prStartTimeGmtFormatted", "prStartTimeGmt")
        )
        out.append(
            _record(
                "personal_record",
                int(type_id),
                _day(row.get("prStartTimeLocalFormatted")) or _day_or_instant(started),
                {
                    "type_id": int(type_id),
                    # Garmin's units: seconds, metres, watts, grams or a count.
                    "value": value,
                    "label_key": _short_text(row.get("prTypeLabelKey")),
                    "activity_id": str(int(activity_id)) if activity_id else None,
                    "activity_name": _short_text(row.get("activityName")),
                },
            )
        )
    return out


def project_badges(payload):
    out = []
    for row in _rows(payload):
        badge_id = _first_present([row], ("badgeId", "id"))
        name = _short_text(_first_present([row], ("badgeName", "displayName")))
        if badge_id is None or name is None:
            continue
        out.append(
            _record(
                "badge",
                badge_id,
                _day(_first_present([row], ("badgeEarnedDate", "earnedDate"))),
                {
                    "name": name,
                    "points": _finite_number(row.get("badgePoints")),
                    "times": _finite_number(
                        _first_present([row], ("badgeEarnedNumber", "earnedNumber"))
                    ),
                },
            )
        )
    return out


def project_cycling_ftp(payload, fallback_date):
    for row in _rows(payload):
        watts = _finite_number(row.get("functionalThresholdPower"))
        if watts is None or watts <= 0:
            continue
        day = _day(row.get("calendarDate")) or fallback_date
        return [_record("cycling_ftp", day, day, {"watts": watts})]
    return []


def project_power_curve(payload, start_date, end_date):
    points = {}
    entries = payload.get("entries") if isinstance(payload, dict) else payload
    for row in entries if isinstance(entries, list) else []:
        if not isinstance(row, dict):
            continue
        seconds = _finite_number(row.get("duration"))
        watts = _finite_number(row.get("power"))
        if not seconds or not watts or seconds <= 0 or watts <= 0:
            continue
        point = {"seconds": seconds, "watts": watts}
        day = _day(row.get("activityDate"))
        if day:
            point["date"] = day
        points[seconds] = point
    if not points:
        return []
    return [
        _record(
            "power_curve",
            "cycling",
            end_date,
            {
                "start_date": start_date,
                "end_date": end_date,
                "points": [points[seconds] for seconds in sorted(points)],
            },
        )
    ]


def project_heat_altitude(payload):
    out = []
    for row in _rows(payload):
        day = _day(row.get("calendarDate"))
        data = {
            "heat_percent": _finite_number(row.get("heatAcclimationPercentage")),
            "heat_trend": _short_text(row.get("heatTrend")),
            "altitude_m": _finite_number(row.get("altitudeAcclimation")),
            "altitude_trend": _short_text(row.get("altitudeTrend")),
            "current_altitude_m": _finite_number(row.get("currentAltitude")),
        }
        # Garmin sends rows of zeros for someone who never trained in either.
        if day and (data["heat_percent"] or data["altitude_m"]):
            out.append(_record("heat_altitude", day, day, data))
    return out


def project_running_tolerance(payload):
    out = []
    for row in _rows(payload):
        day = _day(_first_present([row], ("calendarDate", "endOfWeek")))
        tolerance = _finite_number(
            _first_present([row], ("acuteTolerance", "tolerance", "score"))
        )
        load = _finite_number(
            _first_present([row], ("acuteImpactLoad", "totalImpactLoad"))
        )
        if day is None or (not tolerance and not load):
            continue
        out.append(
            _record(
                "running_tolerance",
                day,
                day,
                {
                    # Both are in Garmin's impact-load kilometres.
                    "tolerance_m": tolerance,
                    "impact_load_m": load,
                    "distance_m": _finite_number(
                        _first_present([row], ("acuteDistance", "totalDistance"))
                    ),
                },
            )
        )
    return out


def project_plain_fields(kind, payload, fallback_date=None):
    """Rows of an answer whose field names are not known, value by value."""
    out = []
    # A single day's answer is read as it stands, even with a list inside it.
    rows = _rows(payload) if fallback_date is None else [payload]
    for row in rows:
        if not isinstance(row, dict):
            continue
        day = _day(_first_present([row], ("calendarDate", "date"))) or fallback_date
        fields = _fields(row)
        if day and fields:
            out.append(_record(kind, day, day, {"fields": fields}))
    return out


def project_one_rep_max(payload, fallback_date):
    out = {}
    for row in _rows(payload):
        exercise = _short_text(
            _first_present(
                [row],
                ("exerciseType", "exerciseName", "exerciseKey", "benchmarkKey", "exercise"),
            )
        )
        weight = _finite_number(
            _first_present(
                [row],
                (
                    "oneRepMax",
                    "estimatedOneRepMax",
                    "oneRepMaxWeight",
                    "currentOneRepMax",
                    "weight",
                    "value",
                ),
            )
        )
        if exercise is None or weight is None or weight <= 0:
            continue
        unit = row.get("unit") or row.get("weightUnit")
        unit = unit.get("unitKey") if isinstance(unit, dict) else unit
        if isinstance(unit, str) and re.match(r"(lb|pound)", unit, re.IGNORECASE):
            kg = weight / POUNDS_PER_KG
        else:
            # Garmin keeps weights in grams. Nobody lifts 1000 kg once or has a
            # 1 kg maximum, so the size alone tells the two apart.
            kg = weight / 1000 if weight >= 1000 else weight
        day = (
            _day(_first_present([row], ("calendarDate", "date", "updatedDate")))
            or fallback_date
        )
        out[exercise] = _record(
            "one_rep_max", exercise, day, {"exercise": exercise, "kg": round(kg, 2)}
        )
    return list(out.values())


def project_lifestyle(payload, day):
    if not isinstance(payload, dict):
        return []
    out = []
    logs = payload.get("dailyLogsReport")
    for row in logs if isinstance(logs, list) else []:
        if not isinstance(row, dict):
            continue
        name = _short_text(_first_present([row], ("name", "behavior")))
        status = row.get("logStatus")
        # No status means the question was not answered that day.
        if name is None or status not in ("YES", "NO"):
            continue
        details = row.get("details")
        amounts = []
        for detail in details if isinstance(details, list) else []:
            if not isinstance(detail, dict):
                continue
            amount = _finite_number(detail.get("amount"))
            if amount is not None:
                amounts.append(
                    {"name": _short_text(detail.get("subTypeName")), "amount": amount}
                )
        out.append(
            _record(
                "lifestyle",
                f"{day}:{name}",
                day,
                {
                    "name": name,
                    "category": _short_text(row.get("category")),
                    "done": status == "YES",
                    "amounts": amounts or None,
                },
            )
        )
    return out


def _snapshot_metrics(row):
    """[{"type", "avg", "min", "max"}] from whichever list names summary types."""
    for value in row.values():
        if not isinstance(value, list):
            continue
        metrics = []
        for item in value:
            if not isinstance(item, dict):
                continue
            kind = _short_text(item.get("summaryType"))
            stats = {
                "avg": _finite_number(_first_present([item], ("avgValue", "averageValue"))),
                "min": _finite_number(item.get("minValue")),
                "max": _finite_number(item.get("maxValue")),
            }
            stats = {name: stat for name, stat in stats.items() if stat is not None}
            if kind and stats:
                metrics.append({"type": kind.lower(), **stats})
        if metrics:
            return metrics
    return []


def project_health_snapshots(payload):
    out = []
    for row in _rows(payload):
        uuid = row.get("activityUuid") or row.get("uuid")
        if isinstance(uuid, dict):
            uuid = uuid.get("uuid")
        local = row.get("startTimestampLocal")
        day = _day(row.get("calendarDate")) or _day(local)
        if not isinstance(uuid, str) or day is None:
            continue
        out.append(
            _record(
                "health_snapshot",
                uuid,
                day,
                {
                    "started_local": local[:19].replace(" ", "T")
                    if isinstance(local, str) and _day(local)
                    else None,
                    "metrics": _snapshot_metrics(row),
                },
                time=_gmt_iso(row.get("startTimestampGMT")),
            )
        )
    return out


def project_ecg_list(payload):
    content = payload.get("content") if isinstance(payload, dict) else payload
    out = []
    for row in content if isinstance(content, list) else []:
        if not isinstance(row, dict):
            continue
        ecg_id = _first_present([row], ("detailId", "id"))
        started_ms = _finite_number(row.get("startTime"))
        day = _day(row.get("startTimeLocal"))
        if day is None and started_ms is not None:
            offset = _finite_number(row.get("timeZoneOffsetInSeconds")) or 0
            day = _day_or_instant(started_ms + offset * 1000)
        if ecg_id is None or day is None:
            continue
        symptoms = row.get("symptoms")
        out.append(
            _record(
                "ecg",
                ecg_id,
                day,
                {
                    "classification": _short_text(row.get("rhythmClassification")),
                    "heart_rate": _finite_number(row.get("heartRateAverage")),
                    "hrv_rmssd": _finite_number(row.get("rmssdHrv")),
                    "symptoms": [
                        text
                        for text in map(
                            _short_text, symptoms if isinstance(symptoms, list) else []
                        )
                        if text
                    ],
                },
                time=_gmt_iso(started_ms),
            )
        )
    return out


def project_ecg_trace(payload):
    """An ECG's trace: millivolts at a fixed rate, or None when it has none."""
    reading = payload.get("reading") if isinstance(payload, dict) else None
    if not isinstance(reading, dict):
        return None
    rate = _finite_number(reading.get("sampleRate"))
    samples = reading.get("samples")
    if not rate or rate <= 0 or not isinstance(samples, list):
        return None
    if not samples or len(samples) > MAX_ECG_SAMPLES:
        return None
    # A gap would shift the rest of the trace in time, so one bad sample
    # rejects it all.
    values = [_finite_number(sample) for sample in samples]
    if any(value is None for value in values):
        return None
    return {
        "sample_rate": rate,
        "lead": _short_text(reading.get("leadType")),
        "samples_mv": [round(value, 4) for value in values],
    }


def project_glucose(payload):
    """Logged blood glucose as [{"time", "value", "unit"}].

    Garmin's unit is not documented. A named unit wins; without one a value is
    kept only where it can be nothing but mg/dL (over 40) or mmol/L (under 20).
    """
    rows = payload.get("glucoseList") if isinstance(payload, dict) else None
    out = []
    for row in _rows(rows if isinstance(rows, list) else payload):
        time = _gmt_iso(
            _first_present(
                [row],
                (
                    "measurementTimestampGMT",
                    "timestampGMT",
                    "startTimestampGMT",
                    "measurementTimeGMT",
                ),
            )
        )
        value = _finite_number(
            _first_present([row], ("glucose", "glucoseValue", "bloodGlucose", "value"))
        )
        if time is None or value is None or value <= 0:
            continue
        named = row.get("unit") or row.get("glucoseUnit")
        named = named.lower() if isinstance(named, str) else ""
        if "mmol" in named:
            unit = "mmol/L"
        elif "mg" in named:
            unit = "mg/dL"
        elif value > 40:
            unit = "mg/dL"
        elif value < 20:
            unit = "mmol/L"
        else:
            continue
        out.append({"time": time, "value": value, "unit": unit})
    return out


async def collect_records(
    garmin, call, start_date, end_date, include_current=False, known_ecg_ids=()
):
    """Read every record kind, each on its own: one Garmin refuses, or an
    account does not have, leaves the others alone.

    `call` runs a blocking Garmin method. `include_current` adds what is not
    tied to a day (records, badges, FTP, power curve, one-rep max), so a sync
    over several chunks reads it once. A rejected sign-in is raised; a rate
    limit ends the round with what was read so far.
    """
    records = []
    glucose = []
    complete = []
    limited = False

    async def read(name, method, *args, own_login=False):
        nonlocal limited
        if limited:
            return None
        try:
            return await call(method, *args)
        except GarminConnectAuthenticationError:
            # ECG is a service of its own with stricter sign-in rules: its
            # refusal says nothing about the account's connection.
            if not own_login:
                raise
            logger.info("Garmin refused this sign-in for %s", name)
        except GarminConnectTooManyRequestsError:
            limited = True
            logger.warning("Garmin rate limit while reading %s; skipping the rest", name)
        except Exception as error:
            # Expected for a feature the account or watch does not have.
            logger.info("No Garmin %s: %s", name, type(error).__name__)
        return None

    def add(name, project, *args):
        """An answer of an unexpected shape must not cost the other records."""
        try:
            rows = project(*args)
        except Exception:
            logger.exception("Could not read the Garmin %s answer", name)
            return []
        records.extend(rows)
        return rows

    if include_current:
        rows = add(
            "personal records",
            project_personal_records,
            await read("personal records", garmin.get_personal_record),
        )
        if rows:
            complete.append("personal_record")
        rows = add(
            "badges", project_badges, await read("badges", garmin.get_earned_badges)
        )
        if rows:
            complete.append("badge")
        add(
            "cycling FTP",
            project_cycling_ftp,
            await read("cycling FTP", garmin.get_cycling_ftp),
            end_date,
        )
        curve_start = (
            datetime.fromisoformat(end_date) - timedelta(days=POWER_CURVE_DAYS - 1)
        ).strftime("%Y-%m-%d")
        add(
            "power curve",
            project_power_curve,
            await read("power curve", garmin.get_power_curve, curve_start, end_date),
            curve_start,
            end_date,
        )
        add(
            "one-rep max",
            project_one_rep_max,
            await read("one-rep max", garmin.get_one_rep_max, end_date),
            end_date,
        )

    add(
        "heat and altitude acclimation",
        project_heat_altitude,
        await read(
            "heat and altitude acclimation",
            garmin.get_heat_altitude_acclimation_range,
            start_date,
            end_date,
        ),
    )
    add(
        "running tolerance",
        project_running_tolerance,
        await read(
            "running tolerance",
            garmin.get_running_tolerance,
            start_date,
            end_date,
            "daily",
        ),
    )
    add(
        "running economy",
        project_plain_fields,
        "running_economy",
        await read(
            "running economy", garmin.get_running_economy_range, start_date, end_date
        ),
    )
    add(
        "Health Snapshots",
        project_health_snapshots,
        await read(
            "Health Snapshots", garmin.get_health_snapshots_range, start_date, end_date
        ),
    )
    for day in get_dates_in_range(start_date, end_date):
        add(
            "lifestyle log",
            project_lifestyle,
            await read("lifestyle log", garmin.get_lifestyle_logging_data, day),
            day,
        )
        add(
            "jet lag",
            project_plain_fields,
            "jet_lag",
            await read("jet lag", garmin.get_jetlag_status, day),
            day,
        )

    page = None
    ecgs = []
    for _ in range(MAX_ECG_PAGES):
        answer = await read(
            "ECG",
            garmin.get_ecg_list,
            start_date,
            end_date,
            50,
            page,
            own_login=True,
        )
        ecgs += add("ECG", project_ecg_list, answer)
        page = answer.get("nextToken") if isinstance(answer, dict) else None
        if not page:
            break
    known = set(known_ecg_ids)
    for ecg in [row for row in ecgs if row["key"] not in known][:MAX_ECG_TRACES]:
        trace = project_ecg_trace(
            await read("ECG trace", garmin.get_ecg, ecg["key"], own_login=True)
        )
        if trace:
            ecg["detail"] = trace

    readings = await read(
        "blood glucose", garmin.get_glucose_data_range, start_date, end_date
    )
    try:
        glucose = project_glucose(readings)
    except Exception:
        logger.exception("Could not read the Garmin blood glucose answer")

    return {
        "records": records,
        "glucose": glucose,
        "complete": complete,
        "rate_limited": limited,
    }
