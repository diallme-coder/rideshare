# ConakryGo REST API — v1

Base URL: `https://<host>/api/v1` · JSON in/out · gzip · all amounts in **GNF** (integers, rounded to 500).

## Conventions

| Header | Purpose |
|---|---|
| `Authorization: Bearer <accessToken>` | JWT (15 min). Refresh with `POST /auth/refresh` (rotating refresh token, 30 days). |
| `Accept-Language: fr\|en` | Language of messages & notifications (default `fr`). |
| `X-Low-Data: 1` | Data saver: server strips polylines, images and raw provider payloads from responses. |
| `X-Client: web` | Marks bookings made from the web app (`channel = web`). |

Errors: `{"error": {"code": "VALIDATION_ERROR", "message": "…", "details": {…}}}` with HTTP 400/401/402/403/404/409/429/5xx.
Common codes: `VALIDATION_ERROR`, `OTP_INVALID`, `OUTSIDE_AREA`, `ACTIVE_TRIP`, `RESERVATION_WINDOW`, `TOO_MANY_RESERVATIONS`, `INVALID_TRANSITION`, `BAD_PIN`, `BAD_DELIVERY_CODE`, `OFFER_GONE`, `TRIP_TAKEN`, `CASH_LIMIT`, `INSUFFICIENT_FUNDS`, `PAYMENT_PROVIDER_ERROR`, `MISSING_PERMISSION`.

Phone numbers are accepted as `622 12 34 56`, `0622123456`, `+224622123456` and stored as E.164.

## Example: book a moto-taxi, then a reservation

```http
POST /api/v1/trips
Authorization: Bearer eyJ…
Content-Type: application/json

{
  "service": "moto_taxi",
  "pickup":  { "lat": 9.5420, "lng": -13.6730, "address": "Université Gamal", "landmark": "Entrée principale" },
  "dropoff": { "lat": 9.5880, "lng": -13.6450, "address": "Rond-point Bambeto" },
  "paymentMethod": "orange_money",
  "msisdn": "622123456",
  "promoCode": "BIENVENUE"
}
```
→ `201 {"trip": {"id": "…", "code": "CG-7K2PQX", "status": "searching", "estimated_fare": 17500, "safety_pin": "4821", …}}`

Add `"scheduledFor": "2026-12-08T07:30:00Z"` (between tomorrow 00:00 and now + 7 days, Conakry = UTC) to reserve instead:
→ `201 {"trip": {"status": "requested", "scheduled_for": "2026-12-08T07:30:00Z", "surge_multiplier": 1, …}}`

## Realtime (Socket.IO, same host)

Connect with `auth: { token: <accessToken> }`. Client → server: `trip:join {tripId}`, `trip:leave`, `driver:location {lat,lng,heading}` (throttled to 1 / 2 s).
Server → client: `trip:offer`, `trip:offer_closed`, `trip:updated`, `trip:cancelled`, `trip:rider`, `driver:location`, `payment:action`, `payment:updated`,
`order:new`, `order:updated`, `notification`, and for staff `sos:new`, `dispute:new`, `dispute:sla_breached`, `driver:document`.

## SMS grammar (short code 1414)

```
TAXI Bambeto A Kaloum                 → quote, reply OUI to confirm
MOTO Madina A Kipé DEMAIN 8H30        → reservation (also APRES DEMAIN 7H, LE 12/12 9H15)
CONFORT Taouyah A Aéroport            → comfort ride
COLIS Madina A Kipé 622123456         → package; recipient receives the delivery code
STATUT [ref] · ANNULER [ref] · AIDE · LANG EN
English: TAXI Kipe TO Airport TOMORROW 7:15 · YES · NO · STATUS · CANCEL · HELP
```

## Endpoints (147)

