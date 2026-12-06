from .models import Expense, TripState

STAYS = ("Budget", "Comfort", "Premium")
RATES = (900, 2400, 6000)  # INR per room per night
FOOD = (700, 1000, 1800)  # INR per person per day, across three baseline meals
LOCAL = 500  # INR per group per day


def estimate(trip: TripState) -> Expense:
    nights = max(1, trip.days - 1)
    rooms = (trip.trav + 1) // 2
    stay_per_night = RATES[trip.tier] * rooms
    food_total = activity_total = 0
    daily = []
    for day in range(1, trip.days + 1):
        activities = [item for item in trip.acts if item.day == day]
        meals = [item.cost for item in activities if item.cat == "Food"]
        # Divide by three, rounding the group subtotal once to the nearest rupee.
        baseline = ((3 - min(3, len(meals))) * FOOD[trip.tier] * trip.trav + 1) // 3
        food = baseline + sum(meals) * trip.trav
        activities_cost = sum(item.cost for item in activities if item.cat != "Food") * trip.trav
        food_total += food
        activity_total += activities_cost
        daily.append(food + activities_cost + LOCAL + (stay_per_night if day <= nights else 0))

    transport = trip.tr * trip.trav
    subtotal = transport + sum(daily)
    misc = (subtotal * 5 + 50) // 100
    total = subtotal + misc
    return Expense(
        c={
            "Transportation": transport,
            "Accommodation": stay_per_night * nights,
            "Food": food_total,
            "Activities": activity_total,
            "Local transport": LOCAL * trip.days,
            "Miscellaneous": misc,
        },
        total=total, daily=daily, fixed=transport + misc, rem=trip.budget - total,
        nights=nights, rooms=rooms, nightlyRate=RATES[trip.tier],
    )


def minimum_expense(trip: TripState) -> int:
    minimum = trip.model_copy(update={
        "tier": trip.tier if trip.keepStay else 0,
        "acts": [item for item in trip.acts if item.lock or item.cat == "Food"],
    })
    return estimate(minimum).total
