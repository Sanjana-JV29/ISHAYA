from collections import Counter
from dataclasses import dataclass

from .weather import unsuitable
from .models import Category, PoolItem, Slot, TripState, Weather

INTERESTS = {
    "nature": {"Nature"},
    "food": {"Food"},
    "shopping": {"Shopping"},
    "sightseeing": {"Culture"},
    "trekking": {"Adventure", "Nature"},
    "photography": {"Nature", "Culture"},
    "local experiences": {"Food", "Culture"},
}
STYLE = {
    "Adventure": {"Adventure": 1, "Nature": 0.7},
    "Relaxation": {"Leisure": 1, "Nature": 0.8, "Adventure": 0},
    "Cultural": {"Culture": 1, "Food": 0.7},
    "Budget": {},
    "Luxury": {"Leisure": 1, "Food": 0.8},
    "Family": {"Leisure": 1, "Nature": 0.8, "Adventure": 0},
}
HOURS = {"M": 4.5, "A": 4, "E": 3}
SLOT_LABEL = {"M": "morning", "A": "afternoon", "E": "evening"}


@dataclass(frozen=True)
class Score:
    value: float
    interests: tuple[str, ...]
    style_match: bool
    cost: float
    weather: float
    duration: float
    diversity: float


def matching_interests(trip: TripState, category: Category) -> tuple[str, ...]:
    return tuple(dict.fromkeys(
        interest for interest in trip.interests
        if category in INTERESTS.get(interest.casefold(), set())
    ))


def score_activity(
    trip: TripState, item: PoolItem, slot: Slot, hours: float, weather: Weather,
    categories: Counter, *, focus: str | None = None,
) -> Score:
    interests = matching_interests(trip, item.cat)
    interest = min(1, len(interests) / 2) if interests else (0.5 if not trip.interests else 0)
    style_map = STYLE[trip.style]
    style = style_map.get(item.cat, 0.35 if style_map else 0.5)
    if focus:
        style = 1 if item.cat == focus else style
    # Compare a group activity's price to its share of the per-slot group budget.
    allowance = max(1, trip.budget / (trip.days * 3))
    cost = max(0, 1 - item.cost * trip.trav / allowance)
    suitability = {"indoor": 1, "both": 0.6, "outdoor": 0}[item.setting] if unsuitable(weather) else 1
    duration = (1 if item.slot == slot else 0.6) * (0.7 + 0.3 * (1 - item.dur / hours))
    diversity = 1 / (1 + categories[item.cat])
    value = 30 * interest + 20 * style + 15 * cost + 15 * suitability + 12 * duration + 8 * diversity
    return Score(value, interests, style >= 0.7, cost, suitability, duration, diversity)


def selection_reason(item: PoolItem, score: Score, slot: Slot, weather: Weather) -> str:
    parts = [f"Fits the {SLOT_LABEL[slot]} slot with an estimated {item.dur:g} hours"]
    if score.interests:
        parts.append("matches " + ", ".join(score.interests))
    if score.style_match:
        parts.append("fits the travel style or requested focus")
    if unsuitable(weather) and item.setting == "indoor":
        parts.append(f"offers an indoor option given {weather.source} conditions")
    if score.cost >= 0.75:
        parts.append("uses at most a quarter of the per-slot budget allowance")
    if score.diversity == 1:
        parts.append("adds a category absent from the scored itinerary")
    return ", ".join(parts) + "."
