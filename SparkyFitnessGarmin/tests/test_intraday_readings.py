import sys
import unittest
from pathlib import Path

GARMIN_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(GARMIN_DIR))

from service import project_respiration_readings, project_spo2_readings

HOUR_1 = 1767232800000  # 2026-01-01T02:00:00Z
HOUR_2 = 1767236400000  # 2026-01-01T03:00:00Z


class IntradayReadingsTests(unittest.TestCase):
    def test_respiration_drops_missing_and_unreadable_rows(self):
        payload = {
            "respirationValuesArray": [
                [HOUR_2, 15.0],
                [HOUR_1, 14.0],
                [HOUR_1 + 120000, -1.0],
                [HOUR_1 + 240000, -2.0],
                [HOUR_1 + 360000, None],
                [None, 14.0],
                [HOUR_1],
                "not a row",
            ]
        }
        self.assertEqual(
            project_respiration_readings(payload),
            [
                {"time": "2026-01-01T02:00:00Z", "value": 14.0},
                {"time": "2026-01-01T03:00:00Z", "value": 15.0},
            ],
        )

    def test_spo2_joins_hourly_averages_and_spot_checks(self):
        payload = {
            "spO2HourlyAverages": [[HOUR_1, 95], [HOUR_2, 96], [HOUR_2 + 1000, 127]],
            "spO2SingleValues": [[HOUR_2, 98, True], [1767292200000, 97, True]],
        }
        self.assertEqual(
            project_spo2_readings(payload),
            [
                {"time": "2026-01-01T02:00:00Z", "value": 95},
                {"time": "2026-01-01T03:00:00Z", "value": 98},
                {"time": "2026-01-01T18:30:00Z", "value": 97},
            ],
        )

    def test_a_day_without_readings_is_empty(self):
        for payload in (None, [], {}, {"spO2HourlyAverages": None}):
            self.assertEqual(project_spo2_readings(payload), [])
            self.assertEqual(project_respiration_readings(payload), [])


if __name__ == "__main__":
    unittest.main()
