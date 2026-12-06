# ConakryGo — User flows

## 1. Customer: ride now (app)

```mermaid
sequenceDiagram
  actor C as Customer
  participant App
  participant API
  participant D as Dispatch
  actor Dr as Driver
  C->>App: Où allez-vous ? → picks landmark (Bambeto)
  App->>API: POST /quotes
  API-->>App: Moto 17 500 · Taxi 31 500 · Confort 45 500 GNF
  C->>App: Moto · Orange Money · BIENVENUE → Commander
  App->>API: POST /trips
  API->>D: startDispatch (nearest driver, 20 s)
  D-->>Dr: trip:offer + FCM push
  Dr->>API: POST /driver/offers/:id/accept
  API-->>App: trip:updated(accepted, driver, ETA) → "It's a match!"
  loop every 2 s
    Dr-->>API: driver:location
    API-->>App: driver:location (ETA bubble)
  end
  Dr->>API: arrived → start {pin: 4821}
  Dr->>API: complete
  API->>API: final fare (GPS, ≤ +25 % of estimate)
  API-->>C: MTN/OM payment request (USSD prompt / OM page)
  C->>App: rates ★★★★★ + tip
```

**Edge cases handled**: no driver (radius expands 4 → 8 km, then `no_driver_found` with a retry prompt); driver cancels (auto re-dispatch); customer cancels after the driver waited > 2 min (cancellation fee); wrong PIN (trip cannot start); payment fails (switch to cash or retry; trip stays `payment_status=failed` for ops follow-up).

## 2. Customer: reservation (tomorrow → +7 days)

```mermaid
sequenceDiagram
  actor C as Customer
  participant App
  participant API
  participant Jobs
  C->>App: "Plus tard" / toggle Réserver → Tue 8 Dec · 07:30
  App->>API: GET /trips/reservations/window
  App->>API: POST /trips {scheduledFor}
  API-->>App: status=requested · PIN · no surge
  API-->>C: push "Réservation confirmée" (SMS for SMS/call-center bookings)
  Note over Jobs: T − 60 min
  Jobs-->>C: push/SMS reminder
  Note over Jobs: T − 15 min
  Jobs->>API: startDispatch → normal ride flow
```

Rules: earliest = tomorrow 00:00 Conakry time; latest = now + 7 days; max 3 upcoming per customer; reschedule or cancel free until dispatch (`PATCH /trips/:id/schedule`, `POST /trips/:id/cancel`).

## 3. Customer without data: SMS booking

```
Client → 1414 : MOTO Madina A Kipe
1414 → Client : Moto Marché Madina -> Kipé: environ 12 500 GNF (9 min). Repondez OUI pour confirmer ou NON pour annuler.
Client → 1414 : OUI
1414 → Client : Recherche d'un chauffeur... Ref CG-7K2PQX. Code securite: 4821. Paiement: especes.
1414 → Client : Chauffeur Ibrahima Camara (Haojue HJ125 Rouge, MC 7788 A) arrive dans 3 min. Tel: +224622200002. Ref CG-7K2PQX
1414 → Client : Votre chauffeur Ibrahima Camara est arrive. Donnez le code 4821 au depart.
1414 → Client : Course CG-7K2PQX terminee. Montant: 12 500 GNF. Merci d'avoir choisi ConakryGo!
```
Reservation by SMS: `TAXI Kipe A Kaloum DEMAIN 8H30` → quote with date → `OUI` → confirmation SMS with PIN; reminder SMS 1 h before.

## 4. Call-center booking

1. Agent opens **Admin → Call center**, types the caller's number → screen-pop (name, recent trips, saved places, open disputes).
2. Agent enters pickup/destination as landmarks ("Marché Madina" → "Kipé"), chooses service, *Now* or a reservation slot, payment.
3. **Estimer** reads the fare to the caller; **Réserver et envoyer le SMS** creates the trip (`channel=call_center`), logs the call, and the caller receives ref + PIN by SMS. All later updates go by SMS.

## 5. Package delivery

Sender books with recipient name + phone → recipient gets an SMS with a **4-digit delivery code** → rider picks up (`start`) → at hand-over the rider must enter the recipient's code (`complete {deliveryOtp}`), optional proof photo. Cash-on-delivery amounts are recorded on `package_details`.

## 6. Food & shopping

```mermaid
sequenceDiagram
  actor C as Customer
  participant API
  actor M as Merchant portal
  actor R as Rider
  C->>API: POST /orders (items, delivery point, payment)
  alt mobile money
    API-->>C: approve on phone → webhook → paid
  end
  API-->>M: order:new (kanban "Nouvelles") + push
  M->>API: accepted
  API->>API: create delivery trip (service=food) → dispatch while cooking
  M->>API: preparing → ready
  R->>API: arrived at restaurant → start (order = picked_up)
  R->>API: complete (order = delivered) → merchant wallet credited (subtotal − commission)
```

Rejected/cancelled orders that were prepaid are refunded to the customer wallet automatically.

## 7. Driver onboarding & verification

```mermaid
flowchart LR
  A[OTP sign-up as driver] --> B[Licence, vehicle, services]
  B --> C[Upload: licence · ID · selfie · carte grise · assurance · casier]
  C --> D{Admin review<br/>signed-URL viewer}
  D -- reject with reason --> C
  D -- all approved --> E[Approve driver → push + SMS]
  E --> F[Go online]
  F --> G{Cash commission<br/>> cash_limit?}
  G -- yes --> H[Settle by OM / MoMo top-up]
  G -- no --> I[Receive offers]
```

Expired documents are flagged nightly; expired licences block going online.

## 8. Disputes

User opens a ticket from the trip/order (category + description + photos) → priority & SLA set automatically (safety = urgent 2 h, payment/lost item = high 12 h, others 48 h) → support assigns, chats with the user (internal notes hidden), may **refund to wallet** (needs `payments.refund`) and/or suspend the driver → resolution pushed to the user. Breached SLAs auto-escalate. Low ratings with safety tags open a dispute automatically.

## 9. Payments

| Method | Flow | Confirmation |
|---|---|---|
| Orange Money | API creates Web Payment → app opens `payment_url` → customer enters OM PIN | Orange notification (`notif_token`) **+** `/transactionstatus` check |
| MTN MoMo | API sends `requesttopay` → USSD prompt on the customer's phone → PIN | MTN callback (secret) **+** `GET requesttopay/{id}`; poll every 30 s |
| Cash | Driver collects | Driver completes trip; commission debited from driver wallet |
| Wallet | Instant debit | Immediate |

## 10. Admin & super admin

- **Admin**: live ops overview & map, trips, call center, SOS, driver verification queue, merchants, disputes, payments/refunds, payouts, promos & broadcast, analytics.
- **Super admin**: role-permission matrix, staff accounts, per-user overrides, pricing per service/zone with live simulator, service zones, settings (dispatch, reservations, SMS, low-data, SLA), audit log, system health (DB, Redis, provider configuration).
