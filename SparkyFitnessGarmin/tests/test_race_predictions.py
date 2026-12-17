import sys
import unittest
from pathlib import Path

GARMIN_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GARMIN_DIR))

from service import project_race_predictions


class ProjectRacePredictionsTests(unittest.TestCase):
    def test_reads_the_latest_predictions_response(self):
        payload = {
            "calendarDate": "2026-12-17",
            "time5K": 1500,
            "time10K": 3100,
            "timeHalfMarathon": 6900,
            "timeMarathon": 14800,
        }
        self.assertEqual(
            project_race_predictions(payload, "2026-12-17"),
            {
                "date": "2026-12-17",
                "race_prediction_5k": 1500,
                "race_prediction_10k": 3100,
                "race_prediction_half_marathon": 6900,
                "race_prediction_marathon": 14800,
            },
        )

    def test_still_reads_the_older_prediction_list(self):
        payload = {
            "racePredictionList": [
                {"raceType": "FIVE_K", "predictedTime": 1490},
                {"raceType": "MARATHON", "predictedTime": 14700},
                {"raceType": "OTHER", "predictedTime": 1},
            ]
        }
        self.assertEqual(
            project_race_predictions(payload, "2026-12-17"),
            {
                "date": "2026-12-17",
                "race_prediction_5k": 1490,
                "race_prediction_marathon": 14700,
            },
        )

    def test_skips_a_day_without_any_prediction(self):
        self.assertIsNone(project_race_predictions({}, "2026-12-17"))
        self.assertIsNone(project_race_predictions(None, "2026-12-17"))
        self.assertIsNone(
            project_race_predictions({"time5K": None, "time10K": 0}, "2026-12-17")
        )


if __name__ == "__main__":
    unittest.main()
