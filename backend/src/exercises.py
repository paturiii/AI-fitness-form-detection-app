"""Exercise names shared by autocomplete and both analytics timelines."""
from functools import lru_cache

EXERCISES = (
    "Bench Press", "Squat", "Deadlift", "Overhead Press", "Pull-Up", "Push-Up",
    "Barbell Bench Press", "Dumbbell Bench Press", "Incline Bench Press",
    "Incline Dumbbell Press", "Decline Bench Press", "Chest Press", "Chest Fly",
    "Dumbbell Fly", "Cable Fly", "Pec Deck", "Dip", "Chin-Up", "Lat Pulldown",
    "Barbell Row", "Dumbbell Row", "Bent Over Row", "Seated Cable Row",
    "Cable Row", "T-Bar Row", "Face Pull", "Shrug", "Back Extension",
    "Romanian Deadlift", "Sumo Deadlift", "Trap Bar Deadlift", "Hip Thrust",
    "Back Squat", "Front Squat", "Goblet Squat", "Hack Squat", "Split Squat",
    "Bulgarian Split Squat", "Leg Press", "Leg Extension", "Leg Curl",
    "Seated Leg Curl", "Lying Leg Curl", "Lunge", "Walking Lunge", "Step-Up",
    "Calf Raise", "Standing Calf Raise", "Seated Calf Raise", "Glute Bridge",
    "Shoulder Press", "Dumbbell Shoulder Press", "Arnold Press", "Lateral Raise",
    "Front Raise", "Reverse Fly", "Upright Row", "Bicep Curl", "Barbell Curl",
    "Dumbbell Curl", "Hammer Curl", "Preacher Curl", "Cable Curl",
    "Tricep Extension", "Tricep Pushdown", "Skull Crusher", "Plank", "Side Plank",
    "Crunch", "Sit-Up", "Leg Raise", "Hanging Leg Raise", "Russian Twist",
    "Kettlebell Swing", "Power Clean", "Clean and Jerk", "Snatch", "Burpee",
)


def key(name: str) -> str:
    return "".join(name.casefold().replace("-", " ").replace("_", " ").split())


ALIASES = {
    "rdl": "Romanian Deadlift", "ohp": "Overhead Press",
    "biceps curl": "Bicep Curl", "triceps pushdown": "Tricep Pushdown",
    "triceps extension": "Tricep Extension",
}


def _plural(name: str) -> str:
    if name.endswith("Fly"):
        return name[:-1] + "ies"
    return name + ("es" if name.endswith(("ss", "ch")) else "s")


def _words(name: str) -> list[str]:
    return name.casefold().replace("-", " ").replace("_", " ").split()


_labels = {name: name for name in EXERCISES} | ALIASES
_labels.update({_plural(name): label for name, label in _labels.items()})
EXACT_NAMES = {key(name): label for name, label in _labels.items()}
_candidates = [(_words(name), label) for name, label in _labels.items()]


def _likely_typo(word: str, expected: str) -> bool:
    # Preserve short modifiers and initials such as Log/Leg, V-Bar/T-Bar and Side/Wide.
    if len(expected) < 4 or word[0] != expected[0] or not word.isalpha():
        return False
    if abs(len(word) - len(expected)) > 1:
        return False
    i = next((i for i, (a, b) in enumerate(zip(word, expected)) if a != b),
             min(len(word), len(expected)))
    if len(word) == len(expected):
        if word[i:i + 2] == expected[i:i + 2][::-1] and word[i + 2:] == expected[i + 2:]:
            return True
        return len(expected) >= 5 and word[i + 1:] == expected[i + 1:]
    if len(expected) < 5:
        return False
    short, long = sorted((word, expected), key=len)
    return short[i:] == long[i + 1:]


@lru_cache(maxsize=2048)
def canonical_name(name: str) -> str:
    exact = EXACT_NAMES.get(key(name))
    if exact:
        return exact
    words = _words(name)
    matches = set()
    for candidate, label in _candidates:
        if len(words) != len(candidate):
            continue
        changes = [(a, b) for a, b in zip(words, candidate) if a != b]
        if len(changes) == 1 and _likely_typo(*changes[0]):
            matches.add(label)
    return matches.pop() if len(matches) == 1 else name.strip()


def exercise_names(rows: list) -> list[str]:
    names = {}
    for row in rows:
        for name in row.get("exercises") or {}:
            label = canonical_name(name)
            if label:
                names.setdefault(key(label), label)
    return list(names.values())