### Public (no auth unless noted)

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/config` |  | Client config: services, payment methods, call-center & SMS numbers, Maps browser key |
| `GET` | `/services` |  |  |
| `GET` | `/zones` |  |  |
| `GET` | `/landmarks` |  | Conakry landmark autocomplete (`?q=bambeto`) |
| `GET` | `/locate?lat=&lng=&lang=` |  | Address for a point picked on the map: nearest landmark ("Près de Marché Madina"), or Google street address when `GOOGLE_MAPS_SERVER_KEY` is set |
| `POST` | `/quotes` |  | Fare estimates for every ride product |
| `GET` | `/merchants` |  | Browse merchants (`category`, `q`, `lat`, `lng`) |
| `GET` | `/merchants/:id` |  |  |
| `GET` | `/track/:token` |  | Public live-trip page data for shared links |

### Authentication

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/auth/otp/request` |  | Send 6-digit SMS code |
| `POST` | `/auth/otp/verify` |  | Sign in / sign up (customer, driver, merchant owner) |
| `POST` | `/auth/login` |  | Staff sign-in (email or phone + password) |
| `POST` | `/auth/refresh` |  | Rotate refresh token |
| `POST` | `/auth/logout` |  |  |

### Current user

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/me` |  |  |
| `PATCH` | `/me` |  |  |
| `POST` | `/me/devices` |  |  |
| `DELETE` | `/me/devices` |  |  |
| `GET` | `/me/places` |  | Home first, then work, then other places |
| `POST` | `/me/places` |  | `kind` = `home`, `work` or `other` (default). Home and work are single slots: posting again moves them and keeps a custom name |
| `PATCH` | `/me/places/:id` |  | Rename (`label`) and/or move (`address` + `lat` + `lng`, optional `landmark`) |
| `DELETE` | `/me/places/:id` |  | Clears a home/work slot or removes another place |
| `GET` | `/me/emergency-contacts` |  |  |
| `POST` | `/me/emergency-contacts` |  |  |
| `DELETE` | `/me/emergency-contacts/:id` |  |  |
| `GET` | `/me/wallet` |  |  |
| `GET` | `/me/notifications` |  |  |
| `POST` | `/me/notifications/read-all` |  |  |
| `POST` | `/me/notifications/:id/read` |  |  |
| `GET` | `/me/trips` |  |  |
| `GET` | `/me/orders` |  |  |
| `POST` | `/me/firebase-token` |  | Firebase custom token for private Storage uploads |
| `DELETE` | `/me` |  |  |

### Trips — customer (rides, moto, packages, reservations)

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/trips` |  | Book a ride / moto / package; `scheduledFor` makes a reservation |
| `GET` | `/trips/reservations/window` |  | Reservation window (tomorrow → +7 days) |
| `GET` | `/trips/reservations` |  | Upcoming reservations |
| `PATCH` | `/trips/:id/schedule` |  | Reschedule a reservation |
| `GET` | `/trips/:id` |  |  |
| `POST` | `/trips/:id/cancel` |  |  |
| `POST` | `/trips/:id/pay` |  | Collect mobile-money/wallet payment after completion |
| `POST` | `/trips/:id/tip` |  |  |
| `POST` | `/trips/:id/rate` |  |  |
| `POST` | `/trips/:id/sos` |  | SOS: alert ops + SMS emergency contacts |
| `POST` | `/trips/:id/share` |  | Create a 6-hour live tracking link |
| `POST` | `/trips/:id/riders/respond` |  |  |
| `GET` | `/trips/:id/fellow-riders` |  |  |

### Food & shopping orders — customer

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/orders/quote` |  |  |
| `POST` | `/orders` |  |  |
| `GET` | `/orders/:id` |  |  |
| `POST` | `/orders/:id/cancel` |  |  |
| `POST` | `/orders/:id/rate` |  |  |

### Driver (role `driver`)

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/driver/me` |  |  |
| `POST` | `/driver/onboarding` |  |  |
| `POST` | `/driver/vehicles` |  |  |
| `POST` | `/driver/documents` |  |  |
| `POST` | `/driver/status` |  | Go online / offline |
| `POST` | `/driver/location` |  | REST location heartbeat (low-data) |
| `GET` | `/driver/offers/current` |  |  |
| `POST` | `/driver/offers/:id/accept` |  | Accept dispatch offer (atomic) |
| `POST` | `/driver/offers/:id/decline` |  |  |
| `POST` | `/driver/trips/:id/:step` |  | `arriving` · `arrived` · `start` (PIN) · `complete` (package OTP) · `cancel` |
| `GET` | `/driver/trips` |  |  |
| `GET` | `/driver/earnings` |  |  |
| `POST` | `/driver/wallet/top-up` |  | Settle cash commission by mobile money |
| `POST` | `/driver/payouts` |  |  |

