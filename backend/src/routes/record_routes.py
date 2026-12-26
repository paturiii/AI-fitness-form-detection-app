import logging
import re
import shutil
import tempfile
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from storage3.exceptions import StorageApiError

from ..analytics.pose_detection.push_ups import analyze_pushups
from ..dependencies import get_current_user
from ..supabase_client import SUPABASE_SERVICE_KEY, supabase_admin

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/record", tags=["record"])

VIDEO_BUCKET = "workout-videos"
PLAYBACK_TTL_SECONDS = 3600
_ANALYZERS = {"push_up": analyze_pushups}


def _private_bucket():
    if not SUPABASE_SERVICE_KEY:
        raise HTTPException(503, "Video storage requires SUPABASE_SERVICE_KEY")
    storage = supabase_admin.storage
    try:
        bucket = storage.get_bucket(VIDEO_BUCKET)
    except Exception as exc:
        raise HTTPException(503, "Cannot access the workout-videos bucket") from exc
    if bucket.public:
        raise HTTPException(503, "The workout-videos bucket must be private")
    return storage.from_(VIDEO_BUCKET)


def _video_path(user: dict, analysis_id: uuid.UUID) -> str:
    return f"{user['id']}/{analysis_id.hex}.mp4"


def _playback_url(bucket, path: str) -> str:
    try:
        url = bucket.create_signed_url(path, PLAYBACK_TTL_SECONDS)["signedURL"]
    except StorageApiError as exc:
        if str(exc.status) == "404":
            raise HTTPException(404, "Annotated video not found") from exc
        raise HTTPException(502, "Could not create playback link") from exc
    except Exception as exc:
        raise HTTPException(502, "Could not create playback link") from exc
    if not url:
        raise HTTPException(502, "Could not create playback link")
    return url


@router.post("/upload-video")
def upload_video(
    exercise: str = Query(..., description="Exercise key, e.g. 'push_up'"),
    video: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    analyzer = _ANALYZERS.get(exercise)
    if analyzer is None:
        raise HTTPException(400, f"Analysis for exercise '{exercise}' is not implemented yet.")

    bucket = _private_bucket()
    analysis_id = uuid.uuid4()
    path = _video_path(user, analysis_id)
    # OpenCV needs filesystem paths. Remove both files even if processing or upload fails.
    with tempfile.TemporaryDirectory(prefix="smartform-") as directory:
        suffix = Path(video.filename or "upload.mp4").suffix or ".mp4"
        source = Path(directory) / f"input{suffix}"
        output = Path(directory) / "annotated.mp4"
        with source.open("wb") as stream:
            shutil.copyfileobj(video.file, stream)

        try:
            summary = analyzer(str(source), str(output))
        except FileNotFoundError as exc:
            raise HTTPException(500, "Pose model is missing") from exc
        except Exception as exc:
            raise HTTPException(500, "Video analysis failed") from exc
        if not output.is_file() or not output.stat().st_size:
            raise HTTPException(500, "Analysis produced no video")

        try:
            with output.open("rb") as stream:
                bucket.upload(path, stream, {"content-type": "video/mp4"})
        except StorageApiError as exc:
            if str(exc.status) == "413":
                raise HTTPException(413, "Annotated video exceeds the storage limit") from exc
            raise HTTPException(502, "Could not save annotated video") from exc
        except Exception as exc:
            raise HTTPException(502, "Could not save annotated video") from exc

    # The client cannot recover the ID if this request fails after upload.
    try:
        video_url = _playback_url(bucket, path)
    except HTTPException:
        try:
            bucket.remove([path])
        except Exception:
            logger.error("Failed to remove unlinked analysis %s", analysis_id.hex)
        raise

    return {
        "analysis_id": analysis_id.hex,
        "video_url": video_url,
        "summary": summary,
    }


@router.get("/videos")
def list_recordings(
    offset: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
    user: dict = Depends(get_current_user),
):
    """List only the caller's saved analyses. Sign links on demand at playback."""
    bucket = _private_bucket()
    try:
        objects = bucket.list(str(user["id"]), {
            "limit": limit + 1,
            "offset": offset,
            "sortBy": {"column": "created_at", "order": "desc"},
        })
    except Exception as exc:
        raise HTTPException(502, "Could not load recordings") from exc

    recordings = [
        {"analysis_id": obj["name"][:-4], "created_at": obj["created_at"]}
        for obj in objects[:limit]
        if obj.get("created_at") and re.fullmatch(r"[0-9a-f]{32}\.mp4", obj["name"])
    ]
    return {
        "recordings": recordings,
        "next_offset": offset + limit if len(objects) > limit else None,
    }


@router.get("/video/{analysis_id}")
def get_annotated_video(analysis_id: uuid.UUID, user: dict = Depends(get_current_user)):
    """Renew playback access only within the authenticated user's folder."""
    return {"video_url": _playback_url(_private_bucket(), _video_path(user, analysis_id))}
