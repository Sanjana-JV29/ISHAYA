import asyncio
import json
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest
from fastapi import FastAPI

from app import groq_intents as groq, weather
from app.agent import generate
from app.assistant import interpret
from app.budget import estimate
from app.limits import PlannerLimits
from app.models import TripRequest, Weather
from app.modifications import Intent, apply_intent


@pytest.fixture
def trip():
    return generate(TripRequest.model_validate({
        "from": "Delhi", "dest": "Manali", "days": 3, "budget": 50000,
        "trav": 2, "style": "Adventure", "stay": "Comfort", "interests": ["trekking", "food"],
    }))


@pytest.fixture
def groq_mock(monkeypatch):
    monkeypatch.setenv("GROQ_ENABLED", "true")
    monkeypatch.setenv("GROQ_API_KEY", "test-only")
    def connect(status, actions):
        payload = {"status": status, "actions": actions}
        def post(url, **kwargs):
            assert url == groq.URL
            assert kwargs["json"]["response_format"]["json_schema"]["strict"]
            return httpx.Response(200, json={"choices": [{
                "finish_reason": "stop", "message": {"content": json.dumps(payload)},
            }]})
        monkeypatch.setattr(groq.httpx, "post", post)
    return connect


def action(kind, day=None, budget=None):
    return {"kind": kind, "day": day, "budget": budget}


def test_compound_respects_locks_stay_and_reconciles(trip, groq_mock):
    locked = trip.acts[0].model_copy(update={"lock": True})
    trip = trip.model_copy(update={"acts": [locked, *trip.acts[1:]]})
    groq_mock("apply", [action("budget", budget=15000), action("stay")])
    mode, result, decisions, _, _ = interpret(trip, "Lower budget to ₹15,000 and hold the hotel", 2)
    assert mode == "groq" and result.budget == 15000 and result.keepStay
    assert result.tier == trip.tier and locked in result.acts
    expenses = estimate(result)
    assert sum(expenses.daily) + expenses.fixed == sum(expenses.c.values()) == expenses.total
    assert any(event.kind == "preserve" for event in decisions)
    assert trip.budget == 50000 and not trip.keepStay


@pytest.mark.parametrize(("status", "actions"), [
    ("apply", [action("book")]),
    ("apply", [action("budget", budget="15000")]),
    ("apply", [action("adventure", day=1), action("relax", day=1)]),
    ("apply", [{**action("stay"), "tool": "override_locks"}]),
    ("apply", [action("food", day=7)]),
    ("unsupported", [action("stay")]),
    ("unsupported", []),
    ("clarify", []),
])
def test_rejected_interpretations_never_modify_trip(trip, groq_mock, status, actions):
    groq_mock(status, actions)
    snapshot = trip.model_dump()
    mode, result, _, message, explanation = interpret(trip, "unclear or unsupported request", 2)
    assert mode == "groq" and result is None and message and not explanation
    assert trip.model_dump() == snapshot


def test_explanation_has_no_mutation(trip, groq_mock):
    groq_mock("explain", [])
    mode, updated, _, message, explanation = interpret(trip, "Why do these activities fit me?", 1)
    assert mode == "groq" and updated is None and explanation
    assert str(trip.expense.total).replace(",", "") in message.replace(",", "")


@pytest.mark.parametrize("failure", ["timeout", "429"])
def test_timeout_or_rate_limit_falls_back_without_leaking(trip, groq_mock, monkeypatch, failure):
    groq_mock("apply", [])
    calls = []
    def fail(*args, **kwargs):
        calls.append(True)
        if failure == "timeout":
            raise httpx.ReadTimeout("upstream sensitive detail")
        return httpx.Response(429, headers={"Retry-After": "60"}, text="secret upstream detail")
    monkeypatch.setattr(groq.httpx, "post", fail)
    mode, result, _, message, _ = interpret(trip, "Keep my hotel unchanged", 1)
    assert len(calls) == (2 if failure == "timeout" else 1)
    assert mode == "rules" and result.keepStay
    assert "rule-based" in message and "detail" not in message


def test_real_weather_shape_with_missing_probability_and_actual_day(monkeypatch):
    weather.geocode.cache_clear()
    weather.fetch_daily.cache_clear()
    today = datetime.now(timezone.utc).date()
    tomorrow = today + timedelta(days=1)
    calls = []
    def upstream(url, params):
        calls.append(url)
        if url == weather.GEO_URL:
            assert params["countryCode"] == "IN"
            return {"results": [{"name": "Manali", "latitude": 32.2, "longitude": 77.1,
                                 "timezone": "UTC", "admin1": "Himachal Pradesh", "country": "India"}]}
        assert params["forecast_days"] == 16
        return {"daily": {"time": [today.isoformat(), tomorrow.isoformat()],
                          "temperature_2m_max": [16, 19.2], "weather_code": [1, 95]}}
    monkeypatch.setattr(weather, "get_json", upstream)
    try:
        item = weather.outlook("Manali", today.isoformat(), range(2, 3))[0]
        assert item.status == "live" and item.date == tomorrow and item.rain is None
        assert item.retrievedAt and item.temp == 19.2 and weather.unsuitable(item)
        assert weather.outlook("Manali", today.isoformat(), range(2, 3))[0] == item
        assert len(calls) == 2
    finally:
        weather.geocode.cache_clear()
        weather.fetch_daily.cache_clear()


def test_forecast_failure_and_out_of_window(monkeypatch):
    old = weather.outlook("Manali", "2020-01-01", range(1, 2))[0]
    assert old.status == "unavailable" and "outside" in old.message
    missing = weather.outlook("Manali", "", range(1, 2))[0]
    assert not missing.sample and missing.temp is None
    monkeypatch.setattr(weather, "geocode", lambda *args: weather.Location(
        name="Manali", latitude=32.2, longitude=77.1, timezone="UTC",
    ))
    monkeypatch.setattr(weather, "fetch_daily", lambda *args: "Open-Meteo forecast is temporarily unavailable.")
    failed = weather.outlook("Manali", datetime.now(timezone.utc).date().isoformat(), range(1, 2))[0]
    assert failed.status == "unavailable" and failed.temp is None


def test_live_rain_replanning_preserves_locks_and_reconciles(trip):
    outdoor = [item for item in trip.acts if item.day == 1 and item.setting == "outdoor"]
    assert len(outdoor) >= 2
    locked = outdoor[0].model_copy(update={"lock": True})
    trip = trip.model_copy(update={"acts": [locked if item.id == locked.id else item for item in trip.acts]})
    with weather.weather_context([Weather(day=1, source="Open-Meteo", status="live", code=95, date=date.today())]):
        updated, events = apply_intent(trip, Intent("rain", 1), 1)
    assert locked in updated.acts and any(event.kind == "limit" for event in events)
    assert any(event.kind == "replace" for event in events)
    assert sum(estimate(updated).daily) + estimate(updated).fixed == estimate(updated).total


def test_rate_and_size_limits(monkeypatch):
    monkeypatch.setenv("PLANNER_REQUESTS_PER_MINUTE", "2")
    monkeypatch.setenv("PLANNER_MAX_REQUEST_BYTES", "1024")
    app = FastAPI()
    app.add_middleware(PlannerLimits)

    @app.post("/api/check")
    def check():
        return {"ok": True}

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.post("/api/check", content=b"x" * 1025)).status_code == 413
            assert (await client.post("/api/check", json={})).status_code == 200
            assert (await client.post("/api/check", json={})).status_code == 429
    asyncio.run(exercise())

def test_three_intents_through_fastapi_are_one_commit(trip, groq_mock):
    from app.main import app

    old = next(item for item in trip.acts if item.day == 2 and item.slot == "A")
    replaced = old.model_copy(update={"cat": "Adventure", "dur": 2.5})
    trip = trip.model_copy(update={"acts": [replaced if item.id == old.id else item for item in trip.acts]})
    groq_mock("apply", [action("budget", budget=45000), action("stay"), action("relax", day=2)])

    async def send():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.post("/api/modify", json={
                "action": "chat", "trip": trip.model_dump(mode="json", by_alias=True),
                "day": 2, "text": "Reduce my budget to ₹45,000, keep the hotel unchanged and relax Day 2.",
            })

    response = asyncio.run(send())
    assert response.status_code == 200
    result = response.json()
    assert result["mode"] == "groq"
    updated = result["trip"]
    assert updated["keepStay"] and updated["tier"] == trip.tier and updated["budget"] == 45000
    assert next(item for item in updated["acts"] if item["id"] == old.id)["cat"] in ("Leisure", "Nature")
    assert result["summary"]["after"] == updated["expense"]["total"]
