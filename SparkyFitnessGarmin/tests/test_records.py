import asyncio
import sys
import unittest
from pathlib import Path

GARMIN_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GARMIN_DIR))

from garminconnect import (
    GarminConnectAuthenticationError,
    GarminConnectNotFoundError,
    GarminConnectTooManyRequestsError,
)

import records


class ProjectionTests(unittest.TestCase):
    def test_personal_record_keeps_garmins_value_and_day(self):
        rows = records.project_personal_records(
            [
                {
                    "typeId": 3,
                    "value": 1234.5,
                    "activityId": 987,
                    "activityName": "Morning run",
                    "prStartTimeLocalFormatted": "2026-05-01T07:00:00.0",
                },
                {"typeId": 12, "value": 30211, "activityId": 0,
                 "prStartTimeGmt": 1767225600000},
                {"typeId": 4, "value": None},
            ]
        )
        self.assertEqual([row["key"] for row in rows], ["3", "12"])
        self.assertEqual(rows[0]["date"], "2026-05-01")
        self.assertEqual(rows[0]["data"]["activity_id"], "987")
        self.assertEqual(rows[1]["date"], "2026-01-01")
        self.assertNotIn("activity_id", rows[1]["data"])

    def test_power_curve_is_sorted_and_drops_empty_points(self):
        rows = records.project_power_curve(
            {
                "entries": [
                    {"duration": 60, "power": 400, "activityDate": "2026-05-01"},
                    {"duration": 5, "power": 900},
                    {"duration": 3600, "power": 0},
                ]
            },
            "2026-03-01",
            "2026-05-29",
        )
        self.assertEqual(
            [p["seconds"] for p in rows[0]["data"]["points"]], [5, 60]
        )
        self.assertEqual(records.project_power_curve({}, "a", "b"), [])

    def test_acclimation_of_zero_is_not_stored(self):
        self.assertEqual(
            records.project_heat_altitude(
                [
                    {
                        "calendarDate": "2026-05-01",
                        "heatAcclimationPercentage": 0,
                        "altitudeAcclimation": 0,
                    }
                ]
            ),
            [],
        )

    def test_one_rep_max_reads_grams_kilograms_and_pounds(self):
        rows = records.project_one_rep_max(
            [
                {"exerciseType": "BENCH_PRESS", "oneRepMax": 100000},
                {"exerciseType": "SQUAT", "oneRepMax": 140},
                {"exerciseType": "DEADLIFT", "oneRepMax": 220.46226218, "unit": "lbs"},
                {"exerciseType": "UNKNOWN"},
            ],
            "2026-05-01",
        )
        self.assertEqual([row["data"]["kg"] for row in rows], [100, 140, 100])

    def test_lifestyle_skips_unanswered_questions(self):
        rows = records.project_lifestyle(
            {
                "dailyLogsReport": [
                    {
                        "name": "Alcohol",
                        "logStatus": "YES",
                        "details": [{"subTypeName": "BEER", "amount": 2}],
                    },
                    {"name": "Late meal", "logStatus": "NO"},
                    {"name": "Caffeine"},
                ]
            },
            "2026-05-01",
        )
        self.assertEqual([row["data"]["done"] for row in rows], [True, False])
        self.assertEqual(
            rows[0]["data"]["amounts"], [{"name": "BEER", "amount": 2}]
        )
        self.assertEqual(records.project_lifestyle({"dailyLogsReport": None}, "x"), [])

    def test_unknown_answers_pass_plain_values_without_identifiers(self):
        rows = records.project_plain_fields(
            "jet_lag",
            {
                "userProfilePK": 5,
                "deviceId": 9,
                "calendarDate": "2026-05-01",
                "phase": "RECOVERING",
                "hoursLeft": 12,
                "nested": {"a": 1},
            },
            "2026-05-01",
        )
        self.assertEqual(
            rows[0]["data"], {"fields": {"phase": "RECOVERING", "hoursLeft": 12}}
        )

    def test_health_snapshot(self):
        rows = records.project_health_snapshots(
            [
                {
                    "activityUuid": {"uuid": "abc"},
                    "startTimestampLocal": "2026-05-01T08:00:00.0",
                    "startTimestampGMT": "2026-05-01T06:00:00.0",
                    "summaryTypeDataList": [
                        {"summaryType": "heart_rate", "avgValue": 60, "minValue": 55},
                        {"summaryType": "spo2"},
                    ],
                }
            ]
        )
        self.assertEqual(rows[0]["key"], "abc")
        self.assertEqual(rows[0]["time"], "2026-05-01T06:00:00Z")
        self.assertEqual(
            rows[0]["data"]["metrics"], [{"type": "heart_rate", "avg": 60, "min": 55}]
        )

    def test_ecg_trace_with_a_gap_is_refused(self):
        reading = {"sampleRate": 128, "samples": [0.12345678, -0.1]}
        self.assertEqual(
            records.project_ecg_trace({"reading": reading})["samples_mv"],
            [0.1235, -0.1],
        )
        reading["samples"].append(None)
        self.assertIsNone(records.project_ecg_trace({"reading": reading}))

    def test_glucose_unit_is_named_or_certain(self):
        def one(value, **extra):
            return records.project_glucose(
                {
                    "glucoseList": [
                        {"timestampGMT": "2026-05-01T06:00:00.0", "value": value, **extra}
                    ]
                }
            )

        self.assertEqual(one(95)[0]["unit"], "mg/dL")
        self.assertEqual(one(5.4)[0]["unit"], "mmol/L")
        self.assertEqual(one(25, unit="mmol/L")[0]["unit"], "mmol/L")
        self.assertEqual(one(25), [])


