from . import groq_intents
from .agent import present
from .models import TripState
from .modifications import Intent, Refused, apply_intent, chat


def interpret(trip: TripState, text: str, day: int):
    mode = groq_intents.status()
    if mode == "rules":
        notice = "AI is unavailable. Used the rule-based assistant." if groq_intents.enabled() else None
    else:
        try:
            result = groq_intents.classify(text, trip, day)
        except groq_intents.GroqUnavailable:
            mode = "rules"
            notice = "AI is unavailable. Used the rule-based assistant."
        except groq_intents.IntentRefused as error:
            return mode, None, None, str(error), False
        else:
            if result.status == "explain":
                return mode, None, None, " ".join(present(trip).insights), True
            if result.status == "clarify":
                return mode, None, None, "Please clarify the change, the day, or the new total budget.", False
            if result.status == "unsupported":
                return mode, None, None, "I can only apply supported itinerary and budget changes. Please rephrase the full request.", False
            try:
                updated, decisions = execute(trip, result.actions, day)
            except Refused as error:
                return mode, None, None, str(error), False
            return mode, updated, decisions, None, False
    if text.strip().casefold().rstrip("?.!") in {"explain my plan", "explain this plan", "why this plan"}:
        explanation = " ".join(present(trip).insights)
        return mode, None, None, " ".join(part for part in (notice, explanation) if part), True
    try:
        updated, decisions = chat(trip, text, day)
    except Refused as error:
        return mode, None, None, " ".join(part for part in (notice, str(error)) if part), False
    return mode, updated, decisions, notice, False


def execute(trip: TripState, actions: list[groq_intents.Action], day: int):
    decisions = []
    protected = {}
    updated = trip
    order = {"stay": 0, "rain": 2, "cheaper": 3, "budget": 4}
    for action in sorted(actions, key=lambda action: order.get(action.kind, 1)):
        target = action.day
        if target is None and action.kind in {"adventure", "less_adventure", "food", "culture"}:
            target = day
        if action.kind == "stay" and updated.keepStay:
            continue
        before = {item.id: item for item in updated.acts}
        updated, events = apply_intent(updated, Intent(action.kind, target, action.budget), day)
        after = {item.id: item for item in updated.acts}
        if any(after.get(item_id) != value for item_id, value in protected.items()):
            raise Refused("The requested changes would undo each other. Try a different budget or scope.")
        if action.kind in {"adventure", "less_adventure", "relax", "rain", "culture", "food"}:
            protected.update({item_id: item for item_id, item in after.items() if before.get(item_id) != item})
        decisions.extend(event for event in events if event.kind != "shortfall")
    original_locks = {item.id: item for item in trip.acts if item.lock}
    if {item.id: item for item in updated.acts if item.lock} != original_locks:
        raise Refused("The request could not be applied while keeping locked activities.")
    if (trip.keepStay or any(action.kind == "stay" for action in actions)) and (
        updated.tier != trip.tier or not updated.keepStay
    ):
        raise Refused("The request could not be applied while keeping accommodation.")
    validated = TripState.model_validate(updated.model_dump(by_alias=True))
    return validated, unique_decisions(decisions)


def unique_decisions(decisions):
    return list({decision.model_dump_json(): decision for decision in decisions}.values())
