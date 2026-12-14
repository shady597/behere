# BeHere — a BePresent-style screen-time app in Expo / React Native

BeHere recreates the core of the **BePresent** screen-time app — timed
Present Sessions, Beast Mode app-blocking, per-app limits/reports, streak
gamification — as an Expo (SDK 58) React Native app for iOS + Android, with
a Supabase cloud backend and **M-Pesa STK Push** (Safaricom Daraja)
subscriptions for Kenya. Independent project, not affiliated with BePresent;
only block devices/apps you own or are authorized to manage.

## What works today

| Area | Status |
|---|---|
| Auth (sign up/in/out) | ✅ Cloud via Supabase Auth when env is set; on-device local demo mode otherwise (password never stored) |
| Present Sessions + Focus/Beast Mode | ✅ In-app timer, XP, history; native shield on dev builds (below) |
| Real app-blocking — Android | ✅ AccessibilityService + BlockActivity in local Expo module (dev build, user enables Accessibility + Usage Access) |
| Real app-blocking — iOS | ⚠️ FamilyControls/ManagedSettings module written; needs Apple-approved Family Controls entitlement + Xcode extension targets for auto-unshield/reports |
| Screen-time reports | ✅ Android UsageStats on dev builds; iOS needs DeviceActivityReport extension; Expo Go/web shows clearly-labelled demo data |
| Cloud sync | ✅ Sessions/usage upsert to Supabase (best-effort) when configured |
| M-Pesa Premium (KES 100/mo) | ✅ STK Push server in `server/mpesa/` — activate with Daraja credentials to go live |

Deferred (not in v1 scope you picked): friend/group sessions, leaderboards,
accountability partners, points-for-rewards shop, per-app daily intentions.

## Run it (demo, no native build)

```bash
cd behere
npm install
npx expo start        # Expo Go (scan QR) or press w/a/i
npm run typecheck
```

In Expo Go/web everything works except real OS blocking and real usage
stats — the UI says so wherever demo data/mode is shown.

## Run it with real blocking (development build)

Expo Go cannot load the native blocker module. Build a dev client:

```bash
# Android (Windows OK with Android SDK, or EAS cloud):
npx eas build --profile development --platform android
# iOS (needs Mac/EAS + Apple Developer team; Family Controls entitlement approval):
npx eas build --profile development --platform ios
```

Then `npx expo start`, connect the dev build, and in **Settings** grant:
Android → Usage Access + Accessibility service; iOS → Screen Time
authorization + choose apps via the system picker on the Sessions tab.
Details and caveats: [`modules/bepresent-blocker/README.md`](modules/bepresent-blocker/README.md).

## Cloud backend (Supabase)

1. Create a project at [supabase.com](https://database.new) (region e.g.
   `eu-west-1`/closest to Kenya: `eu-central-1`).
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor
   (profiles, sessions, daily_usage, payments + RLS owner-only policies).
3. Copy `.env.example` → `.env.local`, set `EXPO_PUBLIC_SUPABASE_URL` +
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, restart Expo.
   (`eas integrations:supabase:connect` can automate this instead.)

With cloud set, sign-up/sign-in use Supabase Auth; without it the app runs
in explicit local demo mode.

## M-Pesa Premium (STK Push)

See [`server/mpesa/README.md`](server/mpesa/README.md) and the step-by-step
[`server/mpesa/DARAJA-SETUP.md`](server/mpesa/DARAJA-SETUP.md). Short version: deploy
`server/mpesa` with Daraja credentials + public HTTPS callback, set
`EXPO_PUBLIC_PAYMENTS_API_URL`, and the Settings tab's “Pay with M-Pesa”
button sends a real STK Push; Premium activates only on Safaricom's callback.

## Project structure

```
src/app/            Expo Router screens (sign-in, Home, Sessions, Reports, Settings)
src/lib/            auth, app state/XP, storage, screenTime bridge, payments, Supabase
modules/bepresent-blocker/   Android Kotlin + iOS Swift native blocker (local Expo module)
server/mpesa/       Daraja STK Push subscription server (Node stdlib, no deps)
supabase/schema.sql Postgres tables + RLS
app.json            Expo config: ids, iOS family-controls entitlement, Android permissions
eas.json            development / preview / production build profiles
```

No `ios/` or `android/` folders are checked in — Expo CNG generates them with
`npx expo prebuild`. Configure native behaviour in `app.json` and the local
module, never by hand-editing generated folders.

## Honest limitations

- Native blocker code is written against SDK 58 APIs but was **not compiled
  on a device in the session it was scaffolded** — first dev-build is a
  debugging milestone (Android Studio/Xcode), expect fixes.
- iOS: entitlement approval + DeviceActivityMonitor/Report + ShieldConfiguration
  extension targets are manual Xcode steps (documented in the module README).
- Android Play: Accessibility API use needs Play Console declaration + review.
- Store billing: check current Apple/Google rules for subscriptions paid via
  M-Pesa in your markets before submitting.
- Local demo auth stores no password and no cloud data — don't present it as real accounts.
