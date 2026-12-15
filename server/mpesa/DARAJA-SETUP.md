# Daraja (M-Pesa) setup notes — BeHere Premium at KES 100/month

Walkthrough for getting the STK Push payments server (`server.js` in this
folder) charging real money. Assumes you already have the Supabase side
basically sorted (project created, `supabase/schema.sql` applied) — the
short Supabase wiring checklist is in §6.

How the money flow works, end to end:

```
Phone (BeHere app) ──POST /api/mpesa/stk-push──▶ this server ──STK Push──▶ Safaricom Daraja
        ▲                                                │                      │
        │                                                │                 sends prompt to
        │                                                │                 customer's phone
        └── poll /api/mpesa/status/:id ──────────────────┤                      │
                                                         ▼                      ▼
                                          Safaricom POSTs result ──▶ /api/mpesa/callback
                                                         │
                                                         ▼  (ResultCode 0 only)
                                          Supabase: profiles.premium_until = now + 30 days
```

Golden rules:

- **Daraja keys live only on this server.** Never in the Expo app, never in git.
- **Premium activates only from Safaricom's callback**, keyed by the
  `CheckoutRequestID` this server created. The app can poll status forever —
  it cannot grant itself Premium.
- **The callback URL must be public HTTPS.** Safaricom's servers call it;
  `localhost` and LAN IPs will never receive a callback.

---

## 1. Create a Daraja app and get sandbox credentials (~10 min)

1. Go to <https://developer.safaricom.co.ke> and create/sign in to a developer
   account (verify with your phone/email).
2. **My Apps → Create New App.** Name it `BeHere`, add a short description.
3. On the app page, add the product **"Lipa Na M-Pesa Online"** (this is the
   STK Push product our server uses). You may need to add it from the
   "Add Products" section of the app.
4. Open the app's credentials page and copy:
   - **Consumer Key** → `MPESA_CONSUMER_KEY`
   - **Consumer Secret** → `MPESA_CONSUMER_SECRET`
5. In the sandbox section for Lipa Na M-Pesa Online, copy the test credentials:
   - **Shortcode** (sandbox is `174379`) → `MPESA_SHORTCODE`
   - **Passkey** → `MPESA_PASSKEY`
   - Note the **test phone number(s)** the portal gives you — sandbox
     transactions are simulated against these (see §4).
6. If the portal asks you to register callback/validation URLs for the
   product, use the HTTPS URL from step 2 below. Our server also sends the
   callback URL with every STK Push request, so the two must agree.

> Sandbox is free and moves no real money. You only need a real Till/Paybill
> and go-live approval at the end (§7).

## 2. Expose this server on public HTTPS (required for callbacks)

Safaricom POSTs payment results to `MPESA_CALLBACK_URL`. Pick one:

**Option A — dev tunnel (fastest for testing):**

```bash
# in one terminal: run the server (step 3) first, then tunnel port 8787
ngrok http 8787
# or: cloudflared tunnel --url http://localhost:8787
```

Ngrok prints a public URL like `https://abcd-1-2-3-4.ngrok-free.app`.
Your callback URL is `<that>/api/mpesa/callback`. **Free tunnel URLs change
every restart** — update `.env` and restart the server when they do.

**Option B — deploy (do this before real users):** deploy
`server/mpesa/` anywhere Node ≥ 18 runs with a stable HTTPS hostname
(Render, Railway, Fly.io, a VPS + Caddy/nginx, etc.). Set
`MPESA_CALLBACK_URL=https://<your-domain>/api/mpesa/callback`.
The server keeps state in `data/payments.json` — fine for one small
instance; back that file up or move to Postgres before scaling (paid
records are also mirrored into the Supabase `payments` table when §6 is set).

Two different addresses, don't confuse them:

| Caller | Reaches server via |
|---|---|
| Safaricom (callback) | Public HTTPS URL — tunnel/domain above |
| BeHere app on your phone (`EXPO_PUBLIC_PAYMENTS_API_URL`) | Same public URL works; on the same Wi-Fi a LAN URL also works for app→server calls, but the callback still needs the public one |

## 3. Configure and run the server

```bash
cd behere/server/mpesa
cp .env.example .env
```

Fill `.env` (git-ignored — never commit it):

```ini
MPESA_ENV=sandbox
MPESA_CONSUMER_KEY=<from step 1>
MPESA_CONSUMER_SECRET=<from step 1>
MPESA_SHORTCODE=174379
MPESA_PASSKEY=<from step 1>
MPESA_CALLBACK_URL=https://<your-public-host>/api/mpesa/callback

# Optional but recommended (§6):
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service role secret — server only!>

PREMIUM_PRICE_KES=100
```

Run it (Node ≥ 18; `--env-file` loads `.env`):

```bash
node --env-file=.env server.js
# you should see: behere-payments listening on :8787 / Daraja env: sandbox
```

