import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import routes
from fastapi import HTTPException
from garminconnect import GarminConnectTooManyRequestsError
from schemas import PushRunWeekRequest


async def direct_call(fn, *args, **kwargs):
    return fn(*args, **kwargs)


class FakeGarmin:
    fail_on = None

    def __init__(self, **kwargs):
        self.client = mock.Mock()
        self.client.dumps.return_value = json.dumps({"di_token": "new"})

    def login(self, tokens):
        return None

    def get_workouts(self, start, limit, **kwargs):
        return []

    def upload_workout(self, workout):
        if workout["workoutName"] == self.fail_on:
            raise GarminConnectTooManyRequestsError("slow down")
        return {"workoutId": workout["workoutName"]}

    def get_scheduled_workouts_by_period(self, start, end):
        return []

    def schedule_workout(self, workout_id, day):
        return {}


class RunWeekBatchTests(unittest.IsolatedAsyncioTestCase):
    async def push(self, fail_on):
        request = PushRunWeekRequest(
            user_id="u",
            tokens="t",
            workouts=[
                {
                    "name": name,
                    "date": f"2026-12-0{day}",
                    "steps": [{"kind": "work", "seconds": 60}],
                }
                for day, name in enumerate(["A", "B", "C"], start=1)
            ],
        )
        fake = type("Fake", (FakeGarmin,), {"fail_on": fail_on})
        with mock.patch.object(routes, "Garmin", fake), mock.patch.object(
            routes, "safe_garmin_workout_call", direct_call
        ):
            return await routes.push_run_week(request)

    async def test_keeps_what_was_sent_before_a_failure(self):
        answer = await self.push("B")
        self.assertEqual(answer["status"], "partial")
        self.assertEqual([r["name"] for r in answer["results"]], ["A"])
        self.assertEqual(answer["stopped"]["index"], 1)
        self.assertEqual(answer["stopped"]["status"], 429)
        self.assertEqual(answer["new_tokens"], {"di_token": "new"})

    async def test_a_failure_before_anything_was_sent_is_an_error(self):
        with self.assertRaises(HTTPException) as caught:
            await self.push("A")
        self.assertEqual(caught.exception.status_code, 429)

    async def test_a_finished_batch_has_nothing_stopped(self):
        answer = await self.push(None)
        self.assertEqual(answer["status"], "success")
        self.assertIsNone(answer["stopped"])
        self.assertEqual(len(answer["results"]), 3)


if __name__ == "__main__":
    unittest.main()
