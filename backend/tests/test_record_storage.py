import os
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

with patch.dict(os.environ, SUPABASE_URL="https://example.invalid", SUPABASE_KEY="test",
                SUPABASE_SERVICE_KEY="test"):
    from src.routes import record_routes as routes


class RecordingStorageTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(routes.router)
        self.user = {"id": str(uuid.uuid4())}
        app.dependency_overrides[routes.get_current_user] = lambda: self.user
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        admin = self.enterContext(patch.object(routes, "supabase_admin"))
        self.storage = admin.storage
        self.storage.get_bucket.return_value.public = False
        self.bucket = self.storage.from_.return_value
        self.bucket.create_signed_url.return_value = {"signedURL": "https://example.invalid/video.mp4"}
        self.analyzer = Mock(side_effect=self.analyze)
        self.enterContext(patch.dict(routes._ANALYZERS, push_up=self.analyzer))

    def analyze(self, source, output):
        self.directory = Path(source).parent
        self.assertEqual(Path(source).read_bytes(), b"original")
        Path(output).write_bytes(b"annotated")
        return {"total_reps": 1}

    def upload(self):
        return self.client.post("/record/upload-video?exercise=push_up",
                                files={"video": ("test.mov", b"original", "video/quicktime")})

    def test_private_upload_and_renewal(self):
        def capture(path, stream, options):
            self.assertEqual(stream.read(), b"annotated")
            self.assertEqual(options["content-type"], "video/mp4")

        self.bucket.upload.side_effect = capture
        response = self.upload()
        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.directory.exists())
        self.storage.from_.assert_called_once_with("workout-videos")
        data = response.json()
        self.assertEqual(data["video_url"], "https://example.invalid/video.mp4")
        clip = data["analysis_id"]
        path = f"{self.user['id']}/{clip}.mp4"
        self.assertEqual(self.bucket.upload.call_args.args[0], path)
        self.bucket.create_signed_url.assert_called_once_with(path, 3600)
        self.user["id"] = str(uuid.uuid4())
        self.client.get(f"/record/video/{clip}")
        self.bucket.create_signed_url.assert_called_with(f"{self.user['id']}/{clip}.mp4", 3600)

    def test_upload_failure_removes_temporary_files(self):
        self.bucket.upload.side_effect = OSError("offline")
        self.assertEqual(self.upload().status_code, 502)
        self.assertFalse(self.directory.exists())
        self.bucket.create_signed_url.assert_not_called()

    def test_signing_failure_removes_only_the_new_upload(self):
        self.bucket.create_signed_url.side_effect = OSError("offline")
        self.assertEqual(self.upload().status_code, 502)
        self.assertFalse(self.directory.exists())
        path = self.bucket.upload.call_args.args[0]
        self.bucket.remove.assert_called_once_with([path])

    def test_public_bucket_rejected_before_analysis(self):
        self.storage.get_bucket.return_value.public = True
        self.assertEqual(self.upload().status_code, 503)
        self.analyzer.assert_not_called()

    def test_unauthenticated_playback_rejected(self):
        self.client.app.dependency_overrides.clear()
        response = self.client.get(f"/record/video/{uuid.uuid4().hex}")
        self.assertIn(response.status_code, (401, 403))
        self.storage.from_.assert_not_called()
