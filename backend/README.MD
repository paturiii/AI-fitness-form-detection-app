# SmartForm backend

Follow the [project setup](../README.md#local-development) for Supabase, the MediaPipe model and Uvicorn. Once the server is running, open [FastAPI docs](http://localhost:8000/docs) for request and response schemas. `GET /` returns the health status.

## Source guide

| Path | Responsibility |
| --- | --- |
| [src/main.py](src/main.py) | Creates the app and registers routers |
| [src/supabase_client.py](src/supabase_client.py) | Reads backend environment variables and initializes Supabase clients |
| [src/dependencies.py](src/dependencies.py) | Validates bearer tokens and loads user data, history and splits |
| [src/schemas.py](src/schemas.py) | Defines request and response models |
| [src/exercises.py](src/exercises.py) | Defines common exercise names, aliases and name matching |
| [src/analytics/models.py](src/analytics/models.py) | Calculates exercise performance metrics |
| [src/analytics/pose_detection/push_ups.py](src/analytics/pose_detection/push_ups.py) | Tracks right-side landmarks, scores reps and renders annotated videos |

## Routes

Use the access token as `Authorization: Bearer <token>` for authenticated requests.

| Router | Endpoints |
| --- | --- |
| [Auth](src/routes/auth_routes.py) | POST `/auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout` and GET `/auth/me` |
| [History](src/routes/history_routes.py) | GET `/history/` with offset and limit, PUT or DELETE `/history/{entry_id}` |
| [Workouts](src/routes/workout_routes.py) | POST `/workouts/upload` logs a workout. GET `/workouts/` lists splits. POST `/workouts/add-split`, PUT `/workouts/update-split` and DELETE `/workouts/delete-split/{item_id}` manage splits. |
| [Exercise data](src/routes/workout_routes.py) | GET `/workouts/exercises`, `/workouts/analytics` and `/workouts/analytics/monthly` |
| [Profile](src/routes/profile_routes.py) | GET `/profile/` and `/profile/monthly-count` |
| [Settings](src/routes/settings_routes.py) | GET `/settings/` |
| [Recordings](src/routes/record_routes.py) | [Upload, list, playback and saved report endpoints](#recording-api) |

## Starter schema

This SQL creates the tables the server reads and writes. It is based on the current code and intended for a **new** Supabase project. Run it once in the SQL Editor. Existing deployments may have additional fields or policies. The API uses the backend service key for these tables.

```sql
begin;

create table public.profile (
    id uuid primary key references auth.users(id) on delete cascade,
    first_name text
);

create table public.workout_split (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    muscle_group text not null,
    exercises jsonb not null
);

create table public.history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    date date not null,
    muscle_group text not null,
    exercises jsonb not null
);

alter table public.profile enable row level security;
alter table public.workout_split enable row level security;
alter table public.history enable row level security;
revoke all on public.profile, public.workout_split, public.history from public, anon, authenticated;
grant select on public.profile to service_role;
grant select, insert, update, delete on public.workout_split, public.history to service_role;

commit;
```

Next, create the [video analyses table](#video-analyses-table) and apply the [history timestamp migration](../supabase/migrations/20261226000100_history_logged_at.sql). The migration adds `logged_at` to distinguish workouts entered on the same date. Signup creates an Auth user. The profile lookup tolerates a missing profile row.

Both splits and workout logs store exercises by name. For example, a logged workout can contain this `exercises` value.

```json
{
  "Bench Press": {
    "sets": [{"reps": 8, "weight": 40}, {"reps": 6, "weight": 45}]
  }
}
```

### Video analyses table

Run this once to store each recording’s feedback separately from the video.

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

## Recording API

Sign in first and send your access token with each request.

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/record/upload-video?exercise=push_up` | Send the file in a multipart field named `video`. The response includes `analysis_id`, `video_url` and a `summary` with counts and individual reps. |
| GET | `/record/videos?offset=0&limit=10` | List your saved recordings, newest first. Use the next offset to fetch more. |
| GET | `/record/video/{analysis_id}` | Get a playback link valid for one hour. |
| POST | `/record/video/{analysis_id}/analysis` | Load the saved report. If missing, the server creates it from the processed video and sets `recalculated` to true. |

The server removes temporary files after processing. It saves the processed MP4 in the private `workout-videos` bucket at `<user-id>/<analysis-id>.mp4`.

## Tests

From `backend/` with the virtual environment activated, run the test suite.

```bash
python -m unittest discover -s tests
```
