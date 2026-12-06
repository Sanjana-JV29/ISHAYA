from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

from .budget import STAYS, estimate, minimum_expense
from .destinations import canonical_destination, pool_for, transport_estimate
from .weather import planning_weather, unsuitable
from .models import Activity, Alternative, Decision, PoolItem, Slot, Summary, Trip, TripRequest, TripState
from .scoring import HOURS, SLOT_LABEL, Score, matching_interests, score_activity, selection_reason

SLOTS: tuple[Slot, ...] = ("M", "A", "E")


@dataclass(frozen=True)
class Candidate:
    item: PoolItem
    score: Score


def activity_order(item: Activity):
    return item.day, SLOTS.index(item.slot)


def preferred_tier(request: TripRequest) -> int:
    if request.style in ("Budget", "Luxury"):
        return 0 if request.style == "Budget" else 2
    return STAYS.index(request.stay)


def candidates(
    trip: TripState, day: int, slot: Slot, *, replacing: Activity | None = None,
    exclude: str | None = None, indoor: bool = False, focus: str | None = None,
    allow_repeats: bool = False,
) -> list[Candidate]:
    others = [item for item in trip.acts if replacing is None or item.id != replacing.id]
    used = {item.name.casefold() for item in others}
    categories = Counter(item.cat for item in others)
    hours = HOURS[slot] - sum(item.dur for item in others if item.day == day and item.slot == slot)
    weather = planning_weather(trip.dest, day)
    ranked = []
    for item in pool_for(trip.dest):
        if item.name == exclude or (replacing is not None and item.name == replacing.name):
            continue
        if item.dur > hours + 1e-9 or (indoor and item.setting != "indoor"):
            continue
        if item.name.casefold() in used and not allow_repeats:
            continue
        score = score_activity(trip, item, slot, hours, weather, categories, focus=focus)
        reason = selection_reason(item, score, slot, weather)
        ranked.append(Candidate(item.model_copy(update={"reason": reason, "slot": slot}), score))
    return sorted(ranked, key=lambda candidate: (
        -round(candidate.score.value, 8), candidate.item.source != "curated",
        candidate.item.cost, candidate.item.name.casefold(),
    ))


def replace(trip: TripState, old: Activity, item: PoolItem) -> TripState:
    replacement = Activity(**item.model_dump(exclude={"slot"}), day=old.day, slot=old.slot, id=old.id)
    return trip.model_copy(update={
        "acts": [replacement if activity.id == old.id else activity for activity in trip.acts],
    })


def selection(day: int, item: PoolItem, reason: str | None = None) -> Decision:
    return Decision(kind="select", day=day, selected=item.name, reason=reason or item.reason or item.desc)


def change(trip: TripState, old: Activity, item: PoolItem, reason: str) -> tuple[TripState, Decision]:
    updated = replace(trip, old, item)
    return updated, Decision(
        kind="replace", day=old.day, previous=old.name, selected=item.name, reason=reason,
        saving=estimate(trip).total - estimate(updated).total,
    )


def fill(
    trip: TripState, days: list[int], previous: dict[tuple[int, Slot], Activity] | None = None,
) -> tuple[TripState, list[Decision]]:
    decisions = []
    for day in days:
        rainy = unsuitable(planning_weather(trip.dest, day))
        for slot in SLOTS:
            if any(item.day == day and item.slot == slot for item in trip.acts):
                continue
            old = (previous or {}).get((day, slot))
            # Prefer a new unique selection. If needed, widen the weather filter before repeating.
            options = candidates(trip, day, slot, exclude=old.name if old else None, indoor=rainy)
            if not options and old:
                options = candidates(trip, day, slot, indoor=rainy)
            if not options:
                options = candidates(trip, day, slot)
            if not options:
                options = candidates(trip, day, slot, indoor=rainy, allow_repeats=True)
            if options:
                item = options[0].item
                trip.acts.append(Activity(**item.model_dump(), day=day, id=uuid4().hex))
                decisions.append(selection(day, item))
    return trip, decisions


def preserved(trip: TripState) -> list[Decision]:
    decisions = []
    locks = sum(item.lock for item in trip.acts)
    if locks:
        decisions.append(Decision(kind="preserve", reason=f"Kept all {locks} locked activities."))
    if trip.keepStay:
        decisions.append(Decision(
            kind="preserve", reason=f"Kept the {STAYS[trip.tier].lower()} accommodation tier.",
        ))
    return decisions


def shortfall_decision(trip: TripState) -> Decision | None:
    expense = estimate(trip)
    if expense.rem >= 0:
        return None
    minimum = minimum_expense(trip)
    reason = f"The itinerary is estimated to exceed the budget by INR {-expense.rem:,}."
    if minimum > trip.budget:
        reason += (
            f" The estimated minimum with transport, stay, meals, local costs and locked activities "
            f"is INR {minimum:,}, which exceeds the budget by INR {minimum - trip.budget:,}."
        )
    return Decision(kind="shortfall", reason=reason)