PowerShell equivalent if you prefer explicit vars:
`$env:MPESA_CONSUMER_KEY="..."; node server.js` (repeat per var).

Then point the app at the server and restart Expo (env vars are baked in
at bundle time — changing them needs a restart, add `--clear` if Metro
seems stale):

```env
# behere/.env.local
EXPO_PUBLIC_PAYMENTS_API_URL=https://<your-public-host>
```

## 3A. Preset Paybill — customers never type your details

Yes: this is the intended setup, and the server is already built for it.

- **Your Paybill number is preset once** in the server's `.env` as
  `MPESA_SHORTCODE` (with its Daraja passkey). It is never sent by the app,
  never shown as an input, and should never be committed to git.
- **The customer only enters their phone number.** The app calls
  `POST /api/mpesa/stk-push {phone}`; the server sends Daraja an STK Push
  with `BusinessShortCode`/`PartyB` = your preset Paybill, the amount pinned
  server-side to `PREMIUM_PRICE_KES` (KES 100 — any amount the client sends
  is ignored), and Daraja prompts the customer's phone for their M-Pesa PIN.
- **Settlement:** successful payments credit the M-Pesa business associated
  with that Paybill/Till shortcode. If your Paybill is bank-linked, funds
  settle to the linked bank account per Safaricom/your bank's terms; a Till
  settles to your M-Pesa business wallet, which you withdraw to bank.
  Reconcile with the M-Pesa receipt numbers stored per payment
  (`payments.mpesa_receipt` + the server store) — the app's opaque
  `AccountReference` is only for display, entitlement mapping uses the
  server-side `CheckoutRequestID → user` record.
- **Paybill vs Till:** Paybill uses `CustomerPayBillOnline` (default here);
  a Till number uses `CustomerBuyGoodsOnline` — set
  `MPESA_TRANSACTION_TYPE=CustomerBuyGoodsOnline` in `.env` for a Till.

⚠️ **Bank paybill caveat:** only a shortcode with Daraja go-live credentials
(consumer key/secret + passkey issued FOR that shortcode) can receive API
STK Pushes. If your bank gave you a collection Paybill number for manual
M-Pesa-menu payments, ask the bank (or Safaricom) to enable it for
"Lipa Na M-Pesa Online / Daraja" and issue its passkey — simply pasting a
bank paybill number into `MPESA_SHORTCODE` with sandbox credentials will be
rejected by Daraja. Manual menu payments to a paybill also can't activate
Premium automatically (no instant callback), which is why the API route
above is the one to use.

### Cards (Visa/Mastercard) — not Daraja

Daraja STK Push charges **M-Pesa wallets only**. Card payments need a
separate gateway account — in Kenya typically **Pesapal**, **Flutterwave**,
or **DPO** — which provides a hosted checkout page/iframe. That is also the
only compliant pattern: customers type card details on the gateway's page,
never in our app or server (collecting raw card numbers would put you under
PCI-DSS obligations). Adding cards later = a second button in Settings that
opens the gateway checkout and activates Premium from the gateway's webhook,
mirroring the M-Pesa callback. Say the word with a Pesapal/Flutterwave
account and that integration can be added the same way.

## 4. Test in sandbox

1. Start the server (§3) and the app (`npx expo start`, dev build or Expo Go
   both fine — payments are plain HTTPS from JS).
2. Sign in, go to **Settings → BeHere Premium**, enter a Safaricom number
   (e.g. the test MSISDN from the Daraja portal, or any `2547…`/`2541…`
   number in sandbox) and tap **Pay KES 100 with M-Pesa**.
3. What to expect in sandbox: **no real charge and no real USSD/PIN prompt on
   a live handset** — Daraja simulates the transaction and sends the callback
   to your server within seconds.
4. Watch the server console: the callback logs
   `callback handling` activity; success = the record flips to `paid`.
5. In the app, polling should resolve to:
   *"✅ Payment confirmed. BeHere Premium is active on your account."*
6. Verify in Supabase (§6): `profiles.premium_until` ≈ now + 30 days,
   `subscription_status = 'active'`, and a row in `payments` with
   `status='paid'`.

Failure cases worth trying once: enter a bad number (app validates locally),
cancel-style flow is sandbox-simulated, and stop the tunnel to watch the
app honestly report "still waiting" instead of granting Premium.

> ⚠️ The app currently sends the amount the server should charge. Before
> real users: pin KES 100 server-side (ignore client amount) — see the note
> in `handleStkPush` in `server.js`.

## 5. Security hardening before production

- **Never** put Daraja keys/passkey or the Supabase service-role key in the
  app bundle, this repo, or screenshots. `.env` is git-ignored; keep it so.
