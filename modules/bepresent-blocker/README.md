# bepresent-blocker (local Expo module)

Native screen-time blocking for BeHere. JS app code goes through
`src/lib/screenTime.ts`; this module is the native implementation behind it.

## Android (Kotlin) — `android/`

- `BepresentBlockerModule.kt` — Expo module `BepresentBlocker`:
  `getStatus`, `requestAuthorization`, `startBlocking`, `stopBlocking`,
  `getUsageReport(days)`, `openUsageAccessSettings`, `openAccessibilitySettings`.
- `FocusAccessibilityService.kt` — AccessibilityService (declared in the library
  `AndroidManifest.xml`) that watches **window-state changes only**
  (`canRetrieveWindowContent=false`: no screen content, text, or keystrokes)
  and launches `BlockActivity` when a blocked package is foregrounded during a
  session.
- `BlockActivity.kt` — native blocking screen. Beast Mode swallows Back and has
  no exit button.
- `SessionStore.kt` — SharedPreferences bridge between JS calls and the service.
  Beast Mode lock is checked natively (`isBeastLocked`).
- Reports use `UsageStatsManager` (`INTERVAL_DAILY` foreground totals +
  `ACTIVITY_RESUMED` event counts). Requires the user to grant **Usage Access**
  in system Settings.

Play Store note: the Accessibility API is restricted — you must declare the
exact use case in Play Console (`AccessibilityService` declaration + prominent
disclosure). Expect review scrutiny; sideload/dev builds are unaffected.

## iOS (Swift) — `ios/`

- `BepresentBlockerModule.swift` — Expo module `BepresentBlocker`:
  `getStatus` / `requestAuthorization` (FamilyControls `AuthorizationCenter`),
  `presentAppPicker` (system `FamilyActivityPicker`; tokens stay native),
  `startBlocking` / `stopBlocking` (`ManagedSettingsStore` shield +
  `DeviceActivityCenter` scheduling), `getUsageReport` returns `[]` (see below).
- Requires the **Family Controls entitlement**
  (`com.apple.developer.family-controls`, already declared in `app.json`
  `ios.entitlements`) **approved by Apple for your App ID** before a signed
  build can use Screen Time APIs. Apply via the Apple Developer portal
  (Capabilities → Family Controls) — approval is not instant.
- iOS does not expose raw per-app minutes to the main app. Real report UI needs
  a **DeviceActivityReport extension** target, and auto-lifting the shield when
  the app is closed needs a **DeviceActivityMonitor extension** target whose
  `intervalDidEnd` clears the `behere.session` ManagedSettings store. CNG /
  `expo prebuild` will not create extension targets for you: add them in Xcode
  (File → New → Target → DeviceActivity Monitor / Report Extension), add them
  to the `.xcodeproj` via your own config plugin if you prebuild in CI, and
  share the `behere.session` store name + (for report data) an App Group.
  Until then, JS calls `stopBlocking` when the on-device timer completes, which
  clears the shield.
- Shield configuration UI (what the user sees when opening a shielded app) is
  provided by a **ShieldConfiguration** extension target — also Xcode-only.

## Building

These are unverified-on-device scaffolds written against Expo SDK 58 APIs
(`expo-modules-core` 58.x). To build a development client:

```bash
cd behere
npx expo prebuild --clean        # generates ios/ + android/ (CNG; do not hand-edit)
npx eas build --profile development --platform android   # or: npx expo run:android with Android SDK
npx eas build --profile development --platform ios       # macOS/Xcode or EAS cloud; needs Apple team + entitlement
```

After changing files in this module, re-run prebuild/pod install as needed and
rebuild the development client — Expo Go cannot load this module.
