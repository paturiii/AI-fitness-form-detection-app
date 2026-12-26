import os
from datetime import date
import unittest
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

with patch.dict(os.environ, SUPABASE_URL="https://example.invalid", SUPABASE_KEY="test",
                SUPABASE_SERVICE_KEY="test"):
    from src.routes import workout_routes as routes


class ExerciseSearchTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(routes.router)
        app.dependency_overrides[routes.get_current_user] = lambda: {"id": "user"}
        app.dependency_overrides[routes.get_workouts] = lambda: [{"exercises": {"Split Move": {}}}]
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        one_set = {"sets": [{"weight": 100, "reps": 3}]}
        self.rows = [
            {"date": "2026-01-01", "exercises": {
                "Bench Press": one_set, "Benhc Press": one_set, "Incline Bench Press": one_set,
            }},
            {"date": "2026-01-08", "exercises": {
                "BENCH_press": one_set, "My Custom Move": one_set, "Push-Ups": one_set,
            }},
        ]
        self.raw = self.enterContext(patch.object(routes, "get_raw_data", return_value=self.rows[::-1]))

    def test_options(self):
        data = self.client.get("/workouts/exercises?today=2026-01-08").json()
        self.raw.assert_called_once_with({"id": "user"}, date(2026, 1, 8), all_history=True)
        self.assertEqual(data["history"], [
            "Bench Press", "My Custom Move", "Push-Up", "Incline Bench Press",
        ])
        self.assertIn("Split Move", data["suggestions"])
        self.assertIn("Deadlift", data["suggestions"])

    def test_typo_in_query_and_history_combines_sets_but_excludes_incline(self):
        for suffix, volumes in [("", [600, 300]), ("/monthly", [450])]:
            data = self.client.get("/workouts/analytics" + suffix,
                                   params={"exercise": "Bnch Press"}).json()
            self.assertEqual(data["exercise"], "Bench Press")
            self.assertEqual([row["volume"] for row in data["timeline"]], volumes)
            self.assertEqual(data["timeline"][0]["e1rm"], 110)

    def test_custom_and_plural_names(self):
        for query in ["my-custom_move", "pushup", "incline bench press"]:
            data = self.client.get("/workouts/analytics", params={"exercise": query}).json()
            self.assertEqual(len(data["timeline"]), 1)
            self.assertEqual(data["timeline"][0]["volume"], 300)

    def test_ambiguous_typo_does_not_pick_back_or_hack_squat(self):
        self.assertEqual(routes.canonical_name("Ack Squat"), "Ack Squat")
        self.assertEqual(routes.canonical_name("Hack Squat"), "Hack Squat")
        self.assertEqual(routes.canonical_name("Back Squat"), "Back Squat")

    def test_no_partial_merge(self):
        for query in ["press", "Bench Press 2", "Decline Bench Press", "Pull-Up"]:
            data = self.client.get("/workouts/analytics", params={"exercise": query}).json()
            self.assertEqual(data["timeline"], [])

    def test_distinct_exercises_keep_their_names(self):
        for name in ["Log Press", "V-Bar Row", "Bar Row", "V-Squat", "Wide Plank",
                     "Slide Plank", "L-Pull-Up", "L-Sit-Up", "L-Chin-Up"]:
            self.assertEqual(routes.canonical_name(name), name)

    def test_plural_and_typo_variants(self):
        for name, expected in {
            "Leg Presses": "Leg Press", "Overhead Presses": "Overhead Press",
            "Chest Flies": "Chest Fly", "Snatches": "Snatch", "Squatts": "Squat",
            "Dumbell Curls": "Dumbbell Curl", "Bicep Cruls": "Bicep Curl",
            "Lat Pulldwons": "Lat Pulldown", "Deadlfits": "Deadlift",
        }.items():
            self.assertEqual(routes.canonical_name(name), expected)

    def test_old_exercises_only_suggested_when_logging(self):
        self.raw.return_value.append({"date": "2020-01-01", "exercises": {"Old Move": {}}})
        data = self.client.get("/workouts/exercises?today=2026-01-08").json()
        self.assertIn("Old Move", data["suggestions"])
        self.assertNotIn("Old Move", data["history"])

    def test_missing_sets_do_not_hide_valid_data(self):
        for details in [None, {}, {"sets": None}]:
            self.rows[0]["exercises"]["Benhc Press"] = details
            data = self.client.get("/workouts/analytics?exercise=Bench%20Press").json()
            self.assertEqual([row["volume"] for row in data["timeline"]], [300, 300])


class HistoryPaginationTests(unittest.TestCase):
    @patch.object(routes, "supabase_admin")
    def test_pages_and_local_date(self, admin):
        query = admin.table.return_value.select.return_value.eq.return_value
        for method in ("gte", "lte", "order", "range"):
            getattr(query, method).return_value = query
        query.execute.side_effect = [Mock(data=[{}] * 500), Mock(data=[{}])]
        rows = routes.get_raw_data({"id": "user"}, date(2026, 2, 1))
        self.assertEqual(len(rows), 501)
        query.range.assert_called_with(500, 999)
        query.lte.assert_called_with("date", "2026-02-01")
