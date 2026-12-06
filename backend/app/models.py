from datetime import date as CalendarDate, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

Category = Literal["Adventure", "Food", "Culture", "Nature", "Leisure", "Shopping"]
Slot = Literal["M", "A", "E"]
Setting = Literal["indoor", "outdoor", "both"]
Style = Literal["Adventure", "Relaxation", "Cultural", "Budget", "Luxury", "Family"]
Stay = Literal["Budget", "Comfort", "Premium"]
Tier = Literal[0, 1, 2]
Day = Annotated[int, Field(strict=True, ge=1, le=7)]
Budget = Annotated[int, Field(strict=True, ge=2000, le=10_000_000)]
Cost = Annotated[int, Field(strict=True, ge=0, le=100_000)]
Duration = Annotated[float, Field(strict=True, ge=0.5, le=12)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]
ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Latitude = Annotated[float, Field(ge=-90, le=90)]
Longitude = Annotated[float, Field(ge=-180, le=180)]


class TripRequest(BaseModel):
    from_city: Name = Field(alias="from")
    dest: Name
    days: Day
    budget: Budget
    trav: Annotated[int, Field(strict=True, ge=1, le=10)]
    date: str = ""
    style: Style
    stay: Stay
    interests: list[Name] = Field(default_factory=list, max_length=25)

    @field_validator("date", mode="before")
    @classmethod
    def valid_date(cls, value):
        if value is None or value == "":
            return ""
        if not isinstance(value, str):
            raise ValueError("Use a calendar date in YYYY-MM-DD format.")
        try:
            if CalendarDate.fromisoformat(value).isoformat() == value:
                return value
        except ValueError:
            pass
        raise ValueError("Use a calendar date in YYYY-MM-DD format.")


class PoolItem(BaseModel):
    name: Name
    loc: Name
    cat: Category
    dur: Duration
    cost: Cost
    desc: str = Field(max_length=1000)
    slot: Slot
    setting: Setting
    source: Literal["curated", "generic", "traveller"] | None = None
    coords: tuple[Latitude, Longitude] | None = None
    ref: str | None = None
    reason: str | None = None


class Activity(PoolItem):
    id: Name
    day: Day
    lock: bool = False


class Decision(BaseModel):
    kind: Literal["select", "replace", "remove", "budget", "stay", "preserve", "shortfall", "limit", "edit"]
    reason: str
    day: Day | None = None
    previous: str | None = None
    selected: str | None = None
    saving: int | None = None


class TripState(TripRequest):
    # Old prototype trips can have a blank origin and retain their stored transport estimate.
    from_city: Annotated[str, StringConstraints(strip_whitespace=True, max_length=256)] = Field(alias="from")
    id: Name
    name: Name
    tier: Tier
    tr: Cost
    orig: Budget
    created: str = Field(max_length=64)
    acts: list[Activity] = Field(max_length=100)
    keepStay: bool = False
    dec: list[str] = Field(default_factory=list, max_length=50)
    decisions: list[Decision] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_activities(self):
        if any(activity.day > self.days for activity in self.acts):
            raise ValueError("Every activity must fall within the trip dates.")
        if len({activity.id for activity in self.acts}) != len(self.acts):
            raise ValueError("Activity IDs must be unique.")
        return self


class Expense(BaseModel):
    c: dict[str, int]
    total: int
    daily: list[int]
    fixed: int
    rem: int
    nights: int
    rooms: int
    nightlyRate: int


class Weather(BaseModel):
    day: Day
    temp: float | None = None
    cond: str | None = None
    rain: Annotated[int, Field(ge=0, le=100)] | None = None
    sample: bool = False
    status: Literal["live", "unavailable", "demo"] = "demo"
    source: str = "Sample weather"
    date: CalendarDate | None = None
    retrievedAt: datetime | None = None
    location: str | None = None
    code: int | None = None
    message: str | None = None


class Trip(TripState):
    expense: Expense
    insights: list[str]
    weather: list[Weather]


class Summary(BaseModel):
    lines: list[str]
    before: int
    after: int
    decisions: list[Decision]
    shortfall: int
    minimum: int


class Alternative(BaseModel):
    item: PoolItem
    saving: int
    reason: str


class TripInput(BaseModel):
    trip: TripState


class DayInput(TripInput):
    day: Day

    @model_validator(mode="after")
    def validate_day(self):
        if self.day > self.trip.days:
            raise ValueError("Day is outside this trip.")
        return self


class WeatherInput(BaseModel):
    dest: Name
    day: Day
    date: str = ""

    valid_date = field_validator("date", mode="before")(TripRequest.valid_date)


class OptimizeInput(TripInput):
    budget: Budget


class ActivityInput(TripInput):
    activityId: Name

    @model_validator(mode="after")
    def validate_activity_id(self):
        if not any(item.id == self.activityId for item in self.trip.acts):
            raise ValueError("Activity was not found in this trip.")
        return self


class ChatInput(DayInput):
    action: Literal["chat"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]


class RegenerateInput(TripInput):
    action: Literal["regenerate", "weather_adjust"]
    day: Day | None = None

    @model_validator(mode="after")
    def validate_day(self):
        if self.day is not None and self.day > self.trip.days:
            raise ValueError("Day is outside this trip.")
        return self


class SimpleActivityInput(ActivityInput):
    action: Literal["lock", "remove"]


class ActivityPatch(BaseModel):
    name: ShortName
    loc: ShortName
    cost: Cost
    dur: Duration


class EditInput(ActivityInput):
    action: Literal["edit"]
    patch: ActivityPatch


class ReplaceInput(ActivityInput):
    action: Literal["replace"]
    item: PoolItem


class InspectInput(TripInput):
    action: Literal["inspect"]


ModifyInput = Annotated[
    ChatInput | RegenerateInput | SimpleActivityInput | EditInput | ReplaceInput | InspectInput,
    Field(discriminator="action"),
]


class PlanResult(BaseModel):
    trip: Trip
    summary: Summary


class ModifiedPlan(PlanResult):
    lines: list[str]
    mode: Literal["groq", "rules"] | None = None
    notice: str | None = None


class AssistantExplanation(BaseModel):
    explanation: str
    mode: Literal["groq", "rules"]


class Unsupported(BaseModel):
    error: str
    mode: Literal["groq", "rules"] | None = None


class Issue(BaseModel):
    path: list[str | int]
    code: str
    message: str


class ApiError(BaseModel):
    error: str
    issues: list[Issue] = Field(default_factory=list)
