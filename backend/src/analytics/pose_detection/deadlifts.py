"""Side-view conventional deadlifts. Angles are projected into the video plane."""

import math

import cv2

from .video import _label, calculate_angle, finish_video, pose_video

# Hysteresis separates setup from standing. These are approximate 2D thresholds.
SETUP_HIP = 110
STANDING_HIP = 155
STANDING_KNEE = 145
TARGET_HIP = 165
TARGET_KNEE = 160
SIDES = ((11, 23, 25, 27, 15), (12, 24, 26, 28, 16))


def _measure(landmarks, width, height):
    if not landmarks:
        return None

    def confidence(side):
        return min(landmarks[i].visibility for i in side)

    side = max(SIDES, key=confidence)
    if confidence(side) < 0.5:
        return None
    points = [(int(landmarks[i].x * width), int(landmarks[i].y * height))
              for i in side]
    if any(not (0 <= x < width and 0 <= y < height) for x, y in points):
        return None
    shoulder, hip, knee, ankle, wrist = points
    if not (shoulder[1] < hip[1] and knee[1] < ankle[1]):
        return None
    hip_angle = calculate_angle(shoulder, hip, knee)
    knee_angle = calculate_angle(hip, knee, ankle)
    if not hip_angle or not knee_angle:
        return None
    return points, hip_angle, knee_angle


def _in_setup(points, hip, knee, lean, shin):
    _, pelvis, joint, ankle, wrist = points
    # Ratios use shin length so the same checks work at different camera distances.
    return (hip <= SETUP_HIP and 80 <= knee <= 165 and lean >= 0.5
            and pelvis[1] < joint[1]
            and joint[1] + 0.1 * shin <= wrist[1] <= ankle[1] + 0.1 * shin
            and abs(wrist[0] - ankle[0]) <= 0.55 * shin)


class _Tracker:
    def __init__(self, fps):
        self.reps = []
        self.hold = max(2, round(fps * 0.1))
        self.setup_hold = max(2, round(fps * 0.2))
        self.max_gap = round(fps * 0.2)
        self.last_seen = -1
        self.reset()

    def reset(self):
        self.setup_frames = 0
        self.top_frames = 0
        self.start = None
        self.rising = False

    def update(self, index, points, hip, knee):
        gap = index - self.last_seen - 1
        if gap > self.max_gap or (gap and self.start is None):
            self.finish()
        self.last_seen = index

        shoulder, pelvis, joint, ankle, wrist = points
        shin = math.dist(joint, ankle)
        lean = abs(shoulder[0] - pelvis[0]) / math.dist(shoulder, pelvis)
        standing = hip >= STANDING_HIP and knee >= STANDING_KNEE and lean <= 0.35
        if not standing and self.top_frames >= self.hold:
            self.finish()

        # A step, raised hand, or reaching away from the legs ends the attempt.
        if self.setup_frames and (
            math.dist(ankle, self.foot) > 0.35 * self.scale
            or abs(wrist[0] - self.foot[0]) > 0.65 * self.scale
            or wrist[1] < pelvis[1] - 0.1 * self.scale
            or shoulder[1] + 0.7 * self.arm_drop > wrist[1]
        ):
            self.finish()
            return

        setup = _in_setup(points, hip, knee, lean, shin)
        if self.start is None:
            if not setup:
                self.reset()
                return
            if not self.setup_frames or math.dist(wrist, self.grip) > 0.25 * self.scale:
                self.setup_frames = 0
                self.foot, self.grip, self.scale = ankle, wrist, shin
                self.arm_drop = wrist[1] - shoulder[1]
                self.setup_start = index
                self.min_hip, self.min_knee = hip, knee
            self.setup_frames += 1
            self.min_hip = min(self.min_hip, hip)
            self.min_knee = min(self.min_knee, knee)
            if self.setup_frames < self.setup_hold:
                return
            self.start = self.setup_start

        # Require an observed pull between the setup and lockout. A jump in
        # tracking from crouched to upright cannot produce a verdict.
        rise = (self.grip[1] - wrist[1]) / self.scale
        if not standing:
            if rise >= 0.2 and hip >= self.min_hip + 10:
                self.rising = True
            elif self.rising and setup and rise < 0.1:
                self.reset()
                return
            self.min_hip = min(self.min_hip, hip)
            self.min_knee = min(self.min_knee, knee)
            self.top_frames = 0
            return

        if not self.rising or rise < 0.45 or wrist[1] > joint[1]:
            self.finish()
            return

        # Allow a slow finish to reach full extension before scoring.
        self.top_frames += 1
        if self.top_frames == 1 or hip + knee > self.top_hip + self.top_knee:
            self.top_hip, self.top_knee = hip, knee
            self.best_frame = index
        if self.top_frames == self.hold:
            self.confirmed_frame = index

    def finish(self):
        if self.top_frames < self.hold:
            self.reset()
            return
        issues = []
        if self.top_hip < TARGET_HIP:
            issues.append("Hips remained bent at the top")
        if self.top_knee < TARGET_KNEE:
            issues.append("Knees remained bent at the top")
        self.reps.append({
            "rep_number": len(self.reps) + 1,
            "start_frame": self.start, "end_frame": max(self.best_frame, self.confirmed_frame),
            "min_hip": self.min_hip, "min_knee": self.min_knee,
            "top_hip": self.top_hip, "top_knee": self.top_knee,
            "good": not issues, "issues": issues,
        })
        self.reset()


def _draw_pose(frame, measurement):
    if measurement is None:
        return
    points, hip, knee = measurement
    for a, b in zip(points[:3], points[1:4]):
        cv2.line(frame, a, b, (255, 0, 0), 3)
    cv2.line(frame, points[0], points[4], (255, 0, 0), 3)
    for point in points:
        cv2.circle(frame, point, 6, (0, 255, 0), -1)
    _label(frame, f"Hip: {hip}", points[1])
    _label(frame, f"Knee: {knee}", points[2])


def _format_stats(rep):
    return f"At top: hip {rep['top_hip']} deg   knee {rep['top_knee']} deg"


def analyze_deadlifts(input_video_path: str, output_video_path: str | None,
                      model_path: str | None = None) -> dict:
    overlays = []
    count = 0
    with pose_video(input_video_path, model_path) as (fps, width, height, frames):
        tracker = _Tracker(fps)
        for landmarks in frames:
            measurement = _measure(landmarks, width, height)
            if measurement:
                tracker.update(count, *measurement)
            if output_video_path is not None:
                overlays.append(measurement)
            count += 1

    tracker.finish()
    return finish_video(input_video_path, output_video_path, fps, width, height,
                        count, tracker.reps, overlays, _draw_pose, _format_stats)
