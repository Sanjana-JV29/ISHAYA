import asyncio

import httpx
import pytest

from app.main import app

REQUEST = {
    "from": "Mumbai", "dest": "Goa", "days": 3, "budget": 40_000, "trav": 2,
    "style": "Cultural", "stay": "Comfort", "interests": ["food", "sightseeing"],
}


def call(method, route, **kwargs):
    async def send():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            return await client.request(method, route, **kwargs)
    return asyncio.run(send())


@pytest.fixture(scope="module")
def trip():
    response = call("POST", "/api/generate", json=REQUEST)
    assert response.status_code == 200
    return response.json()


def test_health_weather_and_frontend_generate_contract(trip):
    assert call("GET", "/health").json()["planner"] == "python"
    assert trip["from"] == "Mumbai"
    assert trip["date"] == ""
    assert len(trip["acts"]) == 9
    assert trip["expense"]["total"] == sum(trip["expense"]["c"].values())
    assert set(("id", "slot", "cat", "cost", "setting", "source", "reason")) <= set(trip["acts"][0])
    weather = call("POST", "/api/weather", json={"dest": trip["dest"], "day": 2})
    assert weather.status_code == 200
    assert weather.json() == trip["weather"][1]
    assert weather.json()["sample"] is False
    assert weather.json()["status"] == "unavailable"
    assert "Add travel dates" in weather.json()["message"]


def test_optimize_and_modify_response_contracts(trip):
    result = call("POST", "/api/optimize", json={"trip": trip, "budget": 2000})
    assert result.status_code == 200
    data = result.json()
    assert data["trip"]["budget"] == 2000
    assert data["summary"]["before"] == trip["expense"]["total"]
    assert data["summary"]["after"] == data["trip"]["expense"]["total"]
    assert data["summary"]["shortfall"] == -data["trip"]["expense"]["rem"] > 0
    assert data["summary"]["minimum"] > 2000
    assert any(item["kind"] == "shortfall" for item in data["summary"]["decisions"])
    refusal = call("POST", "/api/modify", json={
        "action": "chat", "day": 1, "trip": trip, "text": "book my flights",
    })
    assert refusal.status_code == 200 and set(refusal.json()) == {"error", "mode"}


def test_legacy_inspection_lock_alternative_edit_and_regenerate(trip):
    legacy = {key: value for key, value in trip.items() if key not in ("expense", "insights", "weather", "decisions")}
    legacy["from"] = ""
    inspected = call("POST", "/api/modify", json={"action": "inspect", "trip": legacy})
    assert inspected.json()["trip"]["expense"] == trip["expense"]

    target = trip["acts"][0]
    detail = {"trip": trip, "activityId": target["id"]}
    suggestions = call("POST", "/api/alternatives", json=detail).json()
    assert 0 < len(suggestions) <= 3
    replacement = call("POST", "/api/modify", json={"action": "replace", **detail, "item": suggestions[0]["item"]})
    assert replacement.status_code == 200
    replaced = replacement.json()
    assert replaced["summary"]["before"] - replaced["summary"]["after"] == suggestions[0]["saving"]
    edited = call("POST", "/api/modify", json={
        "action": "edit", **detail, "patch": {"name": "My market visit", "loc": "Meet at hotel", "cost": 27, "dur": 1.25},
    }).json()
    updated = next(item for item in edited["trip"]["acts"] if item["id"] == target["id"])
    assert updated["source"] == "traveller" and updated["cost"] == 27
    assert "ref" not in updated and "coords" not in updated
    locked_trip = call("POST", "/api/modify", json={"action": "lock", **detail}).json()["trip"]
    assert call("POST", "/api/modify", json={
        "action": "remove", **detail, "trip": locked_trip,
    }).json()["error"]
    locked = next(item for item in locked_trip["acts"] if item["id"] == target["id"])
    for day in (1, None):
        regenerated = call("POST", "/api/modify", json={"action": "regenerate", "day": day, "trip": locked_trip})
        assert regenerated.status_code == 200
        assert locked in regenerated.json()["trip"]["acts"]


@pytest.mark.parametrize("changes", [
    {"days": 0}, {"days": "3"}, {"budget": 1999}, {"trav": 1.5}, {"from": "  "},
    {"date": "2027-02-30"}, {"style": "unknown"},
])
def test_validation_uses_structured_422(changes):
    response = call("POST", "/api/generate", json={**REQUEST, **changes})
    assert response.status_code == 422
    assert response.json()["issues"][0]["path"][0] == "body"
    assert response.json()["issues"][0]["message"]


def test_invalid_day_and_activity_id(trip):
    assert call("POST", "/api/alternatives", json={"trip": trip, "activityId": "missing"}).status_code == 422
    assert call("POST", "/api/modify", json={"trip": trip, "action": "regenerate", "day": 7}).status_code == 422
    assert call("POST", "/api/weather", json={"dest": "Goa", "day": 8}).status_code == 422


def test_cors_uses_origin_allowlist():
    allowed = call("OPTIONS", "/api/generate", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
    })
    blocked = call("OPTIONS", "/api/generate", headers={
        "Origin": "https://unlisted.example", "Access-Control-Request-Method": "POST",
    })
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "access-control-allow-origin" not in blocked.headers
