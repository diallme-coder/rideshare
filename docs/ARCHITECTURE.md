# ConakryGo — Architecture

## 1. Context

ConakryGo serves Greater Conakry (Kaloum, Dixinn, Matam, Ratoma, Matoto, then Dubréka & Coyah) where:

- most riders use Android phones on 2G/3G with expensive data, and many have **no smartphone at all**;
- payments are mostly **cash**, **Orange Money** and **MTN Mobile Money**;
- addresses are given by **quartier + landmark** ("rond-point Bambeto", "face Mosquée de Dixinn"), not street numbers;
- the working languages are French (default) and English, with call-center support in Pular, Malinké and Soussou.

Every design decision below follows from those constraints.

## 2. System overview

```mermaid
flowchart LR
  subgraph Clients
    CA[Customer app<br/>Flutter]:::app
    DA[Driver app<br/>Flutter]:::app
    WEB[Web apps<br/>customer · driver · merchant · admin · super admin]:::app
    SMS[Basic phones<br/>SMS 1414]:::ext
    CALL[Callers<br/>Call center]:::ext
  end

  subgraph Platform["ConakryGo API (Node.js · Express · Socket.IO)"]
    REST[REST /api/v1]
    RT[Realtime<br/>Socket.IO + Redis adapter]
    DISP[Dispatch<br/>sequential offers]
    PAY[Payments<br/>OM · MoMo · cash · wallet]
    BOT[SMS bot]
    JOBS[Jobs<br/>reconcile · reservations · SLA]
  end

  PG[(PostgreSQL 16)]
  RD[(Redis<br/>GEO · locks · pub/sub)]
  FB[Firebase<br/>FCM push · Storage]
  GM[Google Maps<br/>Directions · Geocoding · JS/SDK]
  OM[Orange Money<br/>Web Payment API]
  MOMO[MTN MoMo<br/>Collections · Disbursements]
  SMSGW[SMS gateway<br/>Orange SMS / Africa's Talking / Twilio]

  CA & DA & WEB --> REST
  CA & DA & WEB <--> RT
  SMS --> SMSGW --> BOT
  CALL --> WEB
  REST --> PG
  RT --> RD
  DISP --> RD
  DISP --> PG
  PAY --> OM & MOMO
  REST --> GM
  REST --> FB
  BOT --> SMSGW
  JOBS --> PG
  classDef app fill:#EAF7EF,stroke:#23A35E;
  classDef ext fill:#FEF3E2,stroke:#F2A93B;
```

| Layer | Technology | Why |
|---|---|---|
| Mobile apps | Flutter 3 (customer, driver) + shared `conakrygo_core` package | One codebase for Android (≈95 % of the market) and iOS; low-end Android performance |
| Web apps | Vanilla JS + one CSS design system, no build step, served by the API | ~60 KB total, loads on 2G, works offline after first load (service worker) |
| API | Node.js 22, Express, zod validation, pino logs | Fast to evolve, huge ecosystem for payment/SMS providers |
| Realtime | Socket.IO (websocket → long-polling fallback) + Redis adapter | Long-polling survives flaky 2G links; Redis adapter scales horizontally |
| Database | PostgreSQL 16 | Transactions for money, constraints for state, views for analytics |
| Cache / geo | Redis (`GEOADD`/`GEOSEARCH`, locks) — optional in dev (in-memory fallback) | Nearest-driver search in < 5 ms |
| Push & files | Firebase Cloud Messaging, Firebase Storage (private) | Free tier, reliable on Android |
| Maps | Google Maps SDK/JS + Directions + Geocoding, Conakry landmark dictionary | Landmarks work offline and for SMS |

## 3. Backend modules (`backend/src`)

