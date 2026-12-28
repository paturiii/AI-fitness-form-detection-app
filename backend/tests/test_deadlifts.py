import tempfile
import cv2
import numpy as np
import unittest
from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import patch

from src.analytics.pose_detection import deadlifts


def pose(shoulder, hip, knee, ankle, wrist, side=0):
    landmarks = [SimpleNamespace(visibility=0)] * 33
    for idx, (x, y) in zip(deadlifts.SIDES[side], (shoulder, hip, knee, ankle, wrist)):
        landmarks[idx] = SimpleNamespace(x=x / 400, y=y / 400, visibility=1)
    return landmarks


BOTTOM = pose((195, 120), (100, 170), (170, 250), (160, 350), (175, 305))
PULL = pose((188, 80), (125, 160), (175, 250), (160, 350), (175, 245))
TOP = pose((160, 50), (160, 150), (160, 250), (160, 350), (175, 205), side=1)
BENT = pose((160, 50), (160, 150), (180, 250), (160, 350), (175, 205))
LIFT = [BOTTOM] * 7 + [PULL] * 3


class DeadliftTests(unittest.TestCase):
    def analyze(self, frames):
        video = nullcontext((30, 400, 400, frames))
        with patch.object(deadlifts, "pose_video", return_value=video):
            return deadlifts.analyze_deadlifts("source.mp4", None)

    def test_multiple_reps_and_terminal_setup(self):
        report = self.analyze([TOP]*5 + LIFT + [TOP]*15 +
                              LIFT + [BENT]*5 + [BOTTOM]*6)
        self.assertEqual(report["total_reps"], 2)
        self.assertEqual(report["good_reps"], 1)
        self.assertEqual(report["bad_reps"], 1)
        first, second = report["reps"]
        self.assertEqual((first["start_frame"], first["end_frame"]), (5, 17))
        self.assertEqual(first["top_hip"], 180)
        self.assertIn("Knees remained bent at the top", second["issues"])

    def test_slow_finish_and_brief_occlusion(self):
        report = self.analyze(LIFT + [None]*3 + [BENT]*6 + [TOP]*5)
        self.assertEqual(report["good_reps"], 1)
        self.assertEqual(report["reps"][0]["end_frame"], 19)

    def test_missing_pose_jitter_and_interrupted_lifts(self):
        for frames in ([None]*10, [BOTTOM] + [TOP]*8, LIFT + [TOP],
                       LIFT + [None]*20 + [TOP]*5):
            self.assertEqual(self.analyze(frames)["total_reps"], 0)

    def test_no_verdict_without_ready_position(self):
        hands_high = pose((195, 120), (100, 170), (170, 250), (160, 350), (185, 215))
        reaching = pose((195, 120), (100, 170), (170, 250), (160, 350), (265, 305))
        squat = pose((195, 120), (100, 260), (170, 250), (160, 350), (175, 305))
        hidden = BOTTOM.copy()
        hidden[15] = SimpleNamespace(visibility=0)
        for setup in ([TOP]*20, [hands_high]*10, [reaching]*10, [squat]*10,
                      [hidden]*10, [BOTTOM]*4, [BOTTOM]*3 + [None] + [BOTTOM]*3):
            for end in (TOP, BENT):
                result = self.analyze(setup + [PULL]*3 + [end]*8)
                self.assertEqual(result["reps"], [])

    def test_abandoned_setup_requires_fresh_start(self):
        step = pose((188, 80), (125, 160), (175, 250), (230, 350), (175, 245))
        release = pose((188, 80), (125, 160), (175, 250), (160, 350), (280, 240))
        for interruption in ([step], [release], [None]*10, [BOTTOM]*2):
            frames = LIFT + interruption + [PULL]*3 + [TOP]*5
            self.assertEqual(self.analyze(frames)["total_reps"], 0)
            report = self.analyze(frames + LIFT + [TOP]*5)
            self.assertEqual(report["total_reps"], 1)
            self.assertEqual(report["reps"][0]["start_frame"], len(frames))

    def test_hand_lifted_without_torso_resets_setup(self):
        released = pose((195, 120), (100, 170), (170, 250), (160, 350), (175, 210))
        frames = [BOTTOM]*8 + [released]*4 + [PULL]*4 + [BENT]*8
        self.assertEqual(self.analyze(frames)["reps"], [])

    def test_setup_to_standing_without_observed_pull(self):
        self.assertEqual(self.analyze([BOTTOM]*10 + [TOP]*10)["total_reps"], 0)

    def test_annotated_replay(self):
        frames = LIFT + [TOP] * 5
        with tempfile.TemporaryDirectory() as directory:
            source = f"{directory}/source.mp4"
            output = f"{directory}/output.mp4"
            writer = cv2.VideoWriter(source, cv2.VideoWriter_fourcc(*"mp4v"), 30, (400, 400))
            try:
                for _ in frames:
                    writer.write(np.zeros((400, 400, 3), dtype=np.uint8))
            finally:
                writer.release()
            video = nullcontext((30, 400, 400, frames))
            with patch.object(deadlifts, "pose_video", return_value=video):
                report = deadlifts.analyze_deadlifts(source, output)
            self.assertEqual(report, self.analyze(frames))
            replay = cv2.VideoCapture(output)
            try:
                for _ in frames:
                    ok, frame = replay.read()
                    self.assertTrue(ok)
                    self.assertGreater(frame[80:270].max(), 100)
                self.assertFalse(replay.read()[0])
            finally:
                replay.release()
