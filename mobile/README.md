# ConakryGo mobile apps (Flutter)

| Folder | What |
|---|---|
| `packages/conakrygo_core` | Shared design system (colours, theme, map style), API client with token refresh, models, FR/EN strings, Socket.IO realtime, FCM push registration, common widgets (wallet card, safety PIN, "It's a match!" toast, payment logos…) |
| `customer_app` | Rides, moto-taxi, tricycle, **reservations (tomorrow → +7 days)**, package delivery, food & shopping, wallet & mobile money, ratings, SOS, data saver |
| `driver_app` | Go online, live GPS streaming, offer card with countdown, PIN check at pickup, delivery OTP, earnings, cash-commission settlement, document upload for verification |

## First-time setup

```bash
cd mobile
# 1. Generate android/ and ios/ and wire the Google Maps key (kept out of git)
MAPS_API_KEY=your-google-maps-key python3 scripts/setup_platforms.py

# 2. Firebase (push notifications + private document storage)
#    Add android/app/google-services.json and ios/Runner/GoogleService-Info.plist to each app,
#    or run `flutterfire configure` inside each app folder.
#    Deploy storage rules:  firebase deploy --only storage  (rules in firebase/storage.rules)

# 3. Run against your API
cd customer_app && flutter run --dart-define=API_BASE=https://conakrygo-api.onrender.com
cd ../driver_app && flutter run --dart-define=API_BASE=https://conakrygo-api.onrender.com
```

The Maps key is written to `android/local.properties` and `ios/Flutter/Maps.xcconfig`, both ignored by git.
In the Google Cloud console, restrict the key to **Maps SDK for Android / iOS** and to the app package
names `gn.conakrygo.conakrygo_customer` and `gn.conakrygo.conakrygo_driver` (plus your SHA-1 signing fingerprints).

## Built for Guinea

- **Data saver** (`Profil → Économie de données`): no map tiles, coarse GPS (50 m), long-polling realtime, smaller uploads, server strips heavy JSON fields (`X-Low-Data: 1`).
- **No data at all?** The API error screen points to SMS booking (`TAXI Kipé A Kaloum` → 1414) and the call center.
- Landmark-based search (quartier + repère) rather than street numbers.
- Amounts in GNF, rounded to 500 GNF. French by default, English available.

## CI

`.github/workflows/ci.yml` runs `flutter pub get` + `flutter analyze` on both apps and the core package.
