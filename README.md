# MeterMitra — Pune & PCMC Auto-Rickshaw Fare Companion

Mobile-first React + TypeScript + Express monorepo helping Pune & PCMC auto-rickshaw passengers check official RTO fares, discover nearby shared-auto stands, record video/voice evidence, extract trip facts with `gemini-3.8-flash`, and share a formatted WhatsApp complaint to Pune RTO (`8275330101`).

## Core Principle: "Gemini reads, code calculates"

- **All fare math & verdict logic** lives deterministically in [`shared/fareEngine.ts`](./shared/fareEngine.ts) and [`shared/puneTariff.json`](./shared/puneTariff.json) (imported by both `/web` and `/server`).
- **Gemini (`gemini-3.8-flash`)** never calculates fares—it only extracts observed facts (`vehicle_number`, `amount_demanded`, `transcript_summary`, `issue_type`, `needs_retake`) from evidence, drafts numbered complaints from already-confirmed fields, and explains pre-computed breakdowns.

## Architecture

```text
+-------------------------------------------------------------------+
|  Browser (/web — React + Vite + Tailwind + @vis.gl/react-google-maps)
|  - GPS watchPosition + IndexedDB MediaRecorder + Web Speech mr-IN
|  - navigator.canShare({ files }) / wa.me fallback + .vcf helper
+-------------------------------+-----------------------------------+
                                | Same-origin /api/* (Vite proxy in dev)
+-------------------------------v-----------------------------------+
|  Node 20 + Express (/server)                                      |
|  - helmet, 30 req/min rate limit, 1 MB JSON, 25 MB multer memory  |
|  - GET  /api/health              -> { ok: true, model }           |
|  - GET  /api/geocode/reverse     -> Google Geocoding + Pune clamp |
|  - POST /api/route               -> Google Routes API DRIVE/WALK  |
|  - GET  /api/stands/nearby       -> Haversine <= 1.5 km + WALK    |
|  - POST /api/evidence/extract    -> Gemini 3.8 Flash + Zod + tier |
|  - POST /api/complaint/draft     -> Server-gated RTO draft        |
|  - POST /api/fare/explain        -> 2-3 sentence explanation      |
|  - Serves /web/dist static SPA in production                      |
+-------------------------------+-----------------------------------+
                                |
+-------------------------------v-----------------------------------+
|  Shared (/shared)                                                 |
|  - puneTariff.json (1 Sep 2026 Pune & PCMC RTO tariff)            |
|  - fareEngine.ts (calcFare, verdict, evidenceTier, canComplain)   |
+-------------------------------------------------------------------+
```

## Data Sources & Sample Disclaimer

- **Official Tariff (`shared/puneTariff.json`)**: Pune & PCMC auto-rickshaw tariff effective `2026-09-01` (`₹30` first `1.5 km`, `₹2` per `100 m`, `+25%` night surcharge `00:00–05:00`, `+₹3` per big bag `60×40 cm+`, `+15%` fair-range tolerance).
- **Shared Auto Stands (`server/data/shareStands.json`)**: Seeded Pune Metro & FC Road stands. **All shared-auto per-seat fares are marked `isSample: true` and displayed as sample estimates — always verify on the stand's RTO chart.**

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | Google AI / Gemini API key for `gemini-3.8-flash` |
| `MAPS_SERVER_KEY` | Server only | Google Cloud key for Routes API & Geocoding API |
| `VITE_MAPS_BROWSER_KEY` | Browser build | HTTP-referrer-restricted key for Maps JS + Places |
| `VITE_DEMO_MODE` | Browser build | Set `true` to route WhatsApp to `VITE_DEMO_WHATSAPP` |
| `VITE_DEMO_WHATSAPP` | Browser build | Demo WhatsApp number when `VITE_DEMO_MODE=true` |
| `PORT` | Server | HTTP port (default `8080`) |

## Local Development

```bash
npm install
npm test
npm run dev
```

- Web runs on `http://127.0.0.1:5173` (proxies `/api/*` to `:8080`).
- Server runs on `http://127.0.0.1:8080`.

## Production & Google Cloud Run Deploy

```bash
npm run build
npm start
```

Deploy a single Cloud Run container in Mumbai (`asia-south1`):

```bash
gcloud run deploy metermitra \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=...,MAPS_SERVER_KEY=...
```

*(Pass `VITE_MAPS_BROWSER_KEY` via Cloud Build `--build-arg` if baking browser maps into the container image.)*