def decision_line(decision: Decision) -> str:
    prefix = f"Day {decision.day}: " if decision.day else ""
    if decision.kind == "replace":
        text = f"{prefix}Replaced {decision.previous} with {decision.selected}. {decision.reason}"
    elif decision.kind == "select":
        text = f"{prefix}Selected {decision.selected}. {decision.reason}"
    elif decision.kind == "remove":
        text = f"{prefix}Removed {decision.previous}. {decision.reason}"
    else:
        text = decision.reason
    if decision.saving:
        if decision.saving > 0:
            text += f" Estimated group savings: INR {decision.saving:,}."
        else:
            text += f" Estimated additional group cost: INR {-decision.saving:,}."
    return text


def summarize(trip: TripState, before: int, decisions: list[Decision]) -> Summary:
    expense = estimate(trip)
    return Summary(
        lines=[decision_line(item) for item in decisions] or ["No itinerary changes were needed."],
        before=before, after=expense.total, decisions=decisions,
        shortfall=max(0, -expense.rem), minimum=minimum_expense(trip),
    )


def present(state: TripState, decisions: list[Decision] | None = None) -> Trip:
    expense = estimate(state)
    weather = [planning_weather(state.dest, day) for day in range(1, state.days + 1)]
    matches = sum(bool(matching_interests(state, item.cat)) for item in state.acts)
    top = max(expense.c, key=expense.c.__getitem__)
    rainy_days = [item.day for item in weather if unsuitable(item)]
    outdoor = sum(item.setting == "outdoor" and item.day in rainy_days for item in state.acts)
    insights = [
        f"{matches} of {len(state.acts)} activities match the selected interests "
        f"({', '.join(state.interests) or 'none selected'}). Travel style is {state.style.lower()}.",
        f"{top} is the largest estimated expense at INR {expense.c[top]:,} "
        f"of INR {expense.total:,} against a budget of INR {state.budget:,}.",
    ]
    if state.date:
        start = date.fromisoformat(state.date)
        try:
            end = start + timedelta(days=state.days - 1)
            insights.append(f"Travel dates are {start.isoformat()} through {end.isoformat()}.")
        except OverflowError:
            insights.append(f"Travel starts on {start.isoformat()}.")
    if rainy_days:
        days = ", ".join(str(day) for day in rainy_days)
        label = "Sample weather" if any(item.sample for item in weather) else "Open-Meteo forecast"
        insights.append(f"{label} indicates precipitation on day {days}. Outdoor activities affected: {outdoor}.")
    for item in state.acts:
        if item.lock and item.setting == "outdoor" and item.day in rainy_days:
            insights.append(f"Day {item.day}: check conditions for locked activity {item.name}.")
    insights.extend(item.reason for item in preserved(state))
    if (shortfall := shortfall_decision(state)) is not None:
        insights.append(shortfall.reason)
    if decisions:
        state = state.model_copy(update={
            "decisions": (state.decisions + decisions)[-50:],
            "dec": (state.dec + [decision_line(item) for item in decisions if item.kind != "select"])[-50:],
        })
    insights.extend(state.dec[-4:])
    data = state.model_dump(by_alias=True, exclude={"expense", "insights", "weather"})
    data["acts"] = sorted(state.acts, key=activity_order)
    return Trip(**data, expense=expense, insights=list(dict.fromkeys(insights)), weather=weather)


def generate(request: TripRequest) -> Trip:
    destination = canonical_destination(request.dest)
    transport, transport_reason = transport_estimate(request.from_city, destination)
    data = request.model_dump(by_alias=True)
    data["dest"] = destination
    trip = TripState(
        **data, id=uuid4().hex, name=f"{request.days}-day {destination[:180]} {request.style.lower()} trip",
        tier=preferred_tier(request), tr=transport, orig=request.budget, acts=[],
        created=datetime.now(timezone.utc).isoformat(),
    )
    trip, selections = fill(trip, list(range(1, trip.days + 1)))
    trip, decisions = optimize(trip, request.budget)
    return present(trip, [Decision(kind="budget", reason=transport_reason), *selections, *decisions])


def regenerate(src: TripState, day: int | None) -> tuple[TripState, list[Decision]]:
    days = [day] if day is not None else list(range(1, src.days + 1))
    previous = {(item.day, item.slot): item for item in sorted(src.acts, key=activity_order) if not item.lock}
    trip = src.model_copy(update={
        "acts": [item for item in src.acts if item.day not in days or item.lock],
    })
    trip, decisions = fill(trip, days, previous)
    return trip, decisions + preserved(src)


