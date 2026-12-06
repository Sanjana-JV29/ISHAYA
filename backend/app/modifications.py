import re
from dataclasses import dataclass
from uuid import uuid4

from .agent import (
    SLOTS, activity_order, alternatives, candidates, change, optimize, preserved, regenerate, selection,
)
from .budget import estimate
from .weather import planning_weather, unsuitable
from .models import Activity, ActivityPatch, Budget, Decision, Slot, TripState
from pydantic import TypeAdapter, ValidationError

BUDGET = TypeAdapter(Budget)
AMOUNT = r"(?:₹|(?:inr|rs\.?)\s*)?\s*(\d[\d,]*)"
BUDGET_COMMAND = re.compile(
    rf"(?:reduce|increase|change|set|lower|raise|adjust)\s+(?:my |the |total |trip )*budget"
    rf"(?:\s+from\s+{AMOUNT})?\s+to\s+{AMOUNT}|(?:my |new )?budget\s*(?:is|to|=|:)\s*{AMOUNT}"
)
DAY = re.compile(r"\bday\s+(\d+)\b")
UNSUPPORTED = (
    "I can change the budget, find cheaper activities, make a day more adventurous, "
    "relax the schedule, add food or cultural experiences, adjust for rain, keep the stay, or regenerate."
)


class Refused(ValueError):
    pass


@dataclass(frozen=True)
class Intent:
    command: str
    day: int | None = None
    budget: int | None = None
    keep_stay: bool = False


def parse_command(text: str, trip: TripState, day: int) -> Intent:
    text = " ".join(text.casefold().strip().rstrip(".!?").split())
    if text.startswith("please "):
        text = text[7:]
    text = text.removesuffix(" please")
    match = DAY.search(text)
    explicit_day = int(match[1]) if match else None
    if explicit_day is not None and not 1 <= explicit_day <= trip.days:
        raise Refused(f"Choose a day from 1 to {trip.days}.")
    budget_text, separator, stay_text = text.rpartition(" and ")
    keep_stay = bool(separator and re.fullmatch(r"keep (?:my |the )?(?:hotel|stay|accommodation)(?: unchanged)?", stay_text))
    if match := BUDGET_COMMAND.fullmatch(budget_text if keep_stay else text):
        amount = next(value for value in reversed(match.groups()) if value is not None)
        try:
            if not re.fullmatch(r"\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}", amount):
                raise ValueError
            budget = BUDGET.validate_python(int(amount.replace(",", "")))
            return Intent("budget", budget=budget, keep_stay=keep_stay)
        except (ValueError, ValidationError):
            raise Refused("Enter a whole-rupee budget from INR 2,000 to INR 10,000,000.") from None

    patterns = {
        "adventure": r"make (?:the trip|it|(?:day \d+)) (?:more )?adventurous",
        "relax": r"make (?:the trip|it|(?:day \d+)) (?:more )?(?:relaxed|relaxing)",
        "less_adventure": r"(?:make (?:the trip|it|day \d+) less adventurous|reduce adventure activities)",
        "food": r"add (?:more |some )?(?:local )?food(?: experiences?)?(?: (?:on|to) day \d+)?",
        "culture": r"add (?:a |one )?(?:popular |cultural )?attraction(?: (?:on|to) day \d+)?",
        "rain": r"(?:make (?:the trip|it|day \d+) (?:suitable|ready) for (?:rainy weather|rain)|adjust (?:day \d+ )?for rain)",
        "cheaper": r"(?:replace (?:the )?(?:expensive|costly) activities|(?:find|show)(?: me)? (?:cheaper|free) alternatives)",
        "stay": r"keep (?:my |the )?(?:hotel|stay|accommodation)(?: unchanged)?",
        "regen": r"(?:regenerate|replan) (?:day \d+|(?:the )?(?:whole |full )?(?:trip|itinerary)|all days)",
    }
    for command, pattern in patterns.items():
        if re.fullmatch(pattern, text):
            selected_day = (explicit_day or day) if command in ("adventure", "food", "culture") else explicit_day
            return Intent(command, selected_day)
    raise Refused(UNSUPPORTED)


def add_experience(trip: TripState, day: int, category: str) -> tuple[TripState, list[Decision]]:
    rainy = unsuitable(planning_weather(trip.dest, day))
    slots: tuple[Slot, ...] = SLOTS
    if category == "Food":
        meals = [item for item in trip.acts if item.day == day and item.cat == "Food"]
        occupied = {item.slot for item in meals}
        if len(meals) >= 3 or len(occupied) == len(SLOTS):
            raise Refused(f"Day {day} already has three food experiences.")
        slots = tuple(slot for slot in SLOTS if slot not in occupied)
    fits = [
        item for slot in slots for item in candidates(trip, day, slot, focus=category, indoor=rainy)
        if item.item.cat == category
    ]
    if fits:
        item = max(fits, key=lambda candidate: candidate.score.value).item
        new = Activity(**item.model_dump(), day=day, id=uuid4().hex)
        updated = trip.model_copy(update={"acts": [*trip.acts, new]})
        decision = selection(day, item)
        decision.saving = estimate(trip).total - estimate(updated).total
        return updated, [decision]

    for old in sorted(trip.acts, key=activity_order):
        if old.day != day or old.slot not in slots or old.cat == category or old.lock:
            continue
        options = candidates(trip, day, old.slot, replacing=old, focus=category, indoor=rainy)
        if option := next((option for option in options if option.item.cat == category), None):
            result, decision = change(trip, old, option.item, "Made room for the requested experience. " + option.item.reason)
            return result, [decision]
    raise Refused(f"No suitable {category.lower()} option could fit an available or unlocked slot on Day {day}.")


