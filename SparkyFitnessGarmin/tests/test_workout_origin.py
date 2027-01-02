import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from service import clean_garmin_data
from strength import build_strength_workout
from workout_origin import describe_origin, same_content, with_marker
from workouts import build_running_workout


def strength(*names, weight=60):
    workout, _unmatched = build_strength_workout(
        "Push day",
        [{"name": name, "sets": [{"reps": 8, "weight_kg": weight}] * 3} for name in names],
    )
    return workout


def steps_of(workout):
    for step in workout["workoutSegments"][0]["workoutSteps"]:
        yield step
        yield from step.get("workoutSteps") or []


class OriginTests(unittest.TestCase):
    def setUp(self):
        self.sent = with_marker(strength("Barbell Bench Press", "Barbell Back Squat"))

    def test_a_sent_workout_is_recognised_and_its_line_taken_off(self):
        found = describe_origin(self.sent)
        self.assertEqual(found["sparky_origin"], "sent")
        self.assertIsNone(found["description"])

    def test_it_survives_the_cleaning_before_the_import(self):
        found = clean_garmin_data([describe_origin(self.sent)])[0]
        self.assertEqual(found["sparky_origin"], "sent")

    def test_garmins_own_way_of_writing_it_back_is_not_an_edit(self):
        back = copy.deepcopy(self.sent)
        for step in steps_of(back):
            if step.get("exerciseName") == "":
                step["exerciseName"] = None
            if step.get("weightValue"):
                step["weightValue"] = 132.277
                step["weightUnit"] = {"unitKey": "pound"}
        self.assertEqual(describe_origin(back)["sparky_origin"], "sent")

    def test_changed_exercises_are_an_edit(self):
        edited = copy.deepcopy(self.sent)
        next(s for s in steps_of(edited) if s.get("exerciseName"))[
            "exerciseName"
        ] = "SOMETHING_ELSE"
        self.assertEqual(describe_origin(edited)["sparky_origin"], "edited")

    def test_a_workout_made_on_garmin_is_untouched(self):
        manual = {"workoutName": "Mine", "description": "Sent from SparkyFitness"}
        self.assertIs(describe_origin(manual), manual)

    def test_an_existing_description_is_kept_and_marked_once(self):
        workout = build_running_workout(
            "Walk", [{"kind": "work", "seconds": 600}], "walk"
        )
        twice = with_marker(with_marker(workout))
        self.assertEqual(twice["description"].count("Sent from SparkyFitness"), 1)
        self.assertTrue(twice["description"].startswith("Walking workout"))


class SameContentTests(unittest.TestCase):
    def test_equal_in_another_weight_unit(self):
        saved = strength("Barbell Bench Press")
        for step in steps_of(saved):
            if step.get("weightValue"):
                step["weightValue"] = 132.277
                step["weightUnit"] = {"unitKey": "pound"}
        self.assertTrue(same_content(saved, strength("Barbell Bench Press")))

    def test_another_weight_is_different(self):
        self.assertFalse(
            same_content(
                strength("Barbell Bench Press", weight=80),
                strength("Barbell Bench Press"),
            )
        )

    def test_a_workout_without_steps_cannot_be_compared(self):
        self.assertFalse(same_content({"workoutName": "x"}, {"workoutName": "x"}))


if __name__ == "__main__":
    unittest.main()
