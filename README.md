# 🏋️‍♂️ SmartForm

**SmartForm** is a mobile application that helps gym-goers improve exercise form by analyzing recorded workout videos and identifying **bad reps** (e.g. incomplete range of motion, asymmetry, poor depth).

Unlike generic fitness apps, SmartForm focuses on **objective, explainable feedback** using pose estimation and biomechanical rules — not vague “AI scores”.

---

## 🚨 Problem

Most beginners (and many intermediates) perform exercises with poor form due to:

- Lack of coaching
- No immediate feedback
- No objective way to review reps

Bad form leads to:

- Slower progress
- Increased injury risk
- Reinforcing incorrect movement patterns

---

## ✅ Solution

SmartForm allows users to:

1. Record workout videos
2. Automatically detect reps
3. Classify reps as good or bad
4. Explain *why* a rep is bad
5. Track workouts and estimated calorie burn

Feedback is generated using **pose estimation + rule-based biomechanics**, ensuring transparency and debuggability.

---

## Project Structure

```
├── backend/
│   ├── src/
│   │   ├── main.py
│   │   ├── dependencies.py
│   │   ├── supabase_client.py
│   │   ├── schemas.py
│   │   ├── analytics/
│   │   │   └── pose_detection/   # push_ups.py
│   │   └── routes/               # auth, history, profile, record, settings, workout
│   ├── models/                   # MediaPipe .task files (gitignored, see setup)
│   ├── requirements.txt
│   └── .env
└── frontend/
    ├── App.tsx
    └── src/
        ├── components/
        ├── context/
        ├── hooks/
        ├── services/             # api.ts, values.ts
        ├── navigation/
        └── screens/
            ├── auth/
            ├── history/
            ├── profile/
            ├── record/
            └── workout/
```

---

### Frontend (Mobile)

- **React Native (Expo SDK 55)**
- **TypeScript**
- `expo-image-picker` (record / pick workout videos)
- `expo-video` (playback of analyzed clips)
- `expo-secure-store` (auth token storage)
- **TanStack Query**
- Native `fetch` (see `src/services/api.ts`)

---

### Backend

- **Python**
- **FastAPI** + **Uvicorn**
- **Supabase** (auth + Postgres tables: `profile`, `history`, `workout_split`, ...)
- OpenCV uses temporary files during analysis. The backend removes those files after processing and stores annotated MP4s in private Supabase Storage and form reports in PostgreSQL.

---

### Computer Vision & Analysis

- **MediaPipe Pose**
- **NumPy**
- **OpenCV**
- **Pandas**
- **scikit-learn** (future classification layer)

---

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_KEY`
   - Backend-only secret or service role key → `SUPABASE_SERVICE_KEY`. Never include this key in Expo.
3. In **Storage → New bucket**, create `workout-videos`. Keep **Public bucket** off and restrict allowed MIME types to `video/mp4`. Check the project upload limit against the expected annotated clip size.
4. For new projects, create the [video analyses table](#video-analyses-table) in the Supabase SQL Editor before running the backend. The backend stores each recording’s summary as JSONB in `public.video_analyses`. Only the backend service role needs table access. Keep the bucket private. Files live at `<authenticated-user-id>/<analysis-id>.mp4`. Signed links last one hour. Link expiration does not delete a recording.
5. Once `public.history` exists, apply the [workout log timestamp migration](supabase/migrations/20261226000100_history_logged_at.sql) in the SQL Editor. This records the order of new workouts logged on the same day. Existing rows keep their unknown log times.
6. (Optional) Disable email confirmation under **Auth → Settings → Email** to make signup instant during development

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
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Set SUPABASE_URL, SUPABASE_KEY and SUPABASE_SERVICE_KEY in backend/.env

# Run the server
uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

API docs will be at: [http://localhost:8000/docs](http://localhost:8000/docs)

Install the [MediaPipe pose landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python) **heavy** task file and place it at:

```
backend/models/pose_landmarker_heavy.task
```

The push-up analyzer will refuse to start if this file is missing.

## Frontend Setup

```bash
cd frontend
npm install

# Start Expo in the development server
npm start
```

Once Expo starts, use one of these options in the terminal:

- Press `i` to open the iOS simulator
- Press `a` to open the Android emulator
- Press `w` to open the web app
- Scan the QR code with Expo Go to use a physical device

You can also launch a target directly:

```bash
npm run ios
npm run android
npm run web
```

Run the backend in a separate terminal before using authentication or video
analysis:

```bash
cd backend
source venv/bin/activate
uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

The first launch will prompt for camera, microphone, and photo-library
permissions (configured in `app.json` via the `expo-image-picker` plugin) —
all three are needed for recording and library uploads.

### API URL Configuration

Edit `frontend/src/services/api.ts` and set `API_BASE_URL` to match where the
backend is running:

- **Android Emulator**: `http://10.0.2.2:8000`
- **iOS Simulator**: `http://localhost:8000`
- **Physical device**: Use your computer's local IP, e.g. `http://192.168.1.x:8000`

For a physical device, make sure the phone and computer are on the same
network and start the backend with `--host 0.0.0.0`.

---

## How Form Analysis Works

1. The user picks or records a workout video in `RecordScreen` (`expo-image-picker`).
2. The clip is sent as multipart `POST /record/upload-video?exercise=push_up`.
3. The backend writes the upload to a temp file, runs the per-exercise analyzer in `backend/src/analytics/pose_detection/` (currently `push_ups.py` — MediaPipe pose landmarker + a rule-based rep state machine), and produces an annotated MP4 with skeleton overlays and per-rep `GOOD` / `BAD` verdicts.
4. The response is JSON: `{ analysis_id, video_url, summary: { good_reps, bad_reps, total_reps, reps: [...] } }`.
5. The frontend streams the annotated clip directly from the signed Supabase `video_url` using `expo-video`. Existing local clips from older versions are not migrated or removed.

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

