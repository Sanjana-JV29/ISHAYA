from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from time import monotonic
from zoneinfo import ZoneInfo

import httpx
from pydantic import BaseModel, Field, ValidationError

from .destinations import TRANSPORT_BASE
from .models import Weather

SOURCE = "Open-Meteo"
GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
FORECAST_DAYS = 16
LOCATION_ALIASES = {
    "Manali": "Manali, Himachal Pradesh", "Goa": "Panaji, Goa", "Coorg": "Madikeri, Karnataka",
    "Ooty": "Udhagamandalam, Tamil Nadu", "Pondicherry": "Puducherry, Puducherry",
    "Jaipur": "Jaipur, Rajasthan", "Hampi": "Hampi, Karnataka", "Munnar": "Munnar, Kerala",
}
WET_CODES = {51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99}
active_weather: ContextVar[dict[int, Weather] | None] = ContextVar("active_weather", default=None)


class Location(BaseModel):
    name: str
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    timezone: str
    country: str = ""
    admin1: str = ""


class Daily(BaseModel):
    time: list[date]
    temperature_2m_max: list[float | None]
    weather_code: list[int | None]
    precipitation_probability_max: list[int | None] | None = None


def describe(code: int | None) -> str:
    if code in (0, 1, 2, 3):
        return ("Clear", "Mostly clear", "Partly cloudy", "Overcast")[code]
    if code in (45, 48):
        return "Fog"
    if code in (95, 96, 99):
        return "Thunderstorms"
    if code in (71, 73, 75, 77, 85, 86):
        return "Snow"
    if code in WET_CODES:
        return "Rain or drizzle"
    return "Conditions unavailable"


def unsuitable(weather: Weather) -> bool:
    return (weather.rain or 0) >= 60 or weather.code in WET_CODES


def unavailable(day: int, message: str, forecast_date: date | None = None) -> Weather:
    return Weather(day=day, source=SOURCE, status="unavailable", message=message, date=forecast_date)


def get_json(url: str, params: dict) -> dict:
    response = httpx.get(url, params=params, timeout=2.5)
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError("Invalid upstream response.")
    return data


@lru_cache(maxsize=256)
def geocode(destination: str, bucket: int) -> Location | str:
    try:
        search = LOCATION_ALIASES.get(destination, destination)
        params = {"name": search, "count": 20, "language": "en"}
        if destination in TRANSPORT_BASE:
            params["countryCode"] = "IN"
        data = get_json(GEO_URL, params)
        results = [Location.model_validate(item) for item in data.get("results", [])]
        name = search.split(",")[0].strip().casefold()
        exact = [place for place in results if place.name.casefold() == name]
        # Nearby records for the same named locality share the daily forecast grid.
        if exact:
            primary = exact[0]
            if all(place.country == primary.country and place.admin1 == primary.admin1
                   and abs(place.latitude - primary.latitude) < .1 and abs(place.longitude - primary.longitude) < .1
                   for place in exact):
                return primary
            return "Destination is ambiguous. Add a state or country to the destination."
        return "Destination could not be matched. Try a city with its state or country."
    except (httpx.HTTPError, ValueError, TypeError):
        return "Open-Meteo geocoding is temporarily unavailable."


@lru_cache(maxsize=128)
def fetch_daily(lat: float, lon: float, tz: str, bucket: int) -> tuple[Daily, datetime] | str:
    try:
        data = get_json(FORECAST_URL, {
            "latitude": lat, "longitude": lon, "timezone": tz, "forecast_days": FORECAST_DAYS,
            "daily": "temperature_2m_max,weather_code,precipitation_probability_max",
        })
        daily = Daily.model_validate(data.get("daily"))
        if any(len(values) != len(daily.time) for values in (
            daily.temperature_2m_max, daily.weather_code, daily.precipitation_probability_max if daily.precipitation_probability_max is not None else daily.time
        )):
            raise ValueError("Mismatched daily forecast fields.")
        return daily, datetime.now(timezone.utc)
    except (httpx.HTTPError, ValidationError, ValueError, TypeError):
        return "Open-Meteo forecast is temporarily unavailable."


def outlook(destination: str, start: str, days: range) -> list[Weather]:
    if not start:
        return [unavailable(day, "Add travel dates to see a forecast for your trip.") for day in days]
    first = date.fromisoformat(start)
    dated = [(day, min(first.toordinal() + day - 1, date.max.toordinal())) for day in days]
    utc_today = datetime.now(timezone.utc).date()
    if all(stamp < utc_today.toordinal() - 1 or stamp > utc_today.toordinal() + FORECAST_DAYS for _, stamp in dated):
        return [unavailable(day, "This date is outside the live forecast window.", date.fromordinal(stamp))
                for day, stamp in dated]
    place = geocode(destination, int(monotonic() // 300))
    if isinstance(place, str):
        return [unavailable(day, place, date.fromordinal(stamp)) for day, stamp in dated]
    try:
        today = datetime.now(ZoneInfo(place.timezone)).date().toordinal()
    except (KeyError, ValueError):
        return [unavailable(day, "The destination time zone is unavailable.", date.fromordinal(stamp))
                for day, stamp in dated]
    in_window = any(today <= stamp < today + FORECAST_DAYS for _, stamp in dated)
    daily = fetch_daily(place.latitude, place.longitude, place.timezone, int(monotonic() // 300)) if in_window else None
    results = []
    for day, stamp in dated:
        target = date.fromordinal(stamp)
        if not today <= stamp < today + FORECAST_DAYS:
            results.append(unavailable(day, "This date is outside the 16-day live forecast window.", target))
        elif isinstance(daily, str):
            results.append(unavailable(day, daily, target))
        else:
            values, retrieved = daily
            if target not in values.time:
                results.append(unavailable(day, "Open-Meteo did not return a forecast for this date.", target))
                continue
            index = values.time.index(target)
            code = values.weather_code[index]
            temp = values.temperature_2m_max[index]
            probabilities = values.precipitation_probability_max
            rain = probabilities[index] if probabilities else None
            if code is None and temp is None and rain is None:
                results.append(unavailable(day, "Open-Meteo did not return weather values for this date.", target))
                continue
            results.append(Weather(
                day=day, source=SOURCE, status="live", date=target, retrievedAt=retrieved,
                location=", ".join(part for part in (place.name, place.admin1, place.country) if part),
                temp=temp, cond=describe(code), rain=rain, code=code,
            ))
    return results


@contextmanager
def weather_context(items: list[Weather]):
    token = active_weather.set({item.day: item for item in items})
    try:
        yield
    finally:
        active_weather.reset(token)


def planning_weather(destination: str, day: int) -> Weather:
    weather = active_weather.get()
    return weather[day] if weather and day in weather else unavailable(day, "No dated forecast is available.")
