from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .agent import alternatives, generate, optimize, present, regenerate, shortfall_decision, summarize
from .assistant import interpret
from .budget import estimate
from .config import allowed_origins
from .destinations import canonical_destination
from .groq_intents import status
from .limits import PlannerLimits
from .models import (
    ActivityInput, Alternative, ApiError, AssistantExplanation, ChatInput, EditInput, InspectInput, Issue,
    ModifiedPlan, ModifyInput, OptimizeInput, PlanResult, RegenerateInput, ReplaceInput, Trip,
    TripRequest, Unsupported, Weather, WeatherInput,
)
from .modifications import Intent, Refused, apply_intent, manual_edit
from .weather import outlook, weather_context

app = FastAPI(title="ISHAYA Planner", version="3.0.0")
app.add_middleware(PlannerLimits)
app.add_middleware(
    CORSMiddleware, allow_origins=allowed_origins(), allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
ERRORS = {422: {"model": ApiError, "description": "Invalid input"}}


def forecast(trip: TripRequest):
    return outlook(canonical_destination(trip.dest), trip.date, range(1, trip.days + 1))


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, error: RequestValidationError):
    result = ApiError(error="Invalid planner input.", issues=[
        Issue(path=list(issue["loc"]), code=issue["type"], message=issue["msg"])
        for issue in error.errors()
    ])
    return JSONResponse(status_code=422, content=result.model_dump())


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "planner": "python", "version": app.version, "assistant": status()}


@app.post("/api/generate", response_model=Trip, response_model_exclude_none=True, responses=ERRORS)
def create_plan(request: TripRequest):
    with weather_context(forecast(request)):
        return generate(request)


@app.post("/api/optimize", response_model=PlanResult, response_model_exclude_none=True, responses=ERRORS)
def optimize_plan(request: OptimizeInput):
    with weather_context(forecast(request.trip)):
        updated, decisions = optimize(request.trip, request.budget)
        return PlanResult(trip=present(updated, decisions), summary=summarize(updated, estimate(request.trip).total, decisions))


@app.post("/api/modify", response_model=ModifiedPlan | Unsupported | AssistantExplanation,
          response_model_exclude_none=True, responses=ERRORS)
def modify_plan(request: ModifyInput):
    with weather_context(forecast(request.trip)):
        return execute_modification(request)


def execute_modification(request: ModifyInput):
    trip = request.trip
    before = estimate(trip).total
    mode = notice = None
    try:
        if isinstance(request, ChatInput):
            mode, updated, decisions, message, explanation = interpret(trip, request.text, request.day)
            if explanation:
                return AssistantExplanation(explanation=message, mode=mode)
            if updated is None:
                return Unsupported(error=message, mode=mode)
            notice = message
        elif isinstance(request, RegenerateInput):
            if request.action == "weather_adjust":
                updated, decisions = apply_intent(trip, Intent("rain", request.day), request.day or 1)
            else:
                updated, decisions = regenerate(trip, request.day)
        elif isinstance(request, InspectInput):
            updated, decisions = trip, []
        elif isinstance(request, EditInput):
            updated, decisions = manual_edit(trip, request.action, request.activityId, patch=request.patch)
        elif isinstance(request, ReplaceInput):
            updated, decisions = manual_edit(trip, request.action, request.activityId, replacement_name=request.item.name)
        else:
            updated, decisions = manual_edit(trip, request.action, request.activityId)
    except Refused as error:
        return Unsupported(error=str(error), mode=mode)

    if not isinstance(request, InspectInput):
        budget_note = shortfall_decision(updated)
        if budget_note and budget_note not in decisions:
            decisions.append(budget_note)
    summary = summarize(updated, before, decisions)
    return ModifiedPlan(trip=present(updated, decisions), lines=summary.lines, summary=summary, mode=mode, notice=notice)


@app.post("/api/alternatives", response_model=list[Alternative], response_model_exclude_none=True, responses=ERRORS)
def recommend_alternatives(request: ActivityInput):
    activity = next(item for item in request.trip.acts if item.id == request.activityId)
    with weather_context(forecast(request.trip)):
        return alternatives(request.trip, activity)


@app.post("/api/weather", response_model=Weather, response_model_exclude_none=True, responses=ERRORS)
def get_weather(request: WeatherInput):
    return outlook(canonical_destination(request.dest), request.date, range(request.day, request.day + 1))[0]
