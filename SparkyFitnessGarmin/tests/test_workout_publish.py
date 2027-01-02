import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from workout_origin import with_marker
from workout_publish import (
    PartlyScheduledError,
    publish_workout,
    publish_workout_on_days,
)


async def direct_call(fn, *args, **kwargs):
    return fn(*args, **kwargs)


class FakeGarmin:
    def __init__(self, workouts=None, scheduled=None):
        self.workouts = workouts or []
        self.scheduled = scheduled or []
        self.calls = []

    def get_workouts(self, start, limit, **kwargs):
        self.calls.append(("get_workouts", start))
        return self.workouts[start : start + limit]

    def get_workout_by_id(self, workout_id):
        self.calls.append(("get_workout", workout_id))
        return next(w for w in self.workouts if w["workoutId"] == workout_id)

    def get_scheduled_workouts_by_period(self, start, end):
        return self.scheduled

    def upload_workout(self, workout):
        self.calls.append(("upload", workout["workoutName"]))
        self.sent = workout
        return {"workoutId": 900}

    def update_workout(self, workout_id, workout):
        self.calls.append(("update", workout_id, workout["workoutId"]))
        return {}

    def schedule_workout(self, workout_id, day):
        self.calls.append(("schedule", workout_id, day))
        return {}


WORKOUT = {
    "workoutName": "Plan W1D1",
    "workoutSegments": [
        {
            "workoutSteps": [
                {
                    "type": "ExecutableStepDTO",
                    "stepType": {"stepTypeKey": "warmup"},
                    "endCondition": {"conditionTypeKey": "time"},
                    "endConditionValue": 300.0,
                    "targetType": {"workoutTargetTypeKey": "no.target"},
                }
            ]
        }
    ],
}


def on_garmin(workout_id, **changes):
    """This workout as an earlier send left it on Garmin."""
    return {**with_marker(WORKOUT), "workoutId": workout_id, **changes}


class PublishWorkoutTests(unittest.IsolatedAsyncioTestCase):
    async def test_new_workout_is_uploaded_and_scheduled(self):
        garmin = FakeGarmin()
        result = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        self.assertEqual(
            result,
            {
                "workout_id": 900,
                "replaced": False,
                "kept_existing": False,
                "already_scheduled": False,
                "superseded": False,
            },
        )
        self.assertIn(("upload", "Plan W1D1"), garmin.calls)
        self.assertIn(("schedule", 900, "2026-12-06"), garmin.calls)

    async def test_same_name_is_replaced_in_place_and_scheduled_once(self):
        garmin = FakeGarmin(
            workouts=[on_garmin(7)],
            scheduled=[{"workoutId": 7, "date": "2026-12-06"}],
        )
        result = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        self.assertEqual(
            result,
            {
                "workout_id": 7,
                "replaced": True,
                "kept_existing": False,
                "already_scheduled": True,
                "superseded": False,
            },
        )
        self.assertIn(("update", 7, 7), garmin.calls)
        self.assertFalse([c for c in garmin.calls if c[0] in ("upload", "schedule")])

    async def test_replaced_workout_not_on_that_day_is_scheduled(self):
        garmin = FakeGarmin(
            workouts=[on_garmin(7)],
            scheduled=[{"workoutId": 8}],
        )
        result = await publish_workout(garmin, WORKOUT, "2026-12-07", direct_call)
        self.assertTrue(result["replaced"])
        self.assertFalse(result["already_scheduled"])
        self.assertIn(("schedule", 7, "2026-12-07"), garmin.calls)

    async def test_finds_the_workout_on_a_later_page(self):
        many = [{"workoutName": f"Other {i}", "workoutId": i} for i in range(100)]
        many += [on_garmin(555)]
        garmin = FakeGarmin(workouts=many)
        result = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        self.assertEqual(result["workout_id"], 555)

    async def test_missing_workout_id_from_garmin_is_an_error(self):
        garmin = FakeGarmin()
        garmin.upload_workout = lambda workout: {}
        with self.assertRaises(ValueError):
            await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)


class SameNameTests(unittest.IsolatedAsyncioTestCase):
    async def publish(self, *workouts):
        garmin = FakeGarmin(workouts=list(workouts))
        result = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        return garmin, result

    async def test_a_workout_made_on_garmin_is_left_alone(self):
        manual = {
            "workoutName": "Plan W1D1",
            "workoutId": 7,
            "workoutSegments": [{"workoutSteps": []}],
        }
        garmin, result = await self.publish(manual)
        self.assertFalse([c for c in garmin.calls if c[0] == "update"])
        self.assertEqual(result["workout_id"], 900)
        self.assertTrue(result["kept_existing"])
        self.assertFalse(result["replaced"])

    async def test_ours_is_found_behind_one_made_on_garmin(self):
        garmin, result = await self.publish(
            {"workoutName": "Plan W1D1", "workoutId": 7}, on_garmin(8)
        )
        self.assertIn(("update", 8, 8), garmin.calls)
        self.assertEqual(result["workout_id"], 8)
        self.assertFalse([c for c in garmin.calls if c[0] == "upload"])

    async def test_an_unmarked_copy_with_the_same_steps_is_taken_over(self):
        garmin, result = await self.publish({**WORKOUT, "workoutId": 7})
        self.assertIn(("update", 7, 7), garmin.calls)
        self.assertFalse(result["kept_existing"])

    async def test_an_unmarked_copy_with_the_persons_note_is_left_alone(self):
        _garmin, result = await self.publish(
            {**WORKOUT, "workoutId": 7, "description": "My note"}
        )
        self.assertTrue(result["kept_existing"])

    async def test_ours_edited_on_garmin_is_replaced(self):
        garmin, result = await self.publish(on_garmin(7, workoutSegments=[]))
        self.assertIn(("update", 7, 7), garmin.calls)
        self.assertTrue(result["replaced"])

    async def test_the_marker_is_read_from_the_workout_when_the_list_has_none(self):
        full = on_garmin(7, workoutSegments=[])
        garmin = FakeGarmin(workouts=[{"workoutName": "Plan W1D1", "workoutId": 7}])
        garmin.get_workout_by_id = lambda _id: full
        result = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        self.assertTrue(result["replaced"])

    async def test_sending_twice_keeps_one_workout(self):
        garmin = FakeGarmin()
        await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        garmin.workouts = [{**garmin.sent, "workoutId": 900}]
        again = await publish_workout(garmin, WORKOUT, "2026-12-06", direct_call)
        self.assertEqual(again["workout_id"], 900)
        self.assertEqual(len([c for c in garmin.calls if c[0] == "upload"]), 1)