- Restrict `ALLOWED_ORIGIN` from `*` to your app's origin(s).
- Daraja callbacks are unsigned POSTs. Our server only acts on
  CheckoutRequestIDs it created server-side, but before launch add the
  belt-and-braces check: on a `ResultCode 0` callback, also query Daraja's
  STK Push status-query endpoint for that `CheckoutRequestID` and only
  activate if Daraja confirms success. (Not implemented yet — deliberate,
  documented TODO, ~30 lines in `daraja.js`/`server.js`.)
- Rotate keys immediately if any leak; Daraja lets you regenerate secrets
  in the portal.
- Mind the economics: Safaricom charges **per-transaction Daraja fees**
  against your shortcode (check the current tariff in the Daraja portal —
  it changes). At a KES 100/month price point, confirm the fee doesn't eat
  the margin before you market the price.

## 6. Supabase wiring (short checklist)

You said you roughly have this — the payments-relevant minimum:

1. Create the project (region near Kenya, e.g. `eu-central-1`).
2. Run `behere/supabase/schema.sql` in the SQL Editor (creates `profiles`,
   `sessions`, `daily_usage`, `payments`, RLS owner-only policies, and the
   trigger that creates a profile row when a user signs up).
3. App env (`behere/.env.local`): `EXPO_PUBLIC_SUPABASE_URL` +
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable/anon key — safe in
   the app; RLS protects the data).
4. Server env: `SUPABASE_URL` + **`SUPABASE_SERVICE_ROLE_KEY`** (Project
   Settings → API → service_role secret). This bypasses RLS, so server-only.
5. End-to-end check after a sandbox payment: Table Editor → `profiles`:
   your test user's row should show `subscription_status='active'`,
   `premium_until` ~30 days out, `phone` filled; `payments` should have the
   paid row. If Premium doesn't activate but the callback says paid, the
   usual cause is a missing profile row (trigger not applied) or wrong
   service-role key — check the server console error.

## 7. Go live with real money

1. **Get a real shortcode:** register a Till Number (buy goods) or Paybill
   (bill payments) through Safaricom — via your M-Pesa business registration.
   This is a business/KYC process with Safaricom, not something the Daraja
   portal alone grants.
2. **Daraja go-live:** in your Daraja app, submit the go-live form for
   Lipa Na M-Pesa Online with your real shortcode, business details, and
   production callback URL. Safaricom reviews and issues **production
   credentials** (new consumer key/secret and your real passkey/shortcode).
3. Update the server env: production credentials, `MPESA_ENV=production`,
   production `MPESA_CALLBACK_URL`. Restart the server.
4. **Test with real money once:** pay KES 100 from your own Safaricom line to
   your own shortcode through the app. Confirm: PIN prompt appears, money
   lands in your business M-Pesa account, callback marks `paid`, Premium
   activates, and the transaction reconciles in your M-Pesa statement.
5. **Store policy check:** Apple/Google increasingly require in-app purchase
   for digital subscriptions. Confirm the current rules for KE-distributed
   apps before submitting — M-Pesa STK Push may need to be a web/regional
   flow or an approved alternative-billing arrangement depending on market.

## 8. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| App: "Payments server is not configured" | `EXPO_PUBLIC_PAYMENTS_API_URL` unset — set it in `behere/.env.local` and restart Expo (`--clear`). |
| Server returns 503 `Missing M-Pesa configuration` | Missing env vars on the **server** — fill `.env`, restart with `--env-file`. |
| 502 "STK Push rejected" / token errors | Wrong/garbled key, secret, passkey, or shortcode — passkey must belong to that shortcode; sandbox vs production credentials must not be mixed; server clock/timezone handled via Africa/Nairobi timestamp in `daraja.js`. |
| PIN prompt never arrives (sandbox) | Normal — sandbox simulates callbacks; no live prompt. In production, check the number is a real Safaricom line and the shortcode is live. |
| Callback never arrives | Tunnel down, ngrok URL changed, or callback URL not public HTTPS. Test the URL from your phone browser (`https://<host>/health` should return JSON). |
| Callback says paid, app eventually times out | Polling window (8 × 3s) ended; check `/api/mpesa/status/<id>` — Premium activates server-side regardless once the callback lands. |
| Paid, but `premium_until` unchanged | `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` missing/wrong on server, or no `profiles` row for the user (apply `schema.sql` trigger, sign up after applying). Check server console. |
| `permission denied` from Supabase | RLS/grants — schema grants are in `schema.sql`; service-role key bypasses RLS, anon key does not. |

## References

- Daraja developer portal: <https://developer.safaricom.co.ke>
- Lipa Na M-Pesa Online (STK Push) API docs: Daraja portal → API products →
  Lipa Na M-Pesa Online (request/response fields mirror `daraja.js`).
- This repo: `server/mpesa/README.md` (server contract), `src/lib/payments.ts`
  (app client), `supabase/schema.sql` (entitlement storage).
