from collections import Counter

import pytest

from app.agent import candidates, generate, minimum_expense, optimize, regenerate
from app.budget import estimate
from app.destinations import pool_for, sample_weather, transport_estimate
from app.models import Activity, TripRequest
from app.modifications import Refused, chat
from app.scoring import HOURS, score_activity
from app.weather import weather_context


@pytest.fixture(autouse=True)
def explicit_demo_weather():
    with weather_context([sample_weather("Manali", day) for day in range(1, 8)]):
        yield


def request(**changes):
    return TripRequest.model_validate({
        "from": "Delhi", "dest": "Manali", "days": 4, "budget": 50_000, "trav": 3,
        "date": "2027-03-10", "style": "Adventure", "stay": "Comfort",
        "interests": ["trekking", "food"], **changes,
    })


def with_item(trip, name, day, slot=None, locked=False, item_id="test"):
    item = next(item for item in pool_for(trip.dest) if item.name == name)
    data = item.model_dump(exclude={"slot"})
    return Activity(**data, id=item_id, day=day, slot=slot or item.slot, lock=locked)


def test_generate_valid_personalized_itinerary():
    trip = generate(request(dest="manali"))
    assert trip.dest == "Manali"
    assert trip.date == "2027-03-10"
    assert trip.tr == transport_estimate("Delhi", "Manali")[0]
    assert trip.tier == 1
    assert len(trip.acts) == 12
    assert {(a.day, a.slot) for a in trip.acts} == {
        (day, slot) for day in range(1, 5) for slot in "MAE"
    }
    assert all(a.reason and a.dur <= HOURS[a.slot] for a in trip.acts)
    assert all(a.source in ("curated", "generic") for a in trip.acts)
    assert all(a.coords is None for a in trip.acts if a.source == "generic")
    assert any(item.coords for item in pool_for("Manali") if item.source == "curated")
    assert any("2027-03-13" in insight for insight in trip.insights)
    assert all(item.setting == "indoor" for item in trip.acts if item.day == 2)


@pytest.mark.parametrize("destination", ["Manali", "Goa", "Unknown destination"])
def test_distinct_activities_and_deterministic_choices(destination):
    first = generate(request(dest=destination, days=7, budget=100_000))
    second = generate(request(dest=destination, days=7, budget=100_000))
    assert len({item.name for item in first.acts}) == 21
    assert [(item.day, item.slot, item.name) for item in first.acts] == [
        (item.day, item.slot, item.name) for item in second.acts
    ]


def test_starting_city_changes_transport_assumption():
    regional = generate(request(dest="Jaipur"))
    other = generate(request(dest="Jaipur", **{"from": "Goa"}))
    same = generate(request(dest="jaipur", **{"from": "JAIPUR"}))
    assert regional.tr == 1800
    assert other.tr == 2600
    assert same.tr == 0
    assert "city pair" in regional.dec[0]
    assert "allowance" in other.dec[0]


def test_scoring_considers_interests_style_cost_weather_time_and_diversity():
    trip = generate(request(interests=["trekking", "nature"]))
    item = with_item(trip, "Jogini Falls trek", 1)
    sunny = sample_weather(trip.dest, 1)
    rain = sample_weather(trip.dest, 2)
    def score(activity=item, *, plan=trip, slot="M", weather=sunny, categories=None):
        return score_activity(plan, activity, slot, HOURS[slot], weather, categories or Counter()).value

    assert score() > score(plan=trip.model_copy(update={"interests": ["shopping"]}))
    assert score() > score(plan=trip.model_copy(update={"style": "Relaxation"}))
    assert score() > score(item.model_copy(update={"cost": 3000}))
    assert score() > score(weather=rain)
    assert score() > score(slot="A")
    assert score() > score(categories=Counter({"Adventure": 2}))


def test_budget_room_and_food_calculation_and_reconciliation():
    trip = generate(request(days=2))
    meal = with_item(trip, "Old Manali café breakfast", 1)
    activity = with_item(trip, "Jogini Falls trek", 1, "A", item_id="trek")
    trip = trip.model_copy(update={"acts": [meal, activity]})
    expense = estimate(trip)
    assert expense.rooms == 2
    assert expense.nights == 1
    assert expense.c == {
        "Transportation": 9600, "Accommodation": 4800, "Food": 6200, "Activities": 600,
        "Local transport": 1000, "Miscellaneous": 1110,
    }
    assert expense.daily == [9100, 3500]
    assert expense.total == sum(expense.c.values()) == sum(expense.daily) + expense.fixed == 23310
    assert expense.rem == trip.budget - expense.total


def test_one_day_trip_keeps_one_night_for_legacy_budget_compatibility():
    trip = generate(request(days=1, trav=1))
    assert trip.expense.nights == trip.expense.rooms == 1
    assert trip.expense.c["Accommodation"] == trip.expense.nightlyRate


