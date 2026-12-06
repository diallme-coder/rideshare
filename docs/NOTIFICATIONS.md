# ConakryGo — Notifications

Every notification is rendered in the recipient's language (FR/EN, `users.language`), stored in `notifications`
(in-app inbox), and fanned out by channel. Templates live in `backend/src/i18n/index.js`.

| Event (`type`) | Recipient | Push (FCM) | In-app / socket | SMS | Notes |
|---|---|:-:|:-:|:-:|---|
| `trip.offer` | Driver | ✓ (high-priority channel `trip_offers`) | socket `trip:offer` | | 20 s countdown |
| `trip.accepted` | Customer | ✓ | ✓ | SMS/call-center bookings | driver, vehicle, plate, ETA |
| `trip.arrived` | Customer | ✓ | ✓ | SMS/call-center bookings | includes safety PIN |
| `trip.completed` | Customer | ✓ | ✓ | SMS/call-center bookings | fare, rate prompt |
| `trip.cancelled` | Customer / driver | ✓ | ✓ | SMS bookings | also `no_driver_found` |
| `trip.scheduled` | Customer | ✓ | ✓ | SMS/call-center reservations | date, time, PIN |
| `trip.reminder` | Customer | ✓ | ✓ | ✓ | 60 min before a reservation |
| `ride_invite` | Invited rider | ✓ | ✓ | | shared ride |
| package recipient code | Recipient (any phone) | | | ✓ | 4-digit delivery OTP |
| `order.new` | Merchant owner & staff | ✓ | socket `order:new` | | kanban refresh |
| `order.status` | Customer | ✓ | ✓ | | accepted → preparing → ready → picked up → delivered |
| `payment.succeeded` | Payer | ✓ | ✓ | | method & amount |
| `payment.failed` | Payer | ✓ | ✓ | ✓ | suggests cash |
| `driver.approved` | Driver | ✓ | ✓ | ✓ | |
| `driver.document_rejected` | Driver | ✓ | ✓ | ✓ | reason from reviewer |
| `dispute.update` | Ticket owner | ✓ | ✓ | | public replies & resolution |
| SOS | Ops staff + emergency contacts | | socket `sos:new` | ✓ contacts | live tracking link |
| `broadcast` | Segment (role / zone) | ✓ | ✓ | | admin `notifications.broadcast` |
| Staff alerts | Ops room | | `dispute:new`, `dispute:sla_breached`, `driver:document` | | |

**Low-data users**: when `low_data_mode` is on and an SMS template exists, time-critical updates are also sent by SMS.
**SMS encoding**: SMS templates avoid accents so they stay GSM-7 (160 chars/segment) — tested in `backend/tests/unit.test.js`.
**Dead tokens**: FCM `registration-token-not-registered` responses delete the device token automatically.