class FakeGarmin:
    """Answers every read with nothing, unless told otherwise."""

    def __init__(self, **answers):
        self.answers = answers
        self.calls = []

    def __getattr__(self, name):
        def method(*args):
            self.calls.append(name)
            answer = self.answers.get(name)
            if isinstance(answer, Exception):
                raise answer
            return answer

        return method


async def call(fn, *args):
    return fn(*args)


def collect(garmin, **options):
    return asyncio.run(
        records.collect_records(garmin, call, "2026-05-01", "2026-05-02", **options)
    )


class CollectTests(unittest.TestCase):
    def test_one_failing_source_leaves_the_others(self):
        garmin = FakeGarmin(
            get_personal_record=[{"typeId": 3, "value": 1200}],
            get_earned_badges=GarminConnectNotFoundError("404"),
            get_power_curve={"entries": "unexpected"},
        )
        result = collect(garmin, include_current=True)
        self.assertEqual([r["kind"] for r in result["records"]], ["personal_record"])
        # Only a kind that was really read may be used to drop old rows.
        self.assertEqual(result["complete"], ["personal_record"])

    def test_current_values_are_read_only_when_asked(self):
        garmin = FakeGarmin()
        collect(garmin)
        self.assertNotIn("get_earned_badges", garmin.calls)

    def test_a_rate_limit_stops_asking(self):
        garmin = FakeGarmin(
            get_running_tolerance=GarminConnectTooManyRequestsError("429")
        )
        result = collect(garmin)
        self.assertTrue(result["rate_limited"])
        self.assertEqual(garmin.calls[-1], "get_running_tolerance")

    def test_a_rejected_sign_in_is_raised_but_not_from_ecg(self):
        rejected = GarminConnectAuthenticationError("401")
        self.assertEqual(
            collect(FakeGarmin(get_ecg_list=rejected))["records"], []
        )
        with self.assertRaises(GarminConnectAuthenticationError):
            collect(FakeGarmin(get_running_tolerance=rejected))

    def test_known_ecgs_are_not_downloaded_again(self):
        listed = {
            "content": [
                {"detailId": "a", "startTimeLocal": "2026-05-01T08:00:00"},
                {"detailId": "b", "startTimeLocal": "2026-05-01T09:00:00"},
            ]
        }
        garmin = FakeGarmin(
            get_ecg_list=listed,
            get_ecg={"reading": {"sampleRate": 128, "samples": [0.1]}},
        )
        result = collect(garmin, known_ecg_ids=["a"])
        self.assertEqual(garmin.calls.count("get_ecg"), 1)
        self.assertEqual(
            ["detail" in row for row in result["records"]], [False, True]
        )


if __name__ == "__main__":
    unittest.main()
