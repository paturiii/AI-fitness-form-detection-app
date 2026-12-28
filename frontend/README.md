# SmartForm mobile app

Follow the [frontend setup](../README.md#frontend-setup) and [API URL instructions](../README.md#api-url-configuration) before signing in. The app starts with the iOS simulator address. If you use a phone or Android emulator, change the address so the app can reach the server.

## Navigation

[App.tsx](App.tsx) starts the app. [RootNavigator](src/navigation/RootNavigator.tsx) uses [AuthContext](src/context/AuthContext.tsx) to choose between the [login and signup flow](src/navigation/AuthStack.tsx) and [four signed-in tabs](src/navigation/AppTabs.tsx).

| Tab | Screens and actions |
| --- | --- |
| [Profile](src/screens/profile/ProfileStack.tsx) | Review monthly workout counts and open exercise analytics. |
| [History](src/screens/history/HistoryScreenStack.tsx) | Browse past workouts and edit or delete entries. |
| [Workout](src/screens/workout/WorkoutStack.tsx) | Save workout routines (splits) and see your previous weights and reps when you start one. |
| [Record](src/screens/record/RecordStack.tsx) | Record or import a push-up video, review feedback and replay saved clips. |

## Shared code

- [api.ts](src/services/api.ts) defines the backend address, stores tokens with Expo SecureStore and handles session refresh.
- [useExerciseOptions](src/hooks/useExerciseOptions.ts) loads exercise names, shortcuts and the last sets you logged. [ExerciseSearch](src/components/ExerciseSearch.tsx) uses [exerciseSearch.ts](src/services/exerciseSearch.ts) to match names and common spelling variations.
- [WorkoutForm](src/components/WorkoutForm.tsx), [ExerciseCard](src/components/ExerciseCard.tsx) and [useWorkoutForm](src/hooks/useWorkoutForm.ts) manage exercise names, sets, weights and reps.
- [RecordScreen](src/screens/record/RecordScreen.tsx) handles capture, library selection and upload. [PreviousRecordings](src/screens/record/PreviousRecordings.tsx) lists saved clips. [PreviewRecording](src/screens/record/PreviewRecording.tsx) loads playback and report data separately.
- [FormDetails](src/screens/record/FormDetails.tsx) shows rep counts, timestamps, measurements and issues. Tap a rep during playback to jump to its start.

## Checks

After installing dependencies, run these commands from `frontend/`. The tests import TypeScript directly and have been checked with Node.js 24.

```bash
npx tsc --noEmit
node --test tests/*.mjs
```
