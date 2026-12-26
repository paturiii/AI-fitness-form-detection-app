from fastapi import APIRouter, Depends, HTTPException
from ..exercises import ALIASES, EXACT_NAMES, EXERCISES, canonical_name, exercise_names, key
from ..schemas import WorkoutUpload, WorkoutSplitUpdate
from ..supabase_client import supabase_admin
from ..dependencies import get_current_user, get_workouts
from datetime import date, datetime, timezone
from math import isfinite
from dateutil.relativedelta import relativedelta
from ..analytics.models import analyze_performance

router = APIRouter(prefix="/workouts", tags=["workouts"])


"""
e1RM = weight * (1 + reps/30) for bodyweight bodyweight * (1 + reps/30)
volume = ∑ weight * reps * sets
"""

# Helper Functions
def analytics_start(today: date) -> str:
    return str((today - relativedelta(months=6)).replace(day=1))


def get_raw_data(user, today: date, *, all_history=False):
    rows = []
    page_size = 500
    while True:
        query = (supabase_admin.table("history")
                 .select("*" if all_history else "date, exercises")
                 .eq("user_id", user["id"])
                 .lte("date", str(today)))
        if not all_history:
            query = query.gte("date", analytics_start(today))
        page = (query.order("date", desc=True).order("id", desc=True)
                .range(len(rows), len(rows) + page_size - 1).execute().data)
        rows.extend(page)
        if len(page) < page_size:
            return rows


def get_organized_data(data, exercise):
    target = key(exercise)

    org = []
    
    for i in data:
        sets = [
            entry
            for name, details in (i.get("exercises") or {}).items()
            if key(canonical_name(name)) == target
            if isinstance(details, dict) and isinstance(details.get("sets"), list)
            for entry in details["sets"]
            if isinstance(entry, dict)
        ]
        if not sets:
            continue

        max_e1rm = 0
        total_volume = 0
        
        for s in sets:
            reps = s.get('reps', 0)
            weight = s.get('weight', 0)
            
            if weight == 0:
                e1rm = reps

            else:
                e1rm = weight * (1 + reps / 30)
            
            max_e1rm = max(max_e1rm, e1rm)
            
            total_volume += weight * reps if weight > 0 else reps
        
        org.append({
            "date": i['date'],
            "e1rm": round(max_e1rm, 1),
            "volume": round(total_volume, 1),
        })
    
    org.sort(key=lambda d: d["date"])
    return org


def log_time(row):
    value = row.get("logged_at") or row.get("created_at")
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return float("-inf")
    if not isinstance(value, datetime):
        return float("-inf")
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.timestamp()


def valid_set(entry):
    if not isinstance(entry, dict):
        return False
    reps, weight = entry.get("reps"), entry.get("weight")
    return (all(type(v) in (int, float) and isfinite(v) for v in (reps, weight))
            and reps > 0 and weight >= 0)


def last_attempts(rows, workouts):
    # Preserve the query's stable ID order when older rows have no timestamp.
    ordered = sorted(rows, key=lambda row: (row["date"], log_time(row)), reverse=True)
    attempts = {}
    for row in ordered:
        session = {}
        for name, details in (row.get("exercises") or {}).items():
            label = key(canonical_name(name))
            if not label or label in attempts or not isinstance(details, dict):
                continue
            sets = details.get("sets")
            if not isinstance(sets, list):
                continue
            for entry in sets:
                if valid_set(entry):
                    session.setdefault(label, []).append({"reps": entry["reps"], "weight": entry["weight"]})
        for label, sets in session.items():
            attempts[label] = {"date": row["date"], "sets": sets}

    # Include typed aliases and plurals even before a split is saved.
    for alias, name in EXACT_NAMES.items():
        if key(name) in attempts:
            attempts[alias] = attempts[key(name)]

    # Saved splits can also contain misspellings.
    for workout in workouts:
        for name in workout.get("exercises") or {}:
            attempt = attempts.get(key(canonical_name(name)))
            if attempt:
                attempts[key(name)] = attempt
    return attempts


