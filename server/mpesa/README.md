# BeHere payments server (M-Pesa Daraja STK Push)

Activates **BeHere Premium** (KES 100/month) when a customer pays with M-Pesa. The mobile app
(`src/lib/payments.ts`) only ever calls this server — Daraja consumer
key/secret/passkey live here, never in the app.

> **New here?** Follow the step-by-step walkthrough in
> [`DARAJA-SETUP.md`](./DARAJA-SETUP.md) — portal setup, HTTPS callback tunnel,
> sandbox test, Supabase wiring, and production go-live, with troubleshooting.

## Setup (Safaricom Daraja)

1. Create an app at <https://developer.safaricom.co.ke> and enable the
   **Lipa na M-Pesa Online** product. Sandbox gives you test credentials +
   the sandbox shortcode `174379` and passkey.
2. Copy `.env.example` to `.env` (or export the vars) and fill in sandbox
   values first:
   - `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` — from your Daraja app
   - `MPESA_SHORTCODE` — your Till/Paybill shortcode (`174379` in sandbox)
   - `MPESA_PASSKEY` — sandbox passkey provided by Safaricom for the shortcode
   - `MPESA_CALLBACK_URL` — **public HTTPS** URL Safaricom can reach, e.g.
     `https://api.behere.example.com/api/mpesa/callback`. During local dev use
     a tunnel (ngrok/cloudflared) — `localhost` callbacks never arrive.
3. (Optional, recommended) Set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`
   so a successful callback sets `profiles.subscription_status='active'` and
   `premium_until = now + 30 days`. The service-role key is a full-access
   secret: server env only, never in the app, never commit it.
4. Run:

```bash
cd behere/server/mpesa
cp .env.example .env   # then edit; note: this server doesn't auto-load .env — export vars or use `node --env-file=.env server.js`
node --env-file=.env server.js
```

Point the app at it with `EXPO_PUBLIC_PAYMENTS_API_URL=https://<your-host>`
in `behere/.env.local`, rebuild/restart Expo so the env is picked up.

## Going live (production)

- Buy/assign a real Till or Paybill shortcode, complete Daraja **go-live**
  for the app (business verification by Safaricom), and switch credentials +
  `MPESA_ENV=production`.
- Amount is already pinned server-side (`PREMIUM_PRICE_KES`); the destination
  Paybill is preset via `MPESA_SHORTCODE` — customers only enter their phone
  number. See `DARAJA-SETUP.md` §3A.
- Restrict `ALLOWED_ORIGIN` to your app/known origins, put the server behind
  HTTPS, and replace the JSON-file store (`store.js`) with Postgres if you
  run more than one instance.
- Remember store/policy rules: selling app subscriptions on iOS may require
  Apple In-App Purchase/Google Play Billing for digital goods in many
  regions — check current store policies for Kenya before shipping; M-Pesa
  STK Push is commonly used for web/KE-local flows and alternative billing
  where permitted.

## Flow

1. App → `POST /api/mpesa/stk-push {phone, amount, accountReference}` →
   server gets a Daraja access token, sends STK Push, stores
   `CheckoutRequestID → userId` pending record, returns ids to the app.
2. Customer approves with M-Pesa PIN on their phone.
3. Safaricom → `POST /api/mpesa/callback` → server marks paid (ResultCode 0;
   1032 = user cancelled) and activates Premium in Supabase.
4. App polls `GET /api/mpesa/status/:checkoutRequestId` until paid/failed.

Sandbox test numbers: use the Daraja sandbox phone credentials shown in your
app dashboard (e.g. a `2547...` test MSISDN) — real PIN entry is simulated
on sandbox.
