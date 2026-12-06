# ConakryGo 🇬🇳

**Rides, moto-taxis, package delivery, food & shopping for Conakry — built for Guinea.**
Orange Money · MTN MoMo · cash · French & English · works on 2G (data saver), by **SMS (1414)** and by **phone (call center)**.

<p>
<img src="docs/screenshots/customer-home.png" width="200" alt="Customer home">
<img src="docs/screenshots/customer-reserve.png" width="200" alt="Choose a ride with reservation">
<img src="docs/screenshots/customer-driver-arriving.png" width="200" alt="Driver arriving">
<img src="docs/screenshots/driver-offer.png" width="200" alt="Driver offer">
</p>
<img src="docs/screenshots/admin-overview.png" width="820" alt="Admin dashboard">

## What's inside

| Component | Path | Stack |
|---|---|---|
| **API** (REST + realtime + jobs) | [`backend/`](backend) | Node.js 22, Express, Socket.IO, PostgreSQL, Redis, Firebase Admin |
| **Database** | [`database/schema.sql`](database/schema.sql), [`seed.sql`](database/seed.sql) | PostgreSQL 14+ (43 tables, analytics views) |
| **Customer app** | [`mobile/customer_app`](mobile/customer_app) · web [`web/app`](web/app) | Flutter + Google Maps · vanilla JS PWA |
| **Driver app** | [`mobile/driver_app`](mobile/driver_app) · web [`web/driver`](web/driver) | Flutter + Geolocator + Firebase Storage |
| **Merchant portal** | [`web/merchant`](web/merchant) | live order kanban, menu & stock, analytics, payouts |
| **Admin dashboard** | [`web/admin`](web/admin) | live ops map, verification, disputes, **call-center booking**, finance, promos, analytics |
| **Super admin panel** | [`web/super`](web/super) | roles & permissions matrix, staff, pricing, zones, settings, audit, system health |
| **Docs** | [`docs/`](docs) | [Architecture](docs/ARCHITECTURE.md) · [API (147 endpoints)](docs/API.md) · [User flows](docs/USER_FLOWS.md) · [Wireframes](docs/WIREFRAMES.md) · [Notifications](docs/NOTIFICATIONS.md) · [Design system](docs/DESIGN_SYSTEM.md) · [Deployment](docs/DEPLOYMENT.md) |

## Features

- **Services**: taxi, comfort, moto-taxi, tricycle, package delivery (recipient OTP), food & shopping (merchant workflow + delivery leg), shared rides ("choose a fellow rider").
- **Reservations**: book a ride **from tomorrow up to 7 days ahead** — in the app (Now / Réserver), by SMS (`TAXI Kipé A Kaloum DEMAIN 8H30`) or through the call center. No surge, reminder 1 h before, driver assigned 15 min before, reschedule/cancel free until dispatch.
- **Dispatch**: nearest-driver sequential offers (20 s), radius expansion 4 → 8 km, atomic accept, auto re-dispatch, acceptance/cancellation rates.
- **Safety**: 4-digit rider PIN to start a trip, SOS (ops alert + SMS to emergency contacts with live link), share-trip links, verified drivers, low-rating auto-disputes.
- **Payments**: Orange Money Web Payment, MTN MoMo Collections/Disbursements, cash with driver commission ledger & cash limit, ConakryGo wallet, refunds, payouts, promo codes. Provider callbacks are always re-verified.
- **Inclusion**: SMS booking bot (FR/EN), call-center console with caller screen-pop, landmark-based addressing, data-saver mode, GNF formatting.
- **Ops**: role-based permissions (9 roles × 31 permissions + per-user overrides), driver document verification with signed URLs, dispute desk with SLAs and internal notes, analytics (GMV, funnel, payment mix, channels, zones, peak hours), audit log.

## Quick start

```bash
cp backend/.env.example backend/.env          # add your keys locally (never commit .env)
docker compose up --build                     # → http://localhost:8080
```

Open `http://localhost:8080/` for the app launcher. **No backend?** Serve `web/` with any static server and add `?demo=1` to explore every app with sample data.

Google Maps: put the browser key in `GOOGLE_MAPS_BROWSER_KEY` (served at runtime by `/config.js`, restrict it by HTTP referrer) and the mobile key via `MAPS_API_KEY=… python3 mobile/scripts/setup_platforms.py` (written to git-ignored files).

## Tests

```bash
cd backend && npm install && npm test                                   # unit tests (pricing, state machine, SMS grammar, reservations, RBAC…)
DATABASE_URL=postgres://… npm run db:setup && INTEGRATION=1 npm test    # end-to-end API flows on a real database
```

CI (GitHub Actions) runs lint, migrations, unit + integration tests, web syntax checks and `flutter analyze` for both apps.

## Deploy

[`render.yaml`](render.yaml) provisions the API (which also serves the web apps), PostgreSQL and Redis on Render. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for secrets, provider callbacks and the go-live checklist.