# Routes
@router.get("/")
async def get_workout_list(user: dict = Depends(get_current_user), workouts: list = Depends(get_workouts)):
    return {
        "screen": "workouts",
        "message": f"Your Workout Splits",
        "workout": workouts,
    }

@router.post("/upload")
async def upload_workout(
    workout: WorkoutUpload,
    user: dict = Depends(get_current_user)):

    res = supabase_admin.table('history').insert({
        "user_id": user['id'],
        "exercises": workout.exercises,
        "muscle_group": workout.muscle_group,
        "date": workout.date
    }).execute()

    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to insert workout")
    
    return {"message": "Workout uploaded", "data": res.data}


@router.put("/update-split")
async def update_split(
    workout: WorkoutSplitUpdate,
    user: dict = Depends(get_current_user)):
    res = (
        supabase_admin.table("workout_split")
        .update({"muscle_group": workout.muscle_group, "exercises": workout.exercises})
        .eq("id", workout.id)
        .eq("user_id", user["id"])
        .execute()
    )

    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to update split")

    return {"message": "Split updated", "data": res.data}


@router.delete('/delete-split/{item_id}')
async def delete_split(item_id: str, user: dict = Depends(get_current_user)):
        res = (
            supabase_admin.table("workout_split")
            .delete()
            .eq("id", item_id)
            .eq("user_id", user["id"])
            .execute()
        )

        if not res.data:
            raise HTTPException(status_code=400, detail="Failed to delete split")
        
        return {"message": "Split deleted"}
    

@router.post("/add-split")
async def add_split(workout: WorkoutUpload, user: dict = Depends(get_current_user)):

    res = supabase_admin.table("workout_split").insert({"user_id": user['id'], "muscle_group": workout.muscle_group, 'exercises': workout.exercises}).execute()
    
    if not res.data:
        raise HTTPException(status_code=400, detail="Failed to add split")
    
    return {"message": 'Split added', 'data': res.data}


@router.get("/exercises")
def list_exercises(today: date | None = None, user: dict = Depends(get_current_user), workouts: list = Depends(get_workouts)):
    today = today or date.today()
    rows = get_raw_data(user, today, all_history=True)
    start = analytics_start(today)
    history = exercise_names([row for row in rows if row["date"] >= start])
    return {
        "history": history,
        "lastAttempts": last_attempts(rows, workouts),
        "aliases": ALIASES,
        "suggestions": list(dict.fromkeys([*exercise_names(rows), *exercise_names(workouts), *EXERCISES])),
    }


@router.get("/analytics")
async def get_exercises_analytics(exercise: str, today: date | None = None, user: dict = Depends(get_current_user)):
    exercise = canonical_name(exercise)
    res = get_raw_data(user, today or date.today())
    data = get_organized_data(res, exercise)

    analysis = analyze_performance(data)

    return { "exercise": exercise, 'timeline': data[-12:], "analysis": analysis}
    

@router.get('/analytics/monthly')
async def monthly_stats(exercise: str, today: date | None = None, user: dict = Depends(get_current_user)):
    exercise = canonical_name(exercise)
    raw = get_organized_data(get_raw_data(user, today or date.today()), exercise)

    buckets: dict[str, dict] = {}
    for entry in raw:
        month = entry["date"][:7]
        
        if month not in buckets:
            buckets[month] = {"e1rm_vals": [], "volume_vals": []}

        buckets[month]["e1rm_vals"].append(entry["e1rm"])
        buckets[month]["volume_vals"].append(entry["volume"])

    timeline = [
        {
            "date": month,
            "e1rm": round(sum(b["e1rm_vals"]) / len(b["e1rm_vals"]), 1),
            "volume": round(sum(b["volume_vals"]) / len(b["volume_vals"]), 1),
        }
        for month, b in sorted(buckets.items())
    ]

    return {"exercise": exercise, "timeline": timeline}