import asyncio
import json
import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from garminconnect import GarminConnectConnectionError, GarminConnectTooManyRequestsError

import routes
from account_reads import course_features, courses, multi_day_activity
from coach import coach_workout, split_schedule
from one_rep_max import plan_one_rep_maxes
from schemas import AccountReadRequest, CoachWorkoutsRequest, PushOneRepMaxesRequest

ROW = {"workoutUuid": "u1", "workoutName": "Threshold Run", "scheduleDate": "2026-12-31", "fbtAdaptivePlanId": 42}


def run(route, request, garmin):
    garmin.client.dumps.return_value = json.dumps({"t": 1})
    with patch.object(routes, "Garmin", return_value=garmin):
        return asyncio.run(route(request))


class CoachTests(unittest.TestCase):
    request = CoachWorkoutsRequest(
        user_id="u", tokens="t", start_date="2026-12-31", end_date="2027-01-14"
    )

    def test_keeps_workouts_and_rest_days_apart(self):
        rest = {**ROW, "isRestDay": True, "scheduleDate": "2027-01-01"}
        workouts, rest_days = split_schedule([ROW, rest, "odd", {**ROW, "workoutUuid": None}])
        self.assertEqual([w["workoutUuid"] for w in workouts], ["u1"])
        self.assertEqual(rest_days, ["2027-01-01"])

    def test_reads_sport_and_length_from_the_detail(self):
        detail = {"sportType": {"sportTypeKey": "cycling"}, "estimatedDurationInSecs": 3600}
        workout = coach_workout({**ROW, "workoutName": "Base"}, detail)
        self.assertEqual((workout["sport"], workout["minutes"]), ("cycling", 60))
        self.assertFalse(workout["hard"])

    def test_an_unreadable_detail_keeps_the_day_and_name(self):
        garmin = MagicMock()
        garmin.get_scheduled_adaptive_plan_workouts.return_value = [ROW]
        garmin.get_adaptive_workout.side_effect = GarminConnectConnectionError("404")
        answer = run(routes.get_coach_workouts, self.request, garmin)
        self.assertEqual(
            answer["workouts"],
            [{"uuid": "u1", "date": "2026-12-31", "name": "Threshold Run",
              "sport": "running", "minutes": None, "hard": True}],
        )

    def test_a_rate_limit_stops_the_read(self):
        garmin = MagicMock()
        garmin.get_scheduled_adaptive_plan_workouts.return_value = [ROW]
        garmin.get_adaptive_workout.side_effect = GarminConnectTooManyRequestsError("slow")
        with self.assertRaises(HTTPException) as caught:
            run(routes.get_coach_workouts, self.request, garmin)
        self.assertEqual(caught.exception.status_code, 429)


class OneRepMaxTests(unittest.TestCase):
    bench = {"name": "Barbell Bench Press", "one_rep_max_kg": 100.0, "weight_kg": 90.0, "reps": 3}

    def benchmark(self, **saved):
        return {"benchmarkKey": "BARBELL_BENCH_PRESS", **saved}

    def test_sends_a_new_benchmark_in_kilograms(self):
        send, skipped = plan_one_rep_maxes([self.bench], [self.benchmark()])
        self.assertEqual((send[0]["one_rep_max"], send[0]["max_weight"], send[0]["unit"]), (100.0, 90.0, "kilogram"))
        self.assertEqual(skipped, [])

    def test_keeps_the_unit_garmin_has_and_never_lowers(self):
        pounds = {"weightUnit": {"unitKey": "pound"}}
        send, _ = plan_one_rep_maxes([self.bench], [self.benchmark(oneRepMax=200, **pounds)])
        self.assertEqual((send[0]["one_rep_max"], send[0]["unit"]), (220.5, "pound"))
        send, skipped = plan_one_rep_maxes([self.bench], [self.benchmark(oneRepMax=225, **pounds)])
        self.assertEqual((send, skipped[0]["status"]), ([], "kept"))

    def test_reports_a_lift_garmin_has_no_benchmark_for(self):
        _, skipped = plan_one_rep_maxes([{**self.bench, "name": "Zzz"}], [self.benchmark()])
        self.assertEqual(skipped[0]["status"], "not_on_garmin")

    def test_a_refusal_is_returned_beside_the_results(self):
        garmin = MagicMock()
        garmin.get_strength_benchmarks.return_value = [self.benchmark()]
        garmin.set_strength_benchmark.side_effect = ValueError("no")
        answer = run(
            routes.push_one_rep_maxes,
            PushOneRepMaxesRequest(user_id="u", tokens="t", entries=[self.bench]),
            garmin,
        )
        self.assertEqual(answer["results"], [])
        self.assertIn("no", answer["error"])


class AccountReadTests(unittest.TestCase):
    def test_a_missing_kind_is_not_known(self):
        features = course_features({"hazards": [{"type": "TRAFFIC", "distanceIntoCourse": 1500}]})
        self.assertEqual(features["hazards"], [{"type": "TRAFFIC", "at_km": 1.5}])
        self.assertIsNone(features["climbs"])

    def test_courses(self):
        rows = [{"courseId": 7, "courseName": "Loop", "distanceInMeters": 5000.0}, {"courseName": "x"}]
        self.assertEqual(courses(rows), [{"id": 7, "name": "Loop", "distance_km": 5.0}])

    def test_trip_totals_are_converted(self):
        row = {"multiDayActivityUUID": {"uuid": "m"}, "name": "Trek", "startDate": "2026-11-29",
               "endDate": "2026-12-03", "activityIds": [1, 2]}
        stats = {"duration": {"sum": 7200000}, "distance": {"sum": 2500000}, "elevationGain": {"sum": 120000}}
        trip = multi_day_activity(row, [{"stats": {"all": stats}}])
        self.assertEqual(
            (trip["duration_minutes"], trip["distance_km"], trip["elevation_gain_m"], trip["activity_count"]),
            (120.0, 25.0, 1200, 2),
        )

    def test_a_trip_without_totals_is_still_listed(self):
        garmin = MagicMock()
        garmin.get_multi_day_activities.return_value = [{"multiDayActivityUUID": {"uuid": "m"}, "name": "Trek"}]
        garmin.get_multi_day_activity_totals.side_effect = GarminConnectConnectionError("x")
        answer = run(routes.get_multi_day_activities, AccountReadRequest(user_id="u", tokens="t"), garmin)
        self.assertIsNone(answer["activities"][0]["distance_km"])


if __name__ == "__main__":
    unittest.main()
