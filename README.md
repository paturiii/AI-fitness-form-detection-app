# SmartForm

SmartForm helps you log workouts, see your progress and review your push-up form on your phone.

## What you can do

- **Save a workout routine.** When you start it again, the app shows the weight and reps you logged last time for each exercise.
- **Find exercises faster.** Type a name or a shortcut like `RDL` for Romanian Deadlift. Suggestions include exercises from your past workouts and saved routines.
- **Track progress.** Edit past workouts, see how often you trained each month and review charts for individual exercises.
- **Review a push-up video.** Record a clip or choose one from your phone. Tap a rep in the report to replay it and read the feedback.

**Choose Push Up for video analysis.** You can log squats and deadlifts, but video feedback for those exercises is unavailable even though they appear in the recorder.

## Project structure

| Directory | Contents |
| --- | --- |
| [backend](backend/README.MD) | FastAPI routes, Supabase clients, workout analytics and MediaPipe pose analysis |
| [frontend](frontend/README.md) | Expo SDK 55, React Native, TypeScript, navigation and TanStack Query hooks |
| [supabase/migrations](supabase/migrations) | SQL changes for existing tables |

## Local development

You’ll need Python, Node.js with npm and a Supabase project. The commands below use a macOS or Linux shell.

1. Set up Supabase to store accounts, workout logs and videos.
2. Start the backend (the Python server) in one terminal.
3. Start the frontend (the mobile app) in a second terminal.

Start both terminals in the project’s top-level folder.

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Create `backend/.env`. Copy these values from your Supabase project settings into the file.
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_KEY`
   - Backend-only secret or service role key → `SUPABASE_SERVICE_KEY`. Never include this key in Expo.
3. In **Storage → New bucket**, create `workout-videos`. Keep **Public bucket** off and allow only `video/mp4` uploads. Make sure the upload limit is large enough for your videos.
4. For a new project, run the [SQL to create the workout tables](backend/README.MD#starter-schema) and the [video analyses table SQL](backend/README.MD#video-analyses-table) in the SQL Editor. For an existing project, check the tables before applying changes.
5. Once `public.history` exists, apply the [workout log timestamp migration](supabase/migrations/20261226000100_history_logged_at.sql). This lets the app tell which workout came last when you log two on the same day.
6. If signup says “no session returned,” check your email for a confirmation link, then sign in.

## Backend Setup

For video feedback, download the **Heavy** [MediaPipe pose model](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python). Create the `backend/models` folder if needed and save the file as `backend/models/pose_landmarker_heavy.task`. You can log workouts without this file.

In the first terminal, install the server packages and start the server.

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

Open [the API docs](http://localhost:8000/docs) to check that the server is running. Leave this terminal open.

## Frontend Setup

In the second terminal, install the app packages and start Expo.

```bash
cd frontend
npm ci
npm start
```

`npm start` runs Expo on localhost so only this computer can connect. Press `i` for the iOS simulator or `a` for the Android emulator. You can also run `npm start ios` or `npm run ios` to launch iOS directly.

On Macs with Xcode 27 and Expo CLI 55, the [startup script](frontend/scripts/start.cjs) opens Device Hub when the separate Simulator app is missing. Use the npm commands above to enable this compatibility fix.

To test on a phone, stop Expo with Ctrl+C and run `npm start -- --lan` from `frontend/` on a trusted network. Configure the API address below and scan the QR code with a compatible Expo Go version.

You can override the localhost default with one Expo network option. In Expo CLI 55, `npm start -- --offline` also uses the local network. Offline mode skips internet requests, but other devices on the network may still reach the server.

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

## How form analysis works

1. In **Record**, choose **Push Up**. Film one person from the right side with the phone horizontal. Keep the shoulders, wrists, hips and ankles in view.
2. Select **Analyze Form**. The server tracks joint positions and checks each rep for issues such as limited depth or hips dropping.
3. The app plays the video with lines showing the tracked joints. Each rep gets a **GOOD** or **BAD** label. Tap a rep in the report to jump to it.
4. Open a saved recording to watch it again. The playback link expires after one hour, but the video stays saved. The app can request a new link.

Older videos may have no saved report. The server then creates one from the processed video, so the new feedback may differ from the labels in the clip.

See the [recording API](backend/README.MD#recording-api) for upload and playback details.
