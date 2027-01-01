import asyncio
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

GARMIN_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GARMIN_DIR))

import routes
import service
from schemas import ActivitiesAndWorkoutsRequest


class FakeClient:
    def dumps(self):
        return "{}"


class SlowSummaryGarmin:
    """A Garmin whose effort lookup does not answer until it is released."""

    release = threading.Event()

    def __init__(self, **_kwargs):
        self.client = FakeClient()

    def login(self, _tokens):
        return None

    def get_activities_by_date(self, *_args):
        return [
            {
                "activityId": 7,
                "activityName": "Run",
                "activityType": {"typeKey": "running"},
                "calories": 500,
                "bmrCalories": 100,
            }
        ]

    def get_activity(self, _id):
        self.release.wait(10)
        return {"summaryDTO": {"directWorkoutRpe": 70}}

    def get_activity_splits(self, _id):
        return {"lapDTOs": [{"distance": 1000}]}

    def _nothing(self, *_args):
        return None

    get_activity_details = _nothing
    get_activity_weather = _nothing
    get_activity_hr_in_timezones = _nothing
    get_activity_exercise_sets = _nothing
    get_activity_gear = _nothing

    def get_workouts(self):
        return []


def activities_request(user_id="u1", **extra):
    return ActivitiesAndWorkoutsRequest(
        user_id=user_id,
        tokens="tokens",
        start_date="2026-12-01",
        end_date="2026-12-07",
        **extra,
    )


class SlowLookupTests(unittest.TestCase):
    def setUp(self):
        SlowSummaryGarmin.release = threading.Event()
        self.addCleanup(SlowSummaryGarmin.release.set)
        patcher = mock.patch.multiple(
            routes,
            Garmin=SlowSummaryGarmin,
            logger=mock.Mock(),
            SAVE_MOCK_DATA=False,
            # A semaphore belongs to the event loop it first waited in.
            garmin_concurrency_semaphore=asyncio.Semaphore(4),
            garmin_sync_semaphore=asyncio.Semaphore(3),
            ACTIVITY_LOOKUP_TIMEOUT_SECONDS=0.2,
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_slow_lookup_is_skipped_and_the_rest_is_kept(self):
        started = time.monotonic()
        result = asyncio.run(
            routes.get_activities_and_workouts(activities_request())
        )
        self.assertLess(time.monotonic() - started, 5)
        [entry] = result["activities"]
        self.assertEqual(entry["activity"]["activityId"], 7)
        self.assertNotIn("workout_effort", entry["activity"])
        self.assertEqual(entry["splits"], {"lapDTOs": [{"distance": 1000}]})

    def test_an_answer_in_time_is_used(self):
        SlowSummaryGarmin.release.set()
        result = asyncio.run(
            routes.get_activities_and_workouts(activities_request())
        )
        self.assertEqual(result["activities"][0]["activity"]["workout_effort"], 7)


class RunTimeoutTests(unittest.IsolatedAsyncioTestCase):
    async def test_a_timed_out_call_keeps_its_permits_until_the_thread_ends(self):
        release = threading.Event()
        class_limit = asyncio.Semaphore(1)
        with mock.patch.object(
            routes, "garmin_concurrency_semaphore", asyncio.Semaphore(1)
        ):
            with self.assertRaises(TimeoutError):
                await routes._run_garmin_call(
                    class_limit, release.wait, 10, run_timeout=0.05
                )
            self.assertTrue(class_limit.locked())
            release.set()
            async with asyncio.timeout(5):
                async with class_limit:
                    pass

    async def test_waiting_for_a_slot_does_not_count(self):
        release = threading.Event()
        class_limit = asyncio.Semaphore(1)
        with mock.patch.object(
            routes, "garmin_concurrency_semaphore", asyncio.Semaphore(1)
        ):
            first = asyncio.create_task(
                routes._run_garmin_call(class_limit, release.wait, 10)
            )
            await asyncio.sleep(0.05)
            queued = asyncio.create_task(
                routes._run_garmin_call(class_limit, lambda: "done", run_timeout=0.1)
            )
            await asyncio.sleep(0.3)
            release.set()
            self.assertEqual(await queued, "done")
            await first


class CaptureOwnerTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        patcher = mock.patch.object(service, "MOCK_DATA_DIR", directory.name)
        patcher.start()
        self.addCleanup(patcher.stop)

    def capture(self, user_id, scoped=True):
        name = service.mock_filename(
            "activities_and_workouts_data",
            "2026-12-01",
            "2026-12-07",
            user_id if scoped else None,
        )
        service._save_to_local_file(name, {"user_id": user_id, "activities": []})

    def replay(self, user_id):
        return asyncio.run(
            routes.get_activities_and_workouts(
                activities_request(user_id, data_source="local")
            )
        )

    def test_each_account_replays_its_own_capture(self):
        self.capture("u1")
        self.capture("u2")
        self.assertEqual(self.replay("u1")["user_id"], "u1")
        self.assertEqual(self.replay("u2")["user_id"], "u2")

    def test_another_accounts_capture_is_not_found(self):
        self.capture("u1")
        self.capture("u1", scoped=False)
        with self.assertRaises(HTTPException) as caught:
            self.replay("u2")
        self.assertEqual(caught.exception.status_code, 404)

    def test_an_older_capture_still_replays_for_its_own_account(self):
        self.capture("u1", scoped=False)
        self.assertEqual(self.replay("u1")["user_id"], "u1")

    def test_an_unsafe_id_never_reaches_the_file_name(self):
        self.assertEqual(
            service.mock_filename("x", "2026-12-01", "2026-12-07", "../../etc"),
            "x_2026-12-01_2026-12-07.json",
        )


if __name__ == "__main__":
    unittest.main()
