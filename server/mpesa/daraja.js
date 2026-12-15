'use strict';

/**
 * Minimal Daraja (M-Pesa) access-token + Lipa na M-Pesa Online (STK Push) client.
 * Stdlib only (Node >= 18 fetch). Credentials come from env, never from the app:
 *   MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY
 *   MPESA_ENV=sandbox|production (default sandbox)
 *   MPESA_CALLBACK_URL=https://<public-host>/api/mpesa/callback
 */

function baseUrl() {
  return process.env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function requireEnv(names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    const err = new Error(`Missing M-Pesa configuration: ${missing.join(', ')}`);
    err.code = 'MPESA_NOT_CONFIGURED';
    throw err;
  }
}

/** Timestamp in Africa/Nairobi time, format YYYYMMDDHHMMSS (Daraja requirement). */
function nairobiTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}${get('month')}${get('day')}${get('hour') === '24' ? '00' : get('hour')}${get('minute')}${get('second')}`;
}

let cachedToken = null;
let cachedTokenExpiresAt = 0;

async function getAccessToken() {
  requireEnv(['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET']);
  if (cachedToken && Date.now() < cachedTokenExpiresAt - 60_000) return cachedToken;
  const basic = Buffer.from(`${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`).toString('base64');
  const res = await fetch(`${baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${basic}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`Daraja token request failed (${res.status}): ${body.errorMessage || body.error || 'unknown error'}`);
  }
  cachedToken = body.access_token;
  cachedTokenExpiresAt = Date.now() + Number(body.expires_in || 3600) * 1000;
  return cachedToken;
}

/**
 * Daraja AccountReference is max 12 chars and TransactionDesc max 13, so the
 * BeHere user id cannot travel through Daraja. The server keeps the
 * CheckoutRequestID -> userId mapping itself (see store.js); Daraja only sees
 * a short opaque reference.
 */
function sanitizeShort(value, max) {
  return String(value || 'BEHERE').replace(/[^A-Za-z0-9]/g, '').slice(0, max) || 'BEHERE';
}

async function stkPush({ phone, amount, transactionDesc }) {
  requireEnv(['MPESA_SHORTCODE', 'MPESA_PASSKEY', 'MPESA_CALLBACK_URL']);
  // Preset destination: MPESA_SHORTCODE is YOUR Paybill (or Till) number,
  // configured once on this server. Customers only enter their phone number
  // and approve with their PIN — BusinessShortCode/PartyB below come from
  // server env, never from the client.
  const shortCode = String(process.env.MPESA_SHORTCODE).trim();
  if (!/^\d+$/.test(shortCode)) {
    const err = new Error('MPESA_SHORTCODE must be your numeric Paybill/Till number.');
    err.code = 'MPESA_NOT_CONFIGURED';
    throw err;
  }
  // Paybill -> CustomerPayBillOnline (default). Till -> set
  // MPESA_TRANSACTION_TYPE=CustomerBuyGoodsOnline in .env.
  const transactionType =
    process.env.MPESA_TRANSACTION_TYPE === 'CustomerBuyGoodsOnline'
      ? 'CustomerBuyGoodsOnline'
      : 'CustomerPayBillOnline';
  const timestamp = nairobiTimestamp();
  const password = Buffer.from(`${shortCode}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64');
  const token = await getAccessToken();

  const payload = {
    BusinessShortCode: shortCode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: transactionType,
    Amount: Math.round(Number(amount)),
    PartyA: phone,
    PartyB: shortCode,
    PhoneNumber: phone,
    CallBackURL: process.env.MPESA_CALLBACK_URL,
    AccountReference: sanitizeShort(transactionDesc, 12),
    TransactionDesc: sanitizeShort(transactionDesc, 13),
  };

  const res = await fetch(`${baseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ResponseCode !== '0') {
    throw new Error(`STK Push rejected (${res.status}): ${body.ResponseDescription || body.errorMessage || 'unknown error'}`);
  }
  return {
    merchantRequestId: body.MerchantRequestID,
    checkoutRequestId: body.CheckoutRequestID,
    customerMessage: body.CustomerMessage || 'STK Push sent. Check your phone and enter your M-Pesa PIN.',
  };
}

module.exports = { getAccessToken, stkPush, nairobiTimestamp };
