# ISHAYA · Phase 3

ISHAYA is a React, TypeScript and Vite travel planner backed by a deterministic Python agent. FastAPI handles generation, ranking, budgeting, alternatives, dated forecasts and replanning. Optional Groq intent understanding converts traveller messages into validated actions. Python calculates expenses, selects activities and executes changes. The frontend keeps its Leaflet map, budget charts, PDF export, saved trips, comparison and whole-trip undo. Saved trips remain in browser LocalStorage. Each request sends the trip fields the backend needs to make the decision.

## Run locally on Windows

Use Python 3.13 and Node.js. Open two PowerShell terminals.

**Terminal 1 · FastAPI**

~~~powershell
Set-Location D:\ishaya-phase1\ishaya\backend
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
~~~

**Terminal 2 · Vite**

~~~powershell
Set-Location D:\ishaya-phase1\ishaya
npm install
Copy-Item .env.example .env
npm run dev
~~~

Open [ISHAYA](http://localhost:5173). The root `.env.example` sets `VITE_PLANNER_MODE=remote` and `VITE_API_BASE_URL=http://127.0.0.1:8000`. Use `VITE_PLANNER_MODE=local` and restart Vite to explicitly select the browser demo. Remote request failures appear in the UI. Plans already saved in the browser remain available while the API is offline.

FastAPI serves [interactive API documentation](http://127.0.0.1:8000/docs) and its [OpenAPI schema](http://127.0.0.1:8000/openapi.json). The backend accepts only the frontend origins listed in `PLANNER_CORS_ORIGINS`. The defaults cover localhost and 127.0.0.1 on Vite dev port 5173 and preview port 4173. Add the exact frontend origin if you use another host or port.

## Production frontend deployment

The production frontend is [https://sanjana-jv29.github.io/ISHAYA/](https://sanjana-jv29.github.io/ISHAYA/) and uses the Render API at [https://ishaya.onrender.com](https://ishaya.onrender.com). Production builds use the `/ISHAYA/` base path; local Vite development continues to use `/`.

The GitHub Actions workflow at `.github/workflows/deploy.yml` runs on pushes to `main` and can also be started with **Actions → Deploy to GitHub Pages → Run workflow**. It installs the locked npm dependencies, runs the frontend tests and production build, uploads `dist/` as a Pages artifact, then deploys it. In the repository's **Settings → Pages**, select **GitHub Actions** as the build and deployment source.

The workflow sets `VITE_PLANNER_MODE=remote` and `VITE_API_BASE_URL=https://ishaya.onrender.com` for the production build. These are public frontend settings, not secrets; API keys must remain in the backend's Render environment and must never be added to `VITE_*` variables. Ensure the Render `PLANNER_CORS_ORIGINS` setting includes the origin `https://sanjana-jv29.github.io` (without the `/ISHAYA/` path).

Render may take time to wake after inactivity. Remote planner requests allow up to 90 seconds, then show an error instead of silently changing to demo planning. Existing browser-saved trips remain available if the backend is offline. To use the offline browser demo locally, set `VITE_PLANNER_MODE=local` in `.env` and restart Vite; production remains in remote mode.

## Architecture

| Layer | Responsibilities |
| --- | --- |
| `backend/app/main.py`, `models.py`, `config.py` | FastAPI routes, Pydantic input and output contracts, structured validation errors and the CORS allowlist |
| `backend/app/destinations.py`, `activities.json` | Curated catalogue, approximate coordinates, generic suggestions, illustrative transport allowances and local demo weather |
| `backend/app/scoring.py`, `agent.py` | Preference scoring, itinerary construction, regeneration, alternatives, budget optimization and explanations |
| `backend/app/budget.py`, `modifications.py` | Group expense calculation, supported assistant commands and traveller-directed activity edits |
| `backend/app/groq_intents.py`, `assistant.py` | Strict intent parsing, safe fallback and atomic application of supported action batches |
| `backend/app/weather.py`, `limits.py` | Forecast lookup, bounded caching, weather context and request limits |
| `src/services/api.ts`, `remotePlanner.ts` | Mode selection and typed HTTP transport |
| `src/state/store.tsx`, `src/services/storage.ts` | Commits, undo snapshots, saved-trip migration and browser persistence |

Remote responses carry the Python-calculated expenses, weather results and explanations used by the budget view, comparison and PDF. Older saved trips keep their existing contents and display an estimate from their saved fields until the backend refreshes their expense snapshot. New plans and all remote edits and planning changes go through the API.

## HTTP API

| Method and path | Request body | Response |
| --- | --- | --- |
| `GET /health` | None | Backend status, planner and version |
| `POST /api/generate` | `{from, dest, days, budget, trav, date?, style, stay, interests}` | Trip with activities, expense, insights, weather and decisions |
| `POST /api/modify` | `{trip, action, ...actionFields}` | Changed trip and summary, an explanation alone, or an error. Chat responses include the assistant mode. |
| `POST /api/optimize` | `{trip, budget}` | `{trip, summary}` with estimated before and after totals, decisions, mandatory minimum and shortfall |
| `POST /api/alternatives` | `{trip, activityId}` | Up to three distinct alternatives with their estimated group savings and reasons |
| `POST /api/weather` | `{dest, day, date?}` | Forecast for the trip start date plus day offset, or `status: unavailable` |

`/api/modify` accepts these actions.

| Action | Fields |
| --- | --- |
| `chat` | `text`, `day` for the currently selected day |
| `regenerate`, `weather_adjust` | `day` or `null` for the whole trip. Weather changes require a relevant dated forecast. |
| `lock`, `remove` | `activityId` |
| `edit` | `activityId`, `patch` with name, location, per-person cost and duration |
| `replace` | `activityId`, `item` selected from the current alternatives |
| `inspect` | Trip snapshot to recalculate without recording a change |

Requests accept 1–7 days, 1–10 travellers, and a group budget from INR 2,000 to 10,000,000. The date can be omitted, left blank, or supplied as `YYYY-MM-DD`. HTTP 422 validation errors return `{error, issues}`. Each issue has a path, code and message. Supported chat examples include “Make Day 2 more adventurous”, “Add more local food experiences”, “Make the trip more relaxed”, “Replace expensive activities”, “Make Day 2 suitable for rainy weather”, and “Reduce my budget to ₹15,000 and keep my hotel unchanged”.

## How the agent plans

The agent uses the starting city and destination to select an illustrative route allowance. It uses the group size and budget in the cost score, the selected date for the itinerary's calendar span, and the number of days to allocate morning, afternoon and evening slots. The stay choice sets a preferred tier. Budget and Luxury styles prefer their matching accommodation tiers.

Activity scores are the weighted sum of six factors. Each factor is scaled from 0 to 1.

| Factor | Weight | Calculation |
| --- | --- | --- |
| Interest relevance | 30 | Matching interests mapped to the activity category, capped at two matches. With no interests selected, the factor is 0.5. |
| Style relevance | 20 | Category affinity for the travel style or requested replan focus. |
| Cost fit | 15 | `max(0, 1 − group activity cost / per-slot group budget)`. |
| Weather suitability | 15 | When a forecast indicates wet weather, indoor scores 1, mixed scores 0.6 and outdoor scores 0. Generation and rain adjustments prefer indoor choices that fit. |
| Slot and duration fit | 12 | Matching the candidate's preferred slot multiplies by 1, or 0.6 for another slot. This multiplies `0.7 + 0.3 × unused slot fraction`. Candidates must fit the remaining slot time. |
| Diversity | 8 | `1 / (1 + number of existing activities in the category)`. |

Equal scores prefer curated entries, then the lower cost and the alphabetical activity name. Choices are reproducible for the same trip inputs. Generated trips and activities receive independent IDs. The agent avoids repeats when unused, fitting options exist. Regeneration prefers new options and retains locked activities and days outside the request.

### Expenses and optimization

The backend uses whole INR. Activities and transport are priced per person. Accommodation uses rooms rounded up at two travellers per room, multiplied by nights and the illustrative nightly rate. A one-day trip retains the original planner's one-night assumption. A food activity replaces one of three baseline meals on that day. Any extra food activities count as additional food spend. Local transport is a group allowance, and miscellaneous is 5% of the subtotal, rounded to the nearest rupee. Daily totals include stay, food, local transport and activities. Add the fixed transport and miscellaneous amounts to reconcile with the group total.

When the budget is too low, the agent compares actual group savings from cheaper available activities and any allowed accommodation downgrade. It ranks activity swaps by `(5 + preference and schedule score lost) / saving` and accommodation downgrades by `48 / saving`. It applies the lowest ratio, recalculates and repeats as needed. It preserves locked activities, planned meals and any accommodation tier marked to keep. A higher budget can restore the preferred accommodation tier and pay for better-fitting activities within the new limit. The decision log carries the replacement, reason and estimated group savings or added cost. The response reports both the actual shortfall and the mandatory-cost lower bound when appropriate. The optimizer uses a greedy search, so it can leave a shortfall above that bound when the available replacements do not fit.

## Verification

~~~powershell
# From the repository root
& .\backend\.venv\Scripts\python.exe -m pytest -q backend/tests
npm test
npm run build
npm run test:integration     # Requires FastAPI to be running on port 8000
~~~

The integration test exercises the same TypeScript HTTP client used by Vite. For a backend running on another port, set `VITE_API_BASE_URL` in the terminal before running the integration test.

## Docker preparation

Build the backend with `docker build -t ishaya-planner backend` from the repository root. Run it locally with `docker run --rm -p 8000:7860 ishaya-planner`. The image runs as UID 1000 and listens on port 7860. For a future Hugging Face Docker Space, publish the contents of `backend/` at the Space root, set `sdk: docker` and `app_port: 7860` in the Space README metadata, and configure `PLANNER_CORS_ORIGINS` for the frontend. See the [Hugging Face Docker Spaces documentation](https://huggingface.co/docs/hub/en/spaces-sdks-docker).

Curated activities and approximate coordinates are available for Manali, Goa and Coorg. Other destinations use generic suggestions. Prices, durations and route allowances are planning estimates. Venue availability, live travel times and route calculation are outside this phase. The local demo uses labelled sample weather. Trip storage stays local to this browser.


## Configure Groq

Groq is optional. Leave `GROQ_ENABLED=false` to use the rule-based assistant. To enable it for a development session, in the backend PowerShell terminal set the following before starting Uvicorn. This prompts for the key without printing it or storing it in shell history.

~~~powershell
$env:GROQ_ENABLED = 'true'
$env:GROQ_MODEL = 'openai/gpt-oss-20b'
$env:GROQ_TIMEOUT_SECONDS = '5'
$groqSecret = Read-Host 'Groq API key' -AsSecureString
$env:GROQ_API_KEY = [System.Net.NetworkCredential]::new('', $groqSecret).Password
Remove-Variable groqSecret
~~~

The default model is listed for strict structured outputs in the [Groq model documentation](https://console.groq.com/docs/structured-outputs). A custom model must support strict JSON-schema chat completions. The backend sends the message, trip length and selected day. It validates the response and refuses unsupported, ambiguous or conflicting changes. A successful batch is committed as one undo step. Explanations use Python's existing expense and preference results. If Groq is unavailable, chat labels the response as rule-based and applies only the complete request patterns it recognizes. Timeouts and transient HTTP failures can receive one retry. Long throttling delays trigger fallback.

Example requests include “Reduce my budget to ₹15,000, keep the hotel unchanged and make Day 2 more relaxed”, “Make Day 1 less adventurous”, “Add a food experience on Day 3”, and “Why does this plan fit my interests?” A defined set of intents is supported. Compound requests that cannot be applied together are declined without a partial save.

## Dated forecasts and limits

Open-Meteo uses geocoding and destination-local daily forecasts through the next 15 calendar days after today. Add a state or country for ambiguous names. Goa and Coorg use Panaji and Madikeri as representative locations. Forecasts include the forecast date, daily maximum temperature when available, conditions, precipitation probability when available, source and retrieval time. Missing dates, dates outside the window, and provider failures return a reason with no numeric substitute. See the [forecast API](https://open-meteo.com/en/docs) and [geocoding API](https://open-meteo.com/en/docs/geocoding-api).

The planner uses usable forecasts when generating or changing a trip and suggests indoor options during wet conditions. Opening a saved trip does not change its activities. Applying indoor alternatives requires a user action. Locked outdoor activities are kept with a warning. Forecasts can change, and activity access and conditions still need checking locally. Geocoding and forecast responses are cached in bounded in-memory caches with five-minute buckets.

The API caps request bodies at 256 KiB and assistant messages at 400 characters by default. Per-process rate limiting defaults to 90 API POSTs per minute per client IP, configurable with `PLANNER_REQUESTS_PER_MINUTE`. `PLANNER_MAX_REQUEST_BYTES` controls the body limit. CORS uses the configured origin allowlist. Upstream credentials stay in the backend, and API responses omit raw provider errors.