def alternatives(trip: TripState, old: Activity) -> list[Alternative]:
    before = estimate(trip).total
    weather = planning_weather(trip.dest, old.day)
    indoor = old.setting == "outdoor" and unsuitable(weather)
    options = candidates(trip, old.day, old.slot, replacing=old, indoor=indoor)
    ranked = [
        Alternative(item=option.item, saving=before - estimate(replace(trip, old, option.item)).total,
                    reason=option.item.reason or option.item.desc)
        for option in options
    ]
    return sorted(ranked, key=lambda option: -option.saving)[:3]


@dataclass
class BudgetMove:
    trip: TripState
    decision: Decision
    priority: float


def affinity(trip: TripState, item: PoolItem, day: int, slot: Slot) -> float:
    result = score_activity(trip, item, slot, max(item.dur, HOURS[slot]), planning_weather(trip.dest, day), Counter())
    # Use the same relative preference weights as ranking, independent of price.
    return result.value - 15 * result.cost - 8 * result.diversity


def savings_moves(trip: TripState, *, change_stay: bool) -> list[BudgetMove]:
    moves = []
    before = estimate(trip).total
    expensive = sorted((item for item in trip.acts if item.cost and not item.lock and item.cat != "Food"),
                       key=lambda item: (-item.cost, *activity_order(item)))
    for old in expensive:
        old_score = affinity(trip, old, old.day, old.slot)
        rainy = unsuitable(planning_weather(trip.dest, old.day))
        for option in candidates(trip, old.day, old.slot, replacing=old, indoor=rainy and old.setting == "indoor"):
            item = option.item
            if item.cat == "Food" or item.cost >= old.cost:
                continue
            loss = max(0, old_score - affinity(trip, item, old.day, old.slot))
            updated, decision = change(trip, old, item, "This option lowered group costs. " + (item.reason or ""))
            moves.append(BudgetMove(updated, decision, (5 + loss) / decision.saving))
    if change_stay and trip.tier and not trip.keepStay:
        cheaper = trip.model_copy(update={"tier": trip.tier - 1})
        saving = before - estimate(cheaper).total
        decision = Decision(
            kind="stay", previous=STAYS[trip.tier], selected=STAYS[cheaper.tier], saving=saving,
            reason=f"Lowered accommodation to {STAYS[cheaper.tier].lower()} to reduce the group estimate.",
        )
        moves.append(BudgetMove(cheaper, decision, 48 / saving))
    return moves


def room_for_upgrades(trip: TripState) -> tuple[TripState, list[Decision]]:
    decisions = []
    desired_tier = preferred_tier(trip)
    while trip.tier < desired_tier and not trip.keepStay:
        upgraded = trip.model_copy(update={"tier": trip.tier + 1})
        if estimate(upgraded).total > trip.budget:
            break
        decisions.append(Decision(
            kind="stay", previous=STAYS[trip.tier], selected=STAYS[upgraded.tier],
            reason=f"Restored the {STAYS[upgraded.tier].lower()} tier toward the accommodation preference.",
            saving=estimate(trip).total - estimate(upgraded).total,
        ))
        trip = upgraded

    for old in sorted(trip.acts, key=activity_order):
        if old.lock or old.cat == "Food":
            continue
        baseline = affinity(trip, old, old.day, old.slot)
        rainy = unsuitable(planning_weather(trip.dest, old.day))
        options = candidates(trip, old.day, old.slot, replacing=old, indoor=rainy and old.setting == "indoor")
        for option in options:
            item = option.item
            if item.cat == "Food" or item.cost <= old.cost or affinity(trip, item, old.day, old.slot) <= baseline + 1e-8:
                continue
            upgraded, decision = change(
                trip, old, item, "The higher budget covers an option with a stronger preference and schedule fit. "
                + (item.reason or ""),
            )
            if estimate(upgraded).total <= trip.budget:
                trip = upgraded
                decisions.append(decision)
                break
    return trip, decisions


def optimize(
    src: TripState, budget: int, *, cheaper: bool = False,
) -> tuple[TripState, list[Decision]]:
    trip = src.model_copy(update={"budget": budget})
    decisions = []
    if budget != src.budget:
        decisions.append(Decision(kind="budget", reason=f"Set the group budget to INR {budget:,}."))
    while cheaper or estimate(trip).rem < 0:
        moves = savings_moves(trip, change_stay=not cheaper)
        if not moves:
            break
        move = min(moves, key=lambda candidate: (candidate.priority, -candidate.decision.saving))
        trip = move.trip
        decisions.append(move.decision)
    if not cheaper and budget > src.budget and estimate(trip).rem >= 0:
        trip, upgrades = room_for_upgrades(trip)
        decisions.extend(upgrades)
    decisions.extend(preserved(src))
    if (shortfall := shortfall_decision(trip)) is not None:
        decisions.append(shortfall)
    return trip, decisions