```
config.js            env config (all secrets from env, none in git)
db.js                pg pool + tx() helper
lib/                 phone (+224), money (GNF, 500 rounding), geo, landmarks, reservations, cache (Redis/in-memory), errors, logger
rbac/permissions.js  single source of truth for roles → permissions
middleware/          auth (JWT + RBAC + per-user overrides), validation, low-data, rate limits, audit
services/
  pricing.js         pure fare engine (base + km + min, surge cap, promo, commission)
  tripState.js       state machine: who may move a trip from which state to which
  dispatch.js        nearest-first sequential offers, radius expansion, acceptance-rate tracking
  trips.js           quote, create (incl. reservations), transition, settlement, final fare from GPS
  orders.js          food & shopping orders, merchant workflow, delivery leg
  payments/          Orange Money, MTN MoMo, wallet, refunds, reconciliation
  ledger.js          append-only wallet ledger (drivers, merchants, customers)
  payouts.js         driver/merchant withdrawals (MoMo disbursement, OM manual)
  notifications.js   in-app + FCM push + SMS, FR/EN templates
  sms/               parser (FR/EN grammar), bot (conversation), gateway (providers)
  maps.js            Directions/Geocoding with cache and offline estimate fallback
routes/              auth, me, public, trips, orders, driver, merchant, payments, disputes, sms, callcenter, admin, superadmin
sockets/             authenticated Socket.IO: rooms user:, trip:, merchant:, staff:ops
jobs/scheduler.js    payment reconciliation, reservation release & reminders, stale drivers, dispute SLA, cleanup
```

### Trip state machine

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> searching: dispatch (now, or 15 min before a reservation)
  requested --> cancelled_by_customer
  searching --> accepted: driver accepts offer
  searching --> no_driver_found: radius & offers exhausted
  accepted --> driver_arriving
  accepted --> arrived
  driver_arriving --> arrived
  arrived --> in_progress: driver enters rider's 4-digit PIN
  in_progress --> completed: (package: recipient OTP)
  accepted --> cancelled_by_driver --> searching: auto re-dispatch
  accepted --> cancelled_by_customer
  arrived --> cancelled_by_customer: fee after grace period
  arrived --> cancelled_by_driver: no-show
  in_progress --> cancelled_by_admin
  completed --> [*]
