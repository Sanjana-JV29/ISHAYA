import os
from collections import OrderedDict
from time import monotonic

from starlette.responses import JSONResponse


def limit_setting(name: str, default: int, minimum: int, maximum: int) -> int:
    try:
        return min(maximum, max(minimum, int(os.getenv(name, str(default)))))
    except ValueError:
        return default


class PlannerLimits:
    def __init__(self, app):
        self.app = app
        self.clients = OrderedDict()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        size_limit = limit_setting("PLANNER_MAX_REQUEST_BYTES", 262144, 1024, 1048576)
        per_minute = limit_setting("PLANNER_REQUESTS_PER_MINUTE", 90, 0, 10000)
        client = (scope.get("client") or ("unknown", 0))[0]
        window = int(monotonic() // 60)
        previous, hits = self.clients.get(client, (window, 0))
        if previous != window:
            hits = 0
        if per_minute and hits >= per_minute:
            await JSONResponse({"error": "Too many planner requests. Try again shortly."}, status_code=429,
                               headers={"Retry-After": "60"})(scope, receive, send)
            return
        self.clients[client] = (window, hits + 1)
        self.clients.move_to_end(client)
        if len(self.clients) > 4096:
            self.clients.popitem(last=False)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > size_limit:
                await JSONResponse({"error": "Planner request exceeds the allowed size."}, status_code=413)(
                    scope, receive, send
                )
                return
            body.extend(chunk)
            if not message.get("more_body"):
                break

        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)
