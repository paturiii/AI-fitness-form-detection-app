"""MediaPipe video input and annotated replay shared by exercise analyzers."""
from contextlib import contextmanager
import math
import os
from pathlib import Path
from typing import Optional

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

# =========================================================
# MODEL PATH RESOLUTION
# =========================================================
# Resolve the pose-landmarker model relative to the backend root so the API
# works regardless of the process CWD. Drop the model file at
# `backend/models/pose_landmarker_heavy.task`.

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_MODEL_PATH = _BACKEND_ROOT / "models" / "pose_landmarker_heavy.task"


def _resolve_model_path(override: Optional[str] = None) -> str:
    candidate = Path(override) if override else _DEFAULT_MODEL_PATH
    if not candidate.exists():
        raise FileNotFoundError(
            f"Pose landmarker model not found at {candidate}. "
            "Download `pose_landmarker_heavy.task` from MediaPipe and place it "
            f"at {_DEFAULT_MODEL_PATH}."
        )
    return str(candidate)


def calculate_angle(a, b, c) -> int:
    """Interior angle (degrees) at point b, formed by rays b->a and b->c."""
    ax, ay = a
    bx, by = b
    cx, cy = c

    ba = (ax - bx, ay - by)
    bc = (cx - bx, cy - by)

    dot = ba[0] * bc[0] + ba[1] * bc[1]
    mag_ba = math.sqrt(ba[0] ** 2 + ba[1] ** 2)
    mag_bc = math.sqrt(bc[0] ** 2 + bc[1] ** 2)

    if mag_ba == 0 or mag_bc == 0:
        return 0

    cos_angle = max(-1.0, min(1.0, dot / (mag_ba * mag_bc)))
    return int(math.degrees(math.acos(cos_angle)))


def _label(frame, text, point, offset=(10, 0)) -> None:
    cv2.putText(
        frame,
        text,
        (point[0] + offset[0], point[1] + offset[1]),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.6,
        (255, 255, 255),
        2,
    )


@contextmanager
def pose_video(input_video_path, model_path):
    if not os.path.exists(input_video_path):
        raise FileNotFoundError(f"Input video not found: {input_video_path}")

    resolved_model = _resolve_model_path(model_path)

    base_options = python.BaseOptions(model_asset_path=resolved_model)
    options = vision.PoseLandmarkerOptions(
        base_options=base_options,
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
    )

    detector = vision.PoseLandmarker.create_from_options(options)
    cap = cv2.VideoCapture(input_video_path)
    if not cap.isOpened():
        detector.close()
        raise RuntimeError(f"Could not open video: {input_video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))


    def frames():
        idx = 0
        while True:
            success, frame = cap.read()
            if not success:
                return
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            result = detector.detect_for_video(image, round(idx * 1000 / fps))
            yield result.pose_landmarks[0] if result.pose_landmarks else None
            idx += 1

    try:
        yield fps, width, height, frames()
    finally:
        cap.release()
        detector.close()


def finish_video(input_video_path, output_video_path, fps, width, height,
                 frame_idx, reps, per_frame_overlay, draw_pose, format_stats):
    good_reps = sum(1 for r in reps if r["good"])
    summary = {
        "fps": fps,
        "frame_count": frame_idx,
        "total_reps": len(reps),
        "good_reps": good_reps,
        "bad_reps": len(reps) - good_reps,
        "reps": reps,
    }
    if not frame_idx:
        raise RuntimeError("No frames decoded")
    if output_video_path is None:
        return summary

    # Only new uploads need an annotated MP4.
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    os.makedirs(os.path.dirname(os.path.abspath(output_video_path)), exist_ok=True)
    writer = cv2.VideoWriter(output_video_path, fourcc, fps, (width, height))

    if not writer.isOpened():
        raise RuntimeError("Cannot encode annotated video")

    # Build a lookup so each frame knows what rep (if any) it belongs to.
    rep_by_frame: dict[int, dict] = {}
    for r in reps:
        for f in range(r["start_frame"], r["end_frame"] + 1):
            rep_by_frame[f] = r

    # Second pass: re-open the source video and write the annotated output
    # using the cached per-frame overlay + the now-finalized rep verdicts.
    cap = cv2.VideoCapture(input_video_path)
    try:
        idx = 0
        while True:
            success, frame = cap.read()
            if not success:
                break

            overlay = per_frame_overlay[idx] if idx < len(per_frame_overlay) else {"landmarks": None}
            h, w = frame.shape[:2]

            draw_pose(frame, overlay)

            # Bottom strip with rep verdict.
            strip = frame.copy()
            cv2.rectangle(strip, (0, h - 120), (w, h), (0, 0, 0), -1)
            cv2.addWeighted(strip, 0.55, frame, 0.45, 0, frame)

            rep = rep_by_frame.get(idx)
            if rep is not None:
                color = (0, 200, 0) if rep["good"] else (0, 0, 255)
                verdict = "GOOD" if rep["good"] else "BAD"
                cv2.putText(
                    frame,
                    f"Rep #{rep['rep_number']}  --  {verdict}",
                    (15, h - 85),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.95,
                    color,
                    2,
                )
                for i, issue in enumerate(sorted(rep["issues"])[:2]):
                    cv2.putText(
                        frame,
                        f"- {issue}",
                        (15, h - 55 + i * 24),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.55,
                        (255, 255, 255),
                        1,
                    )
                stats = format_stats(rep)
                cv2.putText(
                    frame,
                    stats,
                    (15, h - 10),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.45,
                    (200, 200, 200),
                    1,
                )
            else:
                cv2.putText(
                    frame,
                    "Between reps",
                    (15, h - 50),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.7,
                    (180, 180, 180),
                    2,
                )

            # Persistent HUD: good/bad totals so far.
            good_so_far = sum(1 for r in reps if r["end_frame"] <= idx and r["good"])
            bad_so_far = sum(1 for r in reps if r["end_frame"] <= idx and not r["good"])
            cv2.rectangle(frame, (10, 10), (340, 60), (0, 0, 0), -1)
            cv2.putText(
                frame,
                f"Good: {good_so_far}   Bad: {bad_so_far}",
                (20, 45),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.9,
                (0, 255, 0),
                2,
            )

            writer.write(frame)
            idx += 1
        if idx != frame_idx:
            raise RuntimeError("Incomplete video replay")
    finally:
        cap.release()
        writer.release()

    return summary
