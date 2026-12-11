# k6 Performance Portal

An enterprise **Performance Testing Results & Analytics Web Portal** (modeled after
RadView WebLOAD Web Dashboard & Analytics) for storing, analyzing, and comparing
[k6](https://k6.io) load test sessions in PostgreSQL.

Built with **Next.js (App Router, Cache Components) + TypeScript + Tailwind CSS v4 +
Recharts + node-postgres**.

## Features

- **Session Explorer** — global workspace / load-test context bar, history grid ordered by
  execution date DESC, filters (date range, status `PASSED` / `SLA_BREACH` / `FAILED`,
  build tag), full KPI columns (peak VUs, throughput, avg/P90/P95/P99 RT, error rate,
  bandwidth, SLA verdict).
- **Single Session Dashboard** — pinned metadata header + 4 tabs:
  1. *Executive Summary* — KPI cards and synchronized, brush-zoomable charts
     (Load & Latency Correlation, Throughput & Errors, status-code distribution).
  2. *Transactions & Endpoints* — sortable/searchable stats grid with inline
     per-transaction latency trend expansion.
  3. *SLA Thresholds & Checks* — target vs actual with margin %, plus k6 check rates.
  4. *Error Log* — grouped by status/endpoint with first/last occurrence and frequency.
- **Regression Comparison Report** — baseline vs 2–4 candidates: executive delta summary
  (absolute + % deltas, red degradation / green improvement), normalized time-series
  overlays aligned by elapsed time (T+0s…), and a transaction regression matrix with
  STABLE / REGRESSION / IMPROVED verdicts.
- **Exports** — CSV downloads (summary, transactions, comparison matrix) and
  print-ready HTML/PDF report views (`/sessions/[id]/report`, `/compare/report`).
- Light + dark themes, high-density enterprise APM styling, table views on every chart.

## Prerequisites

- **Node.js 20+** (developed on Node 26)
- **PostgreSQL 16+** — either via the included `docker-compose.yml` or any local server
- npm

## 1. Database setup

### Option A — Docker (recommended)

```bash
docker compose up -d
```

This starts `postgres:16-alpine` on `localhost:5432` (user/password `postgres`/`postgres`,
database `k6_portal`) and automatically applies `schema.sql` on first boot.

### Option B — local PostgreSQL

Create the database, then let the seed script apply the schema:

```bash
createdb k6_portal   # or: psql -c "CREATE DATABASE k6_portal;"
```

## 2. Configure the connection

Copy the example env file and adjust if needed:

```bash
cp .env.example .env
# default: DATABASE_URL=postgres://postgres:postgres@localhost:5432/k6_portal
```

The portal works with Docker **or** a local PostgreSQL instance through this single
variable.

## 3. Seed the demo dataset

```bash
npm install
npm run db:seed        # applies schema.sql + seed.sql
```

`seed.sql` is generated deterministically by `scripts/generate-seed.ts`
(`npm run db:gen`) — 3 workspaces × 3 test suites × 8 sessions over the past 30 days,
with realistic ramp-up/plateau/ramp-down load profiles, latency spikes at peak VUs,
SLA breaches confined to newer builds, 5–7 named transactions per session, plus
timeseries, SLA thresholds, checks, and error logs. Regenerate + reseed at any time with:

```bash
npm run db:reset
```

## 4. Run the portal

```bash
npm run dev      # development on http://localhost:3000
npm run build    # production build (zero TS/ESLint errors enforced)
npm run start    # serve the production build
```

## Project layout

```
app/                    # App Router pages + API route handlers
  api/workspaces|suites|sessions|sessions/[id]/*|sessions/compare
  compare/, compare/report/, sessions/[id]/, sessions/[id]/report/
components/             # explorer/, session/, compare/, charts/, ui primitives
lib/                    # db pool, typed API client, types, formatters, palette, CSV
schema.sql              # standalone PostgreSQL schema (idempotent)
scripts/                # generate-seed.ts (deterministic demo data), seed.ts
docker-compose.yml      # PostgreSQL 16 with schema auto-apply
```

## API surface

All routes are parameterized SQL via `pg`, returning JSON envelopes:

| Route | Description |
|---|---|
| `GET /api/workspaces` | All workspaces |
| `GET /api/suites?workspaceId=` | Test suites (+ session counts) |
| `GET /api/sessions?suiteId=&from=&to=&status=&buildTag=&limit=` | Session history, date DESC |
| `GET /api/sessions/[id]` | Session detail |
| `GET /api/sessions/[id]/timeseries\|transactions\|sla\|errors` | Per-session analytics |
| `GET /api/sessions/compare?ids=1,2,3&baseline=1` | Multi-session comparison payload |

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev / production build / serve |
| `npm run lint` | ESLint (react-hooks + Next rules) |
| `npm run db:gen` | Regenerate `seed.sql` from the deterministic generator |
| `npm run db:seed` | Apply `schema.sql` + `seed.sql` to `DATABASE_URL` |
| `npm run db:reset` | Regenerate and reseed |