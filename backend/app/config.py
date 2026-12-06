import os
from pathlib import Path

from dotenv import load_dotenv

DEFAULT_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"


def allowed_origins() -> list[str]:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    return [
        origin.strip().rstrip("/")
        for origin in os.getenv("PLANNER_CORS_ORIGINS", DEFAULT_ORIGINS).split(",")
        if origin.strip() and "*" not in origin
    ]