### Merchant portal (owner/staff permissions)

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/merchant/register` | `merchant.own.manage` |  |
| `GET` | `/merchant/me` |  |  |
| `PATCH` | `/merchant/me` | `merchant.own.manage` |  |
| `GET` | `/merchant/categories` |  |  |
| `POST` | `/merchant/categories` | `merchant.own.menu` |  |
| `GET` | `/merchant/products` |  |  |
| `POST` | `/merchant/products` | `merchant.own.menu` |  |
| `PATCH` | `/merchant/products/:id` | `merchant.own.menu` |  |
| `DELETE` | `/merchant/products/:id` | `merchant.own.menu` |  |
| `GET` | `/merchant/orders` |  |  |
| `POST` | `/merchant/orders/:id/status` | `merchant.own.orders` |  |
| `GET` | `/merchant/analytics` | `merchant.own.analytics` |  |
| `GET` | `/merchant/wallet` | `merchant.own.analytics` |  |
| `POST` | `/merchant/payouts` | `merchant.own.manage` |  |
| `GET` | `/merchant/staff` | `merchant.own.manage` |  |
| `POST` | `/merchant/staff` | `merchant.own.manage` |  |

### Payments & webhooks

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/payments/webhooks/orange-money` |  | Orange Money notification (verified by notif_token + status re-check) |
| `POST` | `/payments/webhooks/mtn-momo` |  | MTN MoMo callback (shared secret + status re-check) |
| `PUT` | `/payments/webhooks/mtn-momo` |  | MTN MoMo callback (shared secret + status re-check) |
| `GET` | `/payments/:id` |  |  |
| `POST` | `/payments/:id/refresh` |  |  |
| `POST` | `/payments/top-up` |  |  |

### Disputes — users

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/disputes` |  |  |
| `GET` | `/disputes` |  |  |
| `GET` | `/disputes/:id` |  |  |
| `POST` | `/disputes/:id/messages` |  |  |

### SMS booking webhook

| Method | Path | Permission | Notes |
|---|---|---|---|
| `POST` | `/sms/inbound` |  | Inbound SMS from gateway (`?secret=`) |

### Call center

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/callcenter/customers` | `users.read` |  |
| `POST` | `/callcenter/quote` | `trips.book_on_behalf` |  |
| `POST` | `/callcenter/trips` | `trips.book_on_behalf` | Book on behalf of a caller (now or reservation); SMS confirmation |
| `POST` | `/callcenter/trips/:id/cancel` | `trips.book_on_behalf` |  |
| `POST` | `/callcenter/calls` | `calls.log` |  |
| `GET` | `/callcenter/calls` | `calls.log` |  |

