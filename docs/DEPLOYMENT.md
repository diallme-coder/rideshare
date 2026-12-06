# ConakryGo — Deployment & operations

## Local

```bash
cp backend/.env.example backend/.env       # fill in keys (never commit .env)
docker compose up --build                  # Postgres + Redis + API on http://localhost:8080
# Web apps:  /  ·  /app/  ·  /driver/  ·  /merchant/  ·  /admin/  ·  /super/
# First super admin:
docker compose exec api sh -c "SUPER_ADMIN_EMAIL=you@x.gn SUPER_ADMIN_PHONE=620000001 SUPER_ADMIN_PASSWORD='a long passphrase' node scripts/create-super-admin.js"
```

Without Docker: Node 22 + PostgreSQL 14+ → `cd backend && npm install && npm run db:setup && npm run dev`.

## Render (production)

1. In Render: **New → Blueprint** → select this repository → `render.yaml` creates `conakrygo-api`, `conakrygo-db`, `conakrygo-redis`.
2. Fill the `sync: false` secrets in the dashboard:
   - `PUBLIC_BASE_URL` (e.g. `https://conakrygo-api.onrender.com` or your domain)
   - `GOOGLE_MAPS_BROWSER_KEY` — restrict by **HTTP referrer** to your domain; APIs: Maps JavaScript API
   - `GOOGLE_MAPS_SERVER_KEY` — a *separate* key restricted to Directions + Geocoding APIs
   - `FIREBASE_SERVICE_ACCOUNT` (JSON or base64), `FIREBASE_STORAGE_BUCKET`
   - Orange Money: `OM_CLIENT_ID`, `OM_CLIENT_SECRET`, `OM_MERCHANT_KEY`, `OM_COUNTRY_PATH` (from Orange onboarding)
   - MTN MoMo: `MOMO_COLLECTION_*` (and `MOMO_DISBURSEMENT_*` for automatic payouts)
   - Orange SMS: `ORANGE_SMS_CLIENT_ID`, `ORANGE_SMS_CLIENT_SECRET`, `ORANGE_SMS_SENDER_ADDRESS`
3. Deploy. `preDeployCommand` runs migrations and seeds reference data (demo data off via `SEED_DEMO=false`).
4. Create the first super admin from the Render shell (command above).

### Provider callbacks to register

| Provider | URL |
|---|---|
| Orange Money `notif_url` | sent automatically: `{PUBLIC_BASE_URL}/api/v1/payments/webhooks/orange-money` |
| MTN MoMo callback host | `{PUBLIC_BASE_URL}` (callback URL is sent per request with `?secret=MOMO_CALLBACK_SECRET`) |
| SMS gateway inbound | `{PUBLIC_BASE_URL}/api/v1/sms/inbound?secret=SMS_WEBHOOK_SECRET` |

### Go-live checklist

- [ ] `NODE_ENV=production`, `OTP_DEV_ECHO=false`, strong `JWT_SECRET`
- [ ] MoMo `MOMO_TARGET_ENV=mtnguineaconakry`, `MOMO_CURRENCY=GNF`, production base URL; OM production country path and `OM_CURRENCY=GNF`
- [ ] Maps keys restricted (referrer / app signature / API list) and billing alerts set
- [ ] Firebase Storage rules deployed (`mobile/firebase/storage.rules`)
- [ ] SMS short code / sender ID approved by the operator; ARPT/regulatory registration as required
- [ ] Pricing reviewed in **Super admin → Tarification**; dispatch & reservation settings reviewed
- [ ] Backups: Render Postgres daily backups + point-in-time recovery enabled
- [ ] Uptime check on `/health`; log drain configured

## Observability

- Structured JSON logs (pino) with secrets/phones redacted; slow queries (> 500 ms) logged as warnings.
- `/health` (DB check) for load balancers; **Super admin → System health** shows DB, Redis and provider configuration.
- Business KPIs: `v_daily_kpis`, `v_payment_mix`, `v_channel_mix` views power the admin analytics.

## Render free tier (shared database)

For a demo, ConakryGo can run on Render's free plan and share an existing free Postgres database.
All its tables go into their own schema, so other apps in that database are not touched.

| Setting | Value |
|---|---|
| Runtime / plan / region | Node, Free, same region as the database |
| Build command | `cd backend && npm install --omit=dev` |
| Start command | `cd backend && npm run start:render` (migrations, seed and optional super-admin bootstrap, then the server; free plans have no pre-deploy step) |
| Health check | `/health` |

Environment variables (in addition to the ones in `backend/.env.example`):

- `DATABASE_URL`: the database's **Internal Database URL**, with `DATABASE_SSL=false`.
- `DATABASE_SCHEMA=conakrygo`: the schema that holds every ConakryGo table.
- `SMS_PROVIDER=console`: until an SMS gateway is set up; login codes are then printed in the service logs.
- `DEMO_PASSWORD`: optional. When set (with `SEED_DEMO=true`), one demo account per role signs in with this password: `customer@demo.gn`, `driver@demo.gn`, `moto@demo.gn`, `merchant@demo.gn`, `staff@demo.gn`, `support@demo.gn`, `dispatcher@demo.gn`, `operations@demo.gn`, `marketing@demo.gn`, `drivermanager@demo.gn`, `merchantmanager@demo.gn`, `finance@demo.gn`, `legal@demo.gn`, `admin@demo.gn`, `superadmin@demo.gn`. Remove the variable and redeploy to switch these logins off.
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD` (12+ characters): optional. When set, the first super admin is created or updated at boot. Remove `SUPER_ADMIN_PASSWORD` afterwards.

Limits of the free plan: the service sleeps after 15 minutes without traffic (the first request then takes about a minute), background jobs such as reservation reminders run only while it is awake, and a free database expires after 30 days.