def test_budget_reduction_preserves_lock_food_and_kept_accommodation():
    trip = generate(request(days=2, budget=80_000))
    locked = with_item(trip, "Solang Valley paragliding", 1, locked=True)
    flexible = with_item(trip, "River rafting on the Beas", 1, "M", item_id="raft")
    meal = with_item(trip, "Old Manali café breakfast", 1, "E", item_id="meal")
    trip = trip.model_copy(update={"acts": [locked, flexible, meal], "keepStay": True})
    budget = minimum_expense(trip)
    result, decisions = optimize(trip, budget)
    assert result.budget == budget
    assert result.tier == trip.tier
    assert locked in result.acts and meal in result.acts
    assert flexible not in result.acts
    assert estimate(result).rem == 0
    assert sum(decision.saving or 0 for decision in decisions) == estimate(trip).total - estimate(result).total
    assert any(decision.previous == flexible.name and decision.selected for decision in decisions)
    assert any(decision.kind == "preserve" and "accommodation" in decision.reason for decision in decisions)


def test_budget_increase_can_restore_preferred_accommodation():
    trip = generate(request(budget=14_000, stay="Comfort"))
    assert trip.tier == 0
    result, decisions = chat(trip, "Increase my budget to 80,000", 1)
    assert result.tier == 1
    assert result.budget == 80_000
    assert estimate(result).rem >= 0
    assert any(item.kind == "stay" and item.saving < 0 for item in decisions)


def test_impossible_budget_reports_mandatory_minimum():
    trip = generate(request())
    result, decisions = optimize(trip, 2000)
    assert estimate(result).rem < 0
    assert minimum_expense(result) > result.budget
    assert any(item.kind == "shortfall" and "estimated minimum" in item.reason for item in decisions)


def test_rain_adjustment_keeps_locked_outdoor_and_uses_indoor_replacement():
    trip = generate(request())
    locked = with_item(trip, "Jogini Falls trek", 2, locked=True)
    outdoor = with_item(trip, "River rafting on the Beas", 2, item_id="outdoor")
    trip = trip.model_copy(update={"acts": [locked, outdoor]})
    result, decisions = chat(trip, "Make the trip suitable for rainy weather", 2)
    assert locked in result.acts
    assert next(item for item in result.acts if item.id == outdoor.id).setting == "indoor"
    assert any(item.kind == "limit" and locked.name in item.reason for item in decisions)


def test_day_and_full_regeneration_preserve_locks_and_day_scope():
    trip = generate(request())
    locked = trip.acts[0].model_copy(update={"lock": True})
    original_days = trip.acts[3:]
    trip = trip.model_copy(update={"acts": [locked, *trip.acts[1:]]})
    day, _ = regenerate(trip, 1)
    full, _ = regenerate(trip, None)
    assert [item for item in day.acts if item.day != 1] == original_days
    assert locked in day.acts and locked in full.acts
    assert {item.id for item in day.acts if item.day == 1} != {item.id for item in trip.acts if item.day == 1}
    assert len(full.acts) == 12


@pytest.mark.parametrize("command", ["book me a flight", "book food", "make day 7 more adventurous"])
def test_unsupported_and_out_of_range_commands_leave_trip_unchanged(command):
    trip = generate(request())
    snapshot = trip.model_dump()
    with pytest.raises(Refused):
        chat(trip, command, 1)
    assert trip.model_dump() == snapshot


def test_adventure_relaxation_and_food_requests_use_slot_capacity():
    trip = generate(request())
    old = with_item(trip, "Hadimba Devi Temple", 1)
    trip = trip.model_copy(update={"acts": [old]})
    adventurous, _ = chat(trip, "Make Day 1 more adventurous", 1)
    assert adventurous.acts[0].cat == "Adventure"
    relaxed, _ = chat(adventurous, "Make Day 1 more relaxed", 1)
    assert relaxed.acts[0].cat in ("Nature", "Leisure")
    assert relaxed.acts[0].dur <= adventurous.acts[0].dur
    food_plan, _ = chat(relaxed, "Add more local food experiences", 1)
    assert any(item.cat == "Food" for item in food_plan.acts)
    for slot, capacity in HOURS.items():
        assert sum(item.dur for item in food_plan.acts if item.slot == slot) <= capacity


def test_recommendation_excludes_activities_already_in_the_trip():
    trip = generate(request())
    old = trip.acts[0]
    assert {option.item.name for option in candidates(trip, old.day, old.slot, replacing=old)}.isdisjoint(
        {item.name for item in trip.acts}
    )

def test_combined_budget_and_stay_request_is_atomic():
    trip = generate(request())
    result, decisions = chat(trip, "Reduce my budget from ₹50,000 to ₹2,000 and keep my hotel unchanged", 1)
    assert result.budget == 2000
    assert result.keepStay and result.tier == trip.tier
    assert not trip.keepStay
    assert any(item.kind == "preserve" and "accommodation" in item.reason for item in decisions)
    with pytest.raises(Refused):
        chat(trip, "Reduce my budget to ₹2,00 and keep my hotel unchanged", 1)


def test_food_addition_reserves_distinct_meal_slots():
    trip = generate(request())
    breakfast = with_item(trip, "Old Manali café breakfast", 1)
    trip = trip.model_copy(update={"acts": [breakfast]})
    updated, _ = chat(trip, "Add more local food experiences", 1)
    foods = [a for a in updated.acts if a.cat == "Food"]
    assert len(foods) == len({a.slot for a in foods}) == 2
