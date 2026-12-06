import json
from pathlib import Path

from .models import PoolItem, Weather

CATALOGUE = {
    destination: tuple(PoolItem.model_validate(item) for item in items)
    for destination, items in json.loads(
        Path(__file__).with_name("activities.json").read_text(encoding="utf-8")
    ).items()
}
TRANSPORT_BASE = {
    "Manali": 3200, "Goa": 3800, "Jaipur": 2600, "Coorg": 2200, "Munnar": 3000,
    "Hampi": 2400, "Pondicherry": 2300, "Ooty": 2700,
}
ROUTE_EXAMPLES = {
    ("delhi", "manali"): 3200, ("mumbai", "goa"): 3800, ("bengaluru", "coorg"): 2200,
    ("bangalore", "coorg"): 2200, ("delhi", "jaipur"): 1800, ("pune", "goa"): 2800,
}
TEMPERATURES = {"Manali": 12, "Coorg": 22, "Goa": 31, "Ooty": 16, "Munnar": 18}

# Named suggestions of things to look for. They do not represent known venues or available tours.
GENERIC = {
    "M": (
        ("Neighbourhood architecture walk", "Culture", 1.5, 0, "outdoor"),
        ("Self-guided garden walk", "Nature", 1.5, 0, "outdoor"),
        ("Morning photography walk", "Nature", 1, 0, "outdoor"),
        ("Self-guided walking loop", "Adventure", 2, 0, "outdoor"),
        ("Local craft window-shopping", "Shopping", 1, 0, "both"),
        ("Indoor reading break", "Leisure", 1, 0, "indoor"),
        ("Sketching and journaling break", "Leisure", 1, 0, "indoor"),
        ("Look for a regional breakfast", "Food", 1, 300, "indoor"),
        ("Look for an indoor heritage exhibition", "Culture", 1.5, 150, "indoor"),
        ("Look for a guided morning nature walk", "Adventure", 3, 600, "outdoor"),
    ),
    "A": (
        ("Public art walk", "Culture", 1.5, 0, "outdoor"),
        ("Self-guided nature sketching", "Nature", 1.5, 0, "outdoor"),
        ("Explore a public walking trail", "Adventure", 2, 0, "outdoor"),
        ("Browse a local shopping area", "Shopping", 1.5, 0, "both"),
        ("Indoor travel journaling", "Leisure", 1, 0, "indoor"),
        ("Explore regional history with a self-guided reading session", "Culture", 1, 0, "indoor"),
        ("Relax with an indoor photo review", "Leisure", 1, 0, "indoor"),
        ("Look for a regional lunch", "Food", 1.5, 350, "indoor"),
        ("Look for a local craft workshop", "Culture", 2, 600, "indoor"),
        ("Look for a guided afternoon excursion", "Adventure", 3, 900, "outdoor"),
        ("Look for an indoor climbing session", "Adventure", 1.5, 650, "indoor"),
    ),
    "E": (
        ("Early-evening neighbourhood stroll", "Leisure", 1, 0, "outdoor"),
        ("Golden-hour photography walk", "Nature", 1, 0, "outdoor"),
        ("Self-guided architecture sketching", "Culture", 1, 0, "outdoor"),
        ("Browse covered storefronts", "Shopping", 1, 0, "both"),
        ("Board games indoors", "Leisure", 1.5, 0, "indoor"),
        ("Read about local stories", "Culture", 1, 0, "indoor"),
        ("Indoor rest and reading", "Leisure", 1, 0, "indoor"),
        ("Look for a regional dinner", "Food", 1.5, 500, "indoor"),
        ("Look for an indoor local-music event", "Culture", 1.5, 400, "indoor"),
        ("Look for a regional street-food dinner", "Food", 1.5, 450, "both"),
    ),
}


def canonical_destination(destination: str) -> str:
    return next((name for name in TRANSPORT_BASE if name.casefold() == destination.casefold()), destination)


def transport_estimate(origin: str, destination: str) -> tuple[int, str]:
    route = (origin.casefold(), destination.casefold())
    if route[0] == route[1]:
        return 0, "Starting city and destination match, so only local transport is budgeted."
    if route in ROUTE_EXAMPLES:
        return ROUTE_EXAMPLES[route], "Transportation uses an illustrative example for this city pair."
    return TRANSPORT_BASE.get(destination, 3000), (
        "Transportation uses an illustrative destination allowance because this route has no sample fare."
    )


def pool_for(destination: str) -> list[PoolItem]:
    generic = [
        PoolItem(
            name=name, loc=destination, cat=category, dur=duration, cost=cost, slot=slot,
            setting=setting, source="generic",
            desc="General suggestion. Choose a suitable local option and check access, conditions and any fees.",
        )
        for slot, examples in GENERIC.items()
        for name, category, duration, cost, setting in examples
    ]
    return [*CATALOGUE.get(destination, ()), *generic]


def sample_weather(destination: str, day: int) -> Weather:
    rainy = day == 2
    return Weather(
        day=day, sample=True,
        temp=TEMPERATURES.get(destination, 28) + day % 3 - (3 if rainy else 0),
        cond="Rain showers" if rainy else ("Mostly sunny" if day % 2 else "Partly cloudy"),
        rain=70 if rainy else (10 if day % 2 else 25),
    )