class PublishOnDaysTests(unittest.IsolatedAsyncioTestCase):
    async def test_uploads_once_and_schedules_every_day(self):
        garmin = FakeGarmin()
        result = await publish_workout_on_days(
            garmin, WORKOUT, ["2026-12-07", "2026-12-14", "2026-12-21"], direct_call
        )
        self.assertEqual(
            [c for c in garmin.calls if c[0] in ("upload", "update")],
            [("upload", "Plan W1D1")],
        )
        self.assertEqual(
            [c[2] for c in garmin.calls if c[0] == "schedule"],
            ["2026-12-07", "2026-12-14", "2026-12-21"],
        )
        self.assertEqual(result["scheduled"], ["2026-12-07", "2026-12-14", "2026-12-21"])
        self.assertFalse(result["replaced"])

    async def test_a_day_already_on_the_calendar_is_not_scheduled_again(self):
        garmin = FakeGarmin(
            workouts=[on_garmin(7)],
            scheduled=[
                {"workoutId": 7, "date": "2026-12-07"},
                {"workoutId": 7, "date": "2026-12-14"},
            ],
        )
        result = await publish_workout_on_days(
            garmin, WORKOUT, ["2026-12-07", "2026-12-14"], direct_call
        )
        self.assertEqual([c for c in garmin.calls if c[0] == "schedule"], [])
        self.assertEqual(result["scheduled"], [])
        self.assertTrue(result["replaced"])

    async def test_duplicate_input_days_are_not_scheduled_twice(self):
        garmin = FakeGarmin()
        result = await publish_workout_on_days(
            garmin,
            WORKOUT,
            ["2026-12-07", "2026-12-07", "2026-12-14", "2026-12-14"],
            direct_call,
        )
        self.assertEqual(
            [c[2] for c in garmin.calls if c[0] == "schedule"],
            ["2026-12-07", "2026-12-14"],
        )
        self.assertEqual(result["scheduled"], ["2026-12-07", "2026-12-14"])

    async def test_needs_a_day(self):
        with self.assertRaises(ValueError):
            await publish_workout_on_days(FakeGarmin(), WORKOUT, [], direct_call)


class SendOrderTests(unittest.IsolatedAsyncioTestCase):
    async def publish(self, saved_at, sent_at):
        garmin = FakeGarmin(
            workouts=[{**with_marker(WORKOUT, saved_at), "workoutId": 7}]
        )
        result = await publish_workout(
            garmin, WORKOUT, "2026-12-06", direct_call, sent_at=sent_at
        )
        return garmin, result

    async def test_a_late_retry_does_not_replace_a_newer_send(self):
        garmin, result = await self.publish(2000, 1000)
        self.assertTrue(result["superseded"])
        self.assertFalse(
            [c for c in garmin.calls if c[0] in ("upload", "update", "schedule")]
        )

    async def test_a_later_or_repeated_send_replaces_it(self):
        for sent_at in (2000, 3000, None):
            garmin, result = await self.publish(2000, sent_at)
            self.assertFalse(result["superseded"])
            self.assertIn(("update", 7, 7), garmin.calls)

    async def test_a_time_far_ahead_does_not_block_sends(self):
        now = int(time.time() * 1000)
        _, result = await self.publish(now + 3_600_000, now)
        self.assertFalse(result["superseded"])


class PartlyScheduledTests(unittest.IsolatedAsyncioTestCase):
    async def test_says_which_days_are_left(self):
        garmin = FakeGarmin()
        schedule = garmin.schedule_workout

        def fail_on_third(workout_id, day):
            if day == "2026-12-20":
                raise ValueError("no answer")
            return schedule(workout_id, day)

        garmin.schedule_workout = fail_on_third
        days = ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"]
        with self.assertRaises(PartlyScheduledError) as caught:
            await publish_workout_on_days(garmin, WORKOUT, days, direct_call)
        self.assertEqual(caught.exception.result["days"], days[:2])
        self.assertEqual(caught.exception.remaining, days[2:])

if __name__ == "__main__":
    unittest.main()
