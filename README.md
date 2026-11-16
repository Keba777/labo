# Labo

**Instruments, reagents and samples, accounted for.**

Labo is a lab management system for university and research labs. It handles instrument booking with training gates, a chemical and reagent ledger, sample storage down to the freezer-box cell, maintenance, incidents, reports, and an audit trail that cannot be quietly edited.

> Final-year project · Next.js 15 · React 19 · Express 5 · MongoDB 7 · Redis · Docker

---

> **Windows users:** see [docs/Labo-Run-on-Windows.pdf](docs/Labo-Run-on-Windows.pdf) for a step-by-step guide from a fresh PC.

## Run it

### Everything in Docker (recommended)

```bash
docker compose up --build -d
docker compose exec api node dist/seed.js    # demo data (drops the labo database)
```

| Service | URL |
|---|---|
| App (nginx → web + api) | http://localhost:8090 |
| Mailpit (captured emails) | http://localhost:8036 |
| MongoDB (replica set `rs0`) | localhost:27037 |
| Redis | localhost:6399 |

### Local development

```bash
docker compose up -d mongo redis mailpit     # infrastructure only

cd apps/api && npm i && npm run seed
npm run dev            # API on :4200
npm run dev:worker     # background jobs (reminders, no-shows, email)

cd apps/web && npm i && npm run dev          # web on :3200 (proxies /api → :4200)
```

### Demo accounts

All passwords are `labo1234`. The login page also has one-click buttons for each account.

| Email | Role |
|---|---|
| hanna@labo.dev | Administrator (both labs) |
| yonas@labo.dev | Lab manager (Molecular Biology Lab), researcher in the Analytical Chemistry Lab |
| meron@labo.dev | Technician |
| dawit@labo.dev | Researcher |
| liya@labo.dev | Student |
| rahel@labo.dev | Auditor (read-only) |

---

## What it does

| Area | Highlights |
|---|---|
| **Bookings** | Drag-to-book resource timeline. Server-side rules: session length, buffer, days ahead, opening hours, approval, training. Weekly recurrence. Check-in/out; missed sessions become no-shows after a grace period and lower the user's reliability score. Approvals inbox with J/K/A/R keyboard triage. |
| **Instruments** | Asset tags, QR labels, calibration schedule (overdue blocks booking), 30-day usage chart, certified users, maintenance history. |
| **Training** | People × instruments certification matrix. Certifications expire, and renewal or revocation notifies the user. |
| **Inventory** | Stock is never edited. It is derived from an append-only movement ledger (receive / consume / adjust / dispose) per lot. GHS hazard pictograms, expiry and low-stock alerts, storage-incompatibility warnings, reagent cost charged to projects. |
| **Samples & storage** | Location tree (room → freezer → rack → box). Drag-and-drop box grid with one tube per cell, enforced by a unique index. Chain of custody, aliquots with lineage, CSV import validated all-or-nothing. |
| **Projects** | Members, lab notebook entries, and a cost roll-up (instrument hours × rate + reagents) against the budget. |
| **Maintenance** | Kanban. A blocking ticket takes the instrument offline and cancels future bookings, notifying the people affected. Resolving it brings the instrument back. |
| **Incidents** | Spills, exposures and near misses, with corrective actions. An incident cannot close while actions are open. |
| **Reports** | Weekday × hour utilisation heatmap, top instruments, weekly hours vs no-shows, stock value. CSV exports guarded against formula injection. |
| **Audit** | Hash-chained log. `Verify chain` recomputes every SHA-256 and reports the exact entry that was edited or deleted. |
| **Everywhere** | ⌘K command palette, G-key navigation, QR scanning from a phone camera, live updates over Socket.io, dark mode, mobile layout, print-friendly labels. |

---

## Architecture

```
               ┌──────────── nginx :8090 ────────────┐
               │  /            /api, /socket.io       │
               ▼                     ▼                │
        Next.js (web)  ──rewrite──▶ Express API ──────┼──▶ MongoDB (replica set: transactions)
        React 19, TanStack Query     REST + Socket.io │
                                     │      ▲         │
                                     ▼      │ redis adapter / emitter
                                   Redis ◀──┴── Worker (BullMQ)
                                                 ├─ no-show sweep (60 s)
                                                 ├─ booking reminders (5 min)
                                                 ├─ compliance: expiring certs, lots, calibration (hourly)
                                                 └─ email queue → SMTP (Mailpit in dev)
```

```
apps/
  api/   src/{config,lib,middleware,models,modules}, worker.ts, seed.ts, test/
  web/   src/{app,components,features,lib}; app/(auth), app/(app), app/page.tsx (landing)
infra/nginx/      reverse proxy with websocket upgrade
scripts/smoke.sh  36-check end-to-end API test
docs/             planning documents
```

### Engineering decisions worth defending

- **No double bookings under concurrency.** Each booking runs inside a MongoDB transaction that first does `$inc` on the instrument's `bookingSeq`. Two concurrent requests for the same instrument then write-conflict: the loser retries, sees the winner's booking and gets `409 SLOT_TAKEN`. `scripts/smoke.sh` fires 12 parallel requests at one slot and asserts that exactly one succeeds.
- **The ledger is the truth.** Inventory quantities only change through `StockMovement` rows. A conditional `$inc` (`quantity >= n`) makes over-consumption impossible even under races.
- **Tamper-evident audit.** `hash = sha256(prevHash + stableStringify(entry))` with a unique `seq`. Deleting or editing a row in the database breaks the chain at that point.
- **Auth.** A short-lived JWT access cookie, plus a rotating httpOnly refresh token with reuse detection: replaying an old token revokes the whole session family. Passwords are hashed with argon2id. CSRF is blocked by requiring a custom header on every mutation. Login is rate-limited. Request bodies are sanitised against `$`-operator injection.
- **RBAC per lab.** Permissions such as `booking:approve` and `inventory:write` come from the user's role *in the current lab* (`X-Lab-Id`). They are checked on every route; the UI only hides what the API would refuse anyway.
- **Realtime without coupling.** The API and worker publish through Redis (`@socket.io/redis-emitter`), so background jobs can push to browsers and the API can scale horizontally.

---

## Tests

```bash
cd apps/api && npm test          # vitest: booking rules, state machine, hash chain, permissions, CSV
./scripts/smoke.sh               # end-to-end against a running API (auth, CSRF, race, gates, ledger, grid)
cd apps/web && npx tsc --noEmit  # typecheck the frontend
```

---

## Design

The goal was software that looks like it belongs in a lab, not a template: *a lab notebook that meets an instrument panel.*

- Paper `#F6F5F1` and ink `#14151A` with one signal colour, orange `#E8590C`, used only for "live", "yours" and calls to action.
- Instrument Serif for page titles, Geist for UI, Geist Mono for every code, quantity and timestamp.
- Hairline borders instead of drop shadows, a 6 px radius, and specimen-tag badges for identifiers.
- Real GHS hazard diamonds, top-down cryovial caps in the box grid, and hatched rows for instruments under maintenance.
- Duotone photography from the National Cancer Institute (Unsplash).
- Motion is functional: GSAP ScrollTrigger and Lenis on the landing page, Motion springs in the app. All of it respects `prefers-reduced-motion`.
