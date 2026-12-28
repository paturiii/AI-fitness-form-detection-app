# SmartForm

SmartForm is an Expo mobile app for logging workouts and reviewing recorded push-ups. A FastAPI backend handles authentication, workout history, analytics and video processing.

## What you can do

- Create and edit workout splits. Start a saved split to see the last sets you logged for each exercise.
- Search for exercises by name or alias. Suggestions include your history, saved splits and a built-in exercise list.
- Log reps and weights, edit past workouts and view monthly workout counts and exercise analytics.
- Record or import a push-up video, review annotated playback and tap a rep to see where a form issue occurred.

**Video analysis currently supports push-ups only.** The recorder also lists Squat and Deadlift, but the API rejects those selections. Workout logging and search support a wider range of exercises.

## Project structure

| Directory | Contents |
| --- | --- |
| [backend](backend/README.MD) | FastAPI routes, Supabase clients, workout analytics and MediaPipe pose analysis |
| [frontend](frontend/README.md) | Expo SDK 55, React Native, TypeScript, navigation and TanStack Query hooks |
| [supabase/migrations](supabase/migrations) | SQL changes for existing tables |

## Local development

Set up Supabase first. Then run the backend and frontend in separate terminals from the repository root. The commands below use a macOS or Linux shell.

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_KEY`
   - Backend-only secret or service role key → `SUPABASE_SERVICE_KEY`. Never include this key in Expo.
3. In **Storage → New bucket**, create `workout-videos`. Keep **Public bucket** off and restrict allowed MIME types to `video/mp4`. Check the project upload limit against the expected annotated clip size.
4. For a new project, run the [starter schema](backend/README.MD#starter-schema) and the [video analyses table SQL](#video-analyses-table) in the SQL Editor. For an existing project, check the tables before applying changes.
5. Once `public.history` exists, apply the [workout log timestamp migration](supabase/migrations/20261226000100_history_logged_at.sql). This orders new workouts logged on the same day. Existing rows keep their unknown log times.
6. Signup expects Supabase to return a session immediately. With email confirmation enabled, confirm the email and sign in if signup reports that no session was returned.

### Video analyses table

Run once for a new project.

```sql
create table public.video_analyses (
    id uuid primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    exercise text not null,
    summary jsonb not null check (jsonb_typeof(summary) = 'object'),
    recalculated boolean not null default false,
    created_at timestamptz not null default now()
);
create index video_analyses_user_created_idx on public.video_analyses (user_id, created_at desc);
alter table public.video_analyses enable row level security;
revoke all on public.video_analyses from public, anon, authenticated;
grant select, insert on public.video_analyses to service_role;
```

## Backend Setup

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt

# Set SUPABASE_URL, SUPABASE_KEY and SUPABASE_SERVICE_KEY in backend/.env

# Run the server
uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

API docs will be at: [http://localhost:8000/docs](http://localhost:8000/docs)

Install the [MediaPipe pose landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python) **heavy** task file and place it at:

```
backend/models/pose_landmarker_heavy.task
```

The server can start without the model. Video analysis requires it.

## Frontend Setup

```bash
cd frontend
npm ci
npm start
```

Press `i` for the iOS simulator or `a` for the Android emulator. For a physical device, configure the API address below and scan the QR code with a compatible Expo Go version.

The Record tab requests camera access when you choose **Record** and photo library access when you choose **From Library**. Camera recordings are limited to 60 seconds.

### API URL Configuration

Edit `frontend/src/services/api.ts` and set `API_BASE_URL` to match where the
backend is running:

- **Android Emulator**: `http://10.0.2.2:8000`
- **iOS Simulator**: `http://localhost:8000`
- **Physical device**: Use your computer's local IP, e.g. `http://192.168.1.x:8000`

For a physical device, make sure the phone and computer are on the same
network and start the backend with `--host 0.0.0.0`.

## Tests

Run [backend tests](backend/README.MD#tests) and [frontend checks](frontend/README.md#checks) from their respective directories.

## How Form Analysis Works

1. The user picks or records a workout video in `RecordScreen` (`expo-image-picker`).
2. The clip is sent as multipart `POST /record/upload-video?exercise=push_up`.
3. The backend writes the upload to a temp file, runs the per-exercise analyzer in `backend/src/analytics/pose_detection/` (currently `push_ups.py` — MediaPipe pose landmarker + a rule-based rep state machine), and produces an annotated MP4 with skeleton overlays and per-rep `GOOD` / `BAD` verdicts.
4. The response is JSON: `{ analysis_id, video_url, summary: { good_reps, bad_reps, total_reps, reps: [...] } }`.
5. The frontend streams the annotated clip directly from the signed Supabase `video_url` using `expo-video`. Signed links expire after one hour. The private MP4 remains at `<user-id>/<analysis-id>.mp4` in `workout-videos`.
6. Saved playback loads form details separately so the clip remains playable while the report loads. Tap a rep to jump to it. Older cloud clips without reports are analyzed once from the annotated MP4. These recalculated results may differ from the original overlay.

### `/record` API

| Method | Path                                  | Notes                                                                                       |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| `POST` | `/record/upload-video?exercise=<key>` | Multipart `video=<file>`. Bearer-authed. Currently supports `exercise=push_up`.             |
| `POST` | `/record/video/{analysis_id}/analysis` | Returns the owner’s exercise, summary and recalculated flag. Saves a report if missing. |
| `GET`  | `/record/videos?offset=0&limit=10` | Lists the signed-in user’s annotated recordings newest first. Returns IDs, upload times and the next offset. |
| `GET`  | `/record/video/{analysis_id}`         | Returns a fresh signed `{ video_url }` for the authenticated owner. Requires a bearer token. |

### Filming guidelines (push-ups)

- Film the **right side** of the body in landscape — the analyzer tracks the right-side landmarks only.
- Keep the whole body in frame from shoulder to ankle.
- Single subject per clip. Recordings from `RecordScreen` are capped at 60 seconds.