### Admin dashboard (staff roles)

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/admin/overview` | `analytics.read or trips.read` |  |
| `GET` | `/admin/live` | `trips.read` |  |
| `GET` | `/admin/users` | `users.read` |  |
| `PATCH` | `/admin/users/:id/status` | `users.manage` |  |
| `GET` | `/admin/drivers` | `drivers.read` |  |
| `GET` | `/admin/drivers/:id` | `drivers.read` |  |
| `GET` | `/admin/drivers/:id/documents/:docId/url` | `drivers.verify` | 10-minute signed URL to view a document (audited) |
| `POST` | `/admin/drivers/:id/documents/:docId/review` | `drivers.verify` |  |
| `POST` | `/admin/drivers/:id/approve` | `drivers.verify` |  |
| `POST` | `/admin/drivers/:id/suspend` | `drivers.suspend` |  |
| `POST` | `/admin/drivers/:id/reinstate` | `drivers.suspend` |  |
| `GET` | `/admin/merchants` | `merchants.read` |  |
| `PATCH` | `/admin/merchants/:id` | `merchants.approve` |  |
| `GET` | `/admin/trips` | `trips.read` |  |
| `GET` | `/admin/trips/:id` | `trips.read` |  |
| `POST` | `/admin/trips/:id/cancel` | `trips.manage` |  |
| `POST` | `/admin/trips/:id/redispatch` | `trips.manage` |  |
| `GET` | `/admin/disputes` | `disputes.read` |  |
| `GET` | `/admin/disputes/:id` | `disputes.read` |  |
| `POST` | `/admin/disputes/:id/assign` | `disputes.handle` |  |
| `POST` | `/admin/disputes/:id/messages` | `disputes.handle` |  |
| `POST` | `/admin/disputes/:id/escalate` | `disputes.handle` |  |
| `POST` | `/admin/disputes/:id/resolve` | `disputes.resolve` | Close dispute with optional wallet refund / driver suspension |
| `GET` | `/admin/sos` | `sos.handle` |  |
| `POST` | `/admin/sos/:id/:action` | `sos.handle` |  |
| `GET` | `/admin/payments` | `payments.read` |  |
| `POST` | `/admin/payments/:id/refund` | `payments.refund` |  |
| `GET` | `/admin/payouts` | `payouts.approve` |  |
| `POST` | `/admin/payouts/:id/review` | `payouts.approve` |  |
| `GET` | `/admin/promos` | `promos.manage` |  |
| `POST` | `/admin/promos` | `promos.manage` |  |
| `PATCH` | `/admin/promos/:id` | `promos.manage` |  |
| `POST` | `/admin/notifications/broadcast` | `notifications.broadcast` |  |
| `GET` | `/admin/ratings` | `users.read` |  |
| `PATCH` | `/admin/ratings/:id` | `users.manage` |  |
| `GET` | `/admin/analytics` | `analytics.read` |  |

### Super admin

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/super/roles` | `roles.manage` |  |
| `PUT` | `/super/roles/:role/permissions` | `roles.manage` | Replace a role's permission set |
| `PUT` | `/super/users/:id/overrides` | `roles.manage` | Per-user permission grants/revocations |
| `GET` | `/super/staff` | `roles.manage` |  |
| `POST` | `/super/staff` | `roles.manage` |  |
| `PATCH` | `/super/staff/:id` | `roles.manage` |  |
| `GET` | `/super/pricing` | `pricing.manage` |  |
| `PUT` | `/super/pricing` | `pricing.manage` |  |
| `GET` | `/super/zones` | `zones.manage` |  |
| `POST` | `/super/zones` | `zones.manage` |  |
| `PATCH` | `/super/zones/:id` | `zones.manage` |  |
| `GET` | `/super/settings` | `settings.manage` |  |
| `PUT` | `/super/settings/:key` | `settings.manage` |  |
| `GET` | `/super/audit` | `audit.read` |  |
| `GET` | `/super/system` | `settings.manage` |  |

### Account approvals and messages

Every new account goes through the approval steps of its type (`approval_steps`). Default steps:

| Account | Steps (who decides) | Total processing time |
|---|---|---|
| Customer | none: approved as soon as the phone number is verified | immediate |
| Driver | Documents (`drivers.verify`, 48 h) → Legal check (`applications.legal_review`, 72 h) → Final approval (`applications.approve`, 24 h) | 6 business days |
| Merchant | Legal documents: RCCM, tax ID, contract (`applications.legal_review`, 72 h) → Store check (`merchants.approve`, 48 h) → Final approval (`applications.approve`, 24 h) | 6 business days |
| Staff | Contract & confidentiality (`applications.legal_review`, 48 h) → Management approval (`roles.manage`, 24 h) | 3 business days |