```

### Dispatch

1. Trip enters `searching`. Candidates = Redis `GEOSEARCH` on the service's key within 4 km (fallback: SQL bounding box on `drivers.current_lat/lng`).
2. Filter: approved, online, right vehicle kind, not on a job, and — for cash trips — cash-commission debt under the driver's limit.
3. Offer to the **nearest** driver only, 20 s window (configurable in `app_settings.dispatch`). Decline/timeout → next driver; radius grows ×1.5 up to 8 km; max 6 offers → `no_driver_found`.
4. Accept is atomic (`UPDATE … WHERE status='searching'`) and guarded by a Redis key, so two drivers can never get the same trip. A unique partial index also prevents one driver holding two active jobs.

### Reservations (scheduled rides)

- Window: **from 00:00 tomorrow (Conakry time, UTC+0) up to now + 7 days**; max 3 upcoming per customer (`app_settings.reservations`).
- Priced at booking time **without surge**; the PIN is issued immediately.
- Bookable in the apps (Now / Réserver toggle), by phone (call-center form) and by SMS (`TAXI Kipé A Kaloum DEMAIN 8H30`).
- Jobs: reminder push/SMS **60 min** before, release to dispatch **15 min** before. Reservations can be rescheduled (`PATCH /trips/:id/schedule`) or cancelled free of charge until dispatch.

### Money

- All amounts are `BIGINT` GNF, rounded to 500 GNF.
- **Cash**: driver collects the fare; platform commission is *debited* from the driver wallet (may go negative). Drivers above their `cash_limit` cannot go online until they settle by Orange Money/MTN MoMo top-up.
- **Mobile money / wallet**: platform collects; driver wallet is *credited* fare − commission when the trip is completed **and** the payment is confirmed.
- Provider callbacks are never trusted alone: every webhook triggers an authoritative status check (`/transactionstatus` for Orange, `GET requesttopay/{id}` for MTN). A reconciliation job re-checks pending payments every 30 s.
- Refunds go to the customer's ConakryGo wallet instantly (no provider fees); payouts use MTN Disbursements or a recorded Orange Money back-office transfer.

## 4. Data model (PostgreSQL)

See [`database/schema.sql`](../database/schema.sql) — 43 tables, validated on PostgreSQL 16.

```mermaid
erDiagram
  users ||--o| drivers : "is"
  drivers ||--o{ vehicles : owns
  drivers ||--o{ driver_documents : uploads
  users ||--o{ trips : books
  drivers ||--o{ trips : drives
  trips ||--o| package_details : has
  trips ||--o{ trip_events : history
  trips ||--o{ trip_locations : breadcrumbs
  trips ||--o{ trip_offers : dispatch
  trips ||--o{ trip_riders : "shared ride"
  merchants ||--o{ products : sells
  users ||--o{ orders : places
  merchants ||--o{ orders : receives
  orders ||--o| trips : "delivery leg"
  orders ||--o{ order_items : contains
  trips ||--o{ payments : paid_by
  orders ||--o{ payments : paid_by
  wallets ||--o{ ledger_entries : records
  wallets ||--o{ payouts : withdraws
  trips ||--o{ ratings : rated
  trips ||--o{ disputes : contested
  disputes ||--o{ dispute_messages : thread
  users ||--o{ notifications : receives
  users ||--o{ audit_logs : acts
```

Key integrity rules enforced **in the database**: E.164 phones, one active job per driver (partial unique index), order totals (`CHECK total = subtotal + fees − discount`), wallet owner XOR, idempotency keys on payments, rating range, one rating per trip per rater.

## 5. Security

- **Auth**: customers/drivers/merchants by SMS OTP (6 digits, HMAC-hashed, 5 attempts, rate-limited); staff by email + bcrypt password. JWT access tokens (15 min) + rotating refresh tokens (hashed in DB, revocable).
- **RBAC**: 31 permissions × 9 roles; super admins edit role permissions and per-user overrides in the UI; every privileged action is written to `audit_logs`.
- **PII**: rider PIN hidden from drivers; driver documents in a private bucket, viewed only through 10-minute signed URLs (and the view itself is audited); phone numbers masked in logs; account deletion anonymises the user.
- **Webhooks**: SMS and MoMo callbacks require a shared secret (timing-safe compare); Orange notifications are matched by `notif_token` then re-verified.
- **Headers**: Helmet CSP, CORS allow-list, request size limits, rate limits on OTP/login/API/webhooks.
- **Secrets**: only in environment variables (Render dashboard / `.env`, never committed). The Google Maps browser key is served at runtime from `/config.js` and must be **HTTP-referrer restricted**.

## 6. Low-data & offline strategy

| Technique | Where |
|---|---|
| `X-Low-Data: 1` header → server strips polylines, images, raw payloads | API middleware |
| SVG/placeholder map instead of tiles | web + Flutter |
| Long-polling instead of websockets, 15–30 s REST heartbeats | Socket.IO client, driver app |
| gzip on every response, ~60 KB web bundle, service-worker shell cache | API, web |
| Landmark search (no geocoding round-trip) | search screens, SMS bot |
| SMS booking + call center for users without data | `/sms/inbound`, call-center console |

## 7. Scaling path

| Stage | Load | Setup |
|---|---|---|
| Launch | < 5 k trips/day | 1 API instance (Render Starter), Postgres Basic, Redis Starter |
| Growth | 5–50 k trips/day | 2–4 API instances behind the load balancer (Redis adapter + locks already in place), Postgres read replica for analytics, partition `trip_locations` monthly |
| Scale | 50 k+ | Split dispatch & realtime into their own services (same code modules), queue (BullMQ) for notifications, regional failover |

The code is already multi-instance safe: dispatch locks and offers live in Redis, jobs take a distributed lock per tick, and a sweeper recovers searches orphaned by an instance restart.