def adjust(trip: TripState, command: str, day: int | None) -> tuple[TripState, list[Decision]]:
    decisions = []
    for old in sorted(trip.acts, key=activity_order):
        if old.lock or (day is not None and old.day != day):
            continue
        rainy = unsuitable(planning_weather(trip.dest, old.day))
        options = []
        if command == "rain" and old.setting == "outdoor" and rainy:
            options = candidates(trip, old.day, old.slot, replacing=old, indoor=True)
            reason = f"Switched indoors due to {planning_weather(trip.dest, old.day).source} conditions."
        elif command == "adventure" and old.cat not in ("Adventure", "Food") and old.slot in ("M", "A"):
            options = [
                item for item in candidates(trip, old.day, old.slot, replacing=old, focus="Adventure", indoor=rainy)
                if item.item.cat == "Adventure"
            ]
            reason = "Selected an adventure activity as requested."
        elif ((command == "relax" and (old.cat == "Adventure" or old.dur > 2))
              or (command == "less_adventure" and old.cat == "Adventure")) and old.cat != "Food":
            options = [
                item for item in candidates(trip, old.day, old.slot, replacing=old, focus="Leisure", indoor=rainy)
                if item.item.cat in ("Leisure", "Nature") and item.item.dur <= min(1.5, old.dur)
            ]
            reason = "Selected a leisure or nature activity with a lighter schedule."
        if options:
            item = options[0].item
            trip, decision = change(trip, old, item, reason + " " + (item.reason or ""))
            decisions.append(decision)

    if command == "rain":
        outdoor = [
            item for item in trip.acts if item.setting == "outdoor"
            and (day is None or item.day == day) and unsuitable(planning_weather(trip.dest, item.day))
        ]
        decisions.extend(Decision(
            kind="limit", day=item.day,
            reason=f"Day {item.day}: kept {item.name} outdoors "
                   + ("because it is locked." if item.lock else "because no unused indoor option fit its slot."),
        ) for item in outdoor)
    return trip, decisions


def chat(src: TripState, text: str, day: int) -> tuple[TripState, list[Decision]]:
    return apply_intent(src, parse_command(text, src, day), day)


def apply_intent(src: TripState, intent: Intent, day: int) -> tuple[TripState, list[Decision]]:
    command, target = intent.command, intent.day
    if command == "rain":
        forecasts = [planning_weather(src.dest, number) for number in (range(1, src.days + 1) if target is None else [target])]
        if not any(weather.status in {"live", "demo"} for weather in forecasts):
            raise Refused(forecasts[0].message or "A dated forecast is unavailable for this request.")
    if intent.budget is not None:
        trip = src.model_copy(update={"keepStay": True}) if intent.keep_stay else src
        return optimize(trip, intent.budget)
    if command == "cheaper":
        updated, decisions = optimize(src, src.budget, cheaper=True)
        if updated.acts == src.acts:
            raise Refused("No lower-cost replacements were found for unlocked optional activities.")
        return updated, decisions
    if command == "regen":
        return regenerate(src, target)
    if command == "stay":
        if src.keepStay:
            raise Refused("The current accommodation tier is already protected.")
        updated = src.model_copy(update={"keepStay": True})
        return updated, preserved(updated)
    if command in ("food", "culture"):
        updated, decisions = add_experience(src, target or day, "Food" if command == "food" else "Culture")
    else:
        updated, decisions = adjust(src, command, target)
        if not any(item.kind == "replace" for item in decisions):
            reason = " ".join(item.reason for item in decisions)
            raise Refused(reason or "The itinerary already fits this request or no suitable unlocked time slots are available.")
    return updated, decisions + preserved(src)


def manual_edit(
    trip: TripState, action: str, activity_id: str, *, patch: ActivityPatch | None = None,
    replacement_name: str | None = None,
) -> tuple[TripState, list[Decision]]:
    old = next(item for item in trip.acts if item.id == activity_id)
    if old.lock and action in ("remove", "replace"):
        raise Refused("Unlock this activity before removing or replacing it.")
    if action == "replace":
        choice = next((option for option in alternatives(trip, old) if option.item.name == replacement_name), None)
        if choice is None:
            raise Refused("That alternative is no longer available for this slot. Refresh the alternatives.")
        updated, decision = change(trip, old, choice.item, "Used the alternative selected by the traveller.")
        return updated, [decision]
    if action == "remove":
        updated = trip.model_copy(update={"acts": [item for item in trip.acts if item.id != activity_id]})
        return updated, [Decision(
            kind="remove", day=old.day, previous=old.name, reason="Removed at the traveller's request.",
            saving=estimate(trip).total - estimate(updated).total,
        )]
    if action == "lock":
        updated = old.model_copy(update={"lock": not old.lock})
        label = "Locked" if updated.lock else "Unlocked"
        decision = Decision(kind="edit", day=old.day, reason=f"{label} {old.name}.")
    else:
        updates = patch.model_dump()
        if patch.name != old.name or patch.loc != old.loc:
            updates.update(coords=None, ref=None)
        updated = old.model_copy(update={
            **updates, "source": "traveller", "reason": "Updated with the traveller's own details.",
            "desc": "Traveller-edited activity.",
        })
        label = f"Updated {updated.name} with the traveller's details."
        decision = Decision(kind="edit", day=old.day, reason=label)

    result = trip.model_copy(update={"acts": [updated if item.id == activity_id else item for item in trip.acts]})
    decision.saving = estimate(trip).total - estimate(result).total
    return result, [decision]