Messages (SMS + push + in-app, in the person's language) come from templates the legal team (role `legal`) writes:
`received` (with `{{processing_time}}` and `{{reference}}`), `info_requested`, `approved` (congratulations), `rejected`, `deactivated` (with `{{reason}}`), `reactivated`.

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/admin/approvals?status=open&accountType=&mine=1&q=` | `applications.read` | Queue; `mine=1` = steps I can decide; overdue steps first |
| `GET` | `/admin/approvals/:id` | `applications.read` | Steps, decisions, driver documents, `canDecide` |
| `POST` | `/admin/approvals/:id/decide` | permission of the current step | `decision` = `approved` / `info_requested` / `rejected`; `note` required unless approving |
| `POST` | `/admin/approvals/:id/resume` | `applications.read` | Missing information received on the applicant's behalf |
| `GET` | `/admin/approval-steps` | `applications.read` | |
| `PUT` | `/super/approval-steps/:accountType` | `roles.manage` | Replace the steps; refused while applications wait on a removed step |
| `GET` | `/admin/templates` | `templates.manage` or `applications.read` | With SMS length/parts and allowed placeholders |
| `PUT` | `/admin/templates/:id` | `templates.manage` | Unknown placeholders refused; previous wording kept as a version |
| `GET` | `/admin/templates/:id/versions` | `templates.manage` or `applications.read` | |
| `POST` | `/admin/templates/preview` | `templates.manage` or `applications.read` | Renders with sample values |

Deactivating an account (user status, driver suspend, merchant status, staff status) requires a reason, which is sent in the `deactivated` message.

### Roles and access levels

| Role (code) | Access level | Main permissions | Demo login |
|---|---|---|---|
| Super Admin (`super_admin`) | Full system access | everything | superadmin@demo.gn |
| Admin (`admin`) | Daily operations | everything except pricing, zones, settings, roles, audit, legal steps, message wording | admin@demo.gn |
| Operations Manager (`operations_manager`) | Drivers & trips | trips (view, manage, book), drivers (view, suspend), SOS, disputes, ops analytics | operations@demo.gn |
| Dispatcher (`call_center_agent`) | Manual booking & support | book for callers, reassign/cancel trips, SOS, call log | dispatcher@demo.gn |
| Finance Manager (`finance`) | Payments & commissions | payments, refunds, payouts, finance analytics, commission rates | finance@demo.gn |
| Marketing Manager (`marketing_manager`) | Promotions & referrals | promo codes, broadcasts, referral programme | marketing@demo.gn |
| Driver Manager (`driver_manager`) | Driver onboarding | driver documents step, suspend/reinstate drivers | drivermanager@demo.gn |
| Merchant Manager (`merchant_manager`) | Stores & restaurants | store check step, merchant status, merchant complaints | merchantmanager@demo.gn |
| Customer Support (`support_agent`) | Customer assistance | accounts (read), trips, payments (read), disputes, SOS | support@demo.gn |
| Legal (`legal`) | Legal checks & official messages | legal approval steps, message templates | legal@demo.gn |
| Driver (`driver`) | Driver app | — | driver@demo.gn |
| Merchant (`merchant_owner`, `merchant_staff`) | Merchant portal | own store | merchant@demo.gn, staff@demo.gn |
| Customer (`customer`) | Customer app | — | customer@demo.gn |

Super admins can still tick or untick any permission per role (Super Admin → Roles & permissions).

| Method | Path | Permission | Notes |
|---|---|---|---|
| `GET` | `/admin/commissions` | `commissions.manage` or `analytics.finance` | Per service and per merchant |
| `PUT` | `/admin/commissions/services/:service` | `commissions.manage` | `{ commissionPct, zoneId }` |
| `PATCH` | `/admin/merchants/:id` | `merchants.approve` (status) / `commissions.manage` (commission) | |
| `GET` | `/admin/referrals?from=&to=` | `referrals.read` | Totals, top referrers, latest referred sign-ups |

#### Job titles

A staff member can have a job title on top of their system role. Known titles set the role and add the job's extra permissions (as per-person grants); any other title is a free label.

| Job title | System role | Extra permissions | Duties |
|---|---|---|---|
| Driver Success Manager | Driver Manager | `analytics.read` | Recruiting, training, monitoring performance, retaining top drivers |
| Merchant Partnership Manager | Merchant Manager | `analytics.read` | Restaurants, grocery stores, pharmacies, courier partners |
| Customer Success Manager | Customer Support | `disputes.resolve`, `payments.refund`, `users.manage` | VIP customers, complaints, refunds, retention |
| Fleet Manager | Driver Manager | — | Driver vehicles, inspections, insurance tracking, garages |
| Fraud & Safety Officer | Operations Manager | `users.manage`, `audit.read` | Fake bookings, misconduct, customer abuse, safety incidents |
| HR Manager | Customer Support | — | Hiring, payroll, employee records, training (team accounts stay with the Super Admin) |
| Business Development Manager | Marketing Manager | `merchants.read` | Corporate clients, airport, hotels, government contracts |

`POST /super/staff` accepts `jobTitle` (a key above, or any text) and then `role` becomes optional for known titles; `PATCH /super/staff/:id` changes it.
