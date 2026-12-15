'use strict';

/**
 * BeHere payments server — M-Pesa (Daraja) STK Push for Premium subscriptions.
 * Node stdlib only, no dependencies. Run: `node server.js` (see README.md).
 *
 * Endpoints:
 *   GET  /health
 *   POST /api/mpesa/stk-push   { phone: "2547...", amount: 100, accountReference: "<supabase user id>" }
 *   POST /api/mpesa/callback   (Safaricom -> here; activates Premium on ResultCode 0)
 *   GET  /api/mpesa/status/:checkoutRequestId
 *
 * Security rules baked in:
 * - Daraja keys/passkey live ONLY in this server's env (never in the app).
 * - Premium is activated only from the Safaricom callback, keyed by
 *   CheckoutRequestID — never from anything the client claims.
 * - Supabase writes use the service-role key (bypasses RLS) and happen
 *   server-side only, when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
 */

const http = require('http');
const daraja = require('./daraja');
const store = require('./store');

const PORT = Number(process.env.PORT || 8787);
const DEFAULT_PLAN_AMOUNT_KES = Math.round(Number(process.env.PREMIUM_PRICE_KES || 100));
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 64 * 1024) req.destroy(new Error('Request too large'));
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function normalizePhone(input) {
  let digits = String(input || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('0')) digits = `254${digits.slice(1)}`;
  return /^254[17]\d{8}$/.test(digits) ? digits : null;
}

async function supabaseRequest(pathWithQuery, { method, body }) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return { skipped: true };
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${pathWithQuery}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase ${method} ${pathWithQuery.split('?')[0]} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return { skipped: false };
}

/** Premium lasts 30 days per successful STK Push payment. */
async function activatePremium(record) {
  if (!record.userId || record.userId.startsWith('local:')) return;
  const premiumUntil = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await supabaseRequest(`profiles?id=eq.${encodeURIComponent(record.userId)}`, {
    method: 'PATCH',
    body: {
      subscription_status: 'active',
      premium_until: premiumUntil,
      phone: record.phone,
      updated_at: new Date().toISOString(),
    },
  });
  await supabaseRequest('payments', {
    method: 'POST',
    body: {
      user_id: record.userId,
      phone: record.phone,
      amount_kes: record.amount,
      checkout_request_id: record.checkoutRequestId,
      merchant_request_id: record.merchantRequestId,
      mpesa_receipt: record.mpesaReceipt || null,
      result_code: String(record.resultCode ?? ''),
      status: 'paid',
    },
  }).catch((err) => console.error('payments insert failed (non-fatal):', err.message));
}

async function handleStkPush(req, res) {
  const body = await readJsonBody(req).catch((e) => {
    throw Object.assign(e, { statusCode: 400 });
  });
  const phone = normalizePhone(body.phone);
  if (!phone) {
    return sendJson(res, 400, { error: 'Enter a valid Safaricom number, e.g. 0712 345 678.' });
  }
  // Preset pricing: the server always charges exactly the plan price
  // (PREMIUM_PRICE_KES, default KES 100) to the preset Paybill configured in
  // MPESA_SHORTCODE. Any client-supplied amount is ignored — the app only
  // sends the customer's phone number; customers never enter paybill or
  // account details anywhere.
  const amount = DEFAULT_PLAN_AMOUNT_KES;
  if (!Number.isInteger(amount) || amount < 1 || amount > 150000) {
    return sendJson(res, 500, { error: 'Server plan amount is not configured correctly.' });
  }
  const userId = String(body.accountReference || '');
  const result = await daraja.stkPush({
    phone,
    amount,
    transactionDesc: String(body.transactionDesc || 'BeHere Premium'),
  });
  store.createPending({
    checkoutRequestId: result.checkoutRequestId,
    merchantRequestId: result.merchantRequestId,
    userId,
    phone,
    amount,
  });
  return sendJson(res, 200, result);
}

async function handleCallback(req, res) {
  // Always acknowledge quickly with 200: Safaricom retries on failures, and
  // entitlement side effects must not depend on retry behaviour.
  const body = await readJsonBody(req).catch(() => ({}));
  const callback = body?.Body?.stkCallback || {};
  const checkoutRequestId = callback.CheckoutRequestID;
  try {
    if (checkoutRequestId) {
      const items = callback.CallbackMetadata?.Item || [];
      const meta = Object.fromEntries(items.map((i) => [i.Name, i.Value]));
      const resultCode = Number(callback.ResultCode);
      const status = resultCode === 0 ? 'paid' : resultCode === 1032 ? 'cancelled' : 'failed';
      const updated = store.update(checkoutRequestId, {
        status,
        resultCode: callback.ResultCode,
        resultDesc: callback.ResultDesc || '',
        mpesaReceipt: meta.MpesaReceiptNumber || null,
        paidAmount: meta.Amount ?? null,
      });
      if (updated && status === 'paid') {
        await activatePremium(updated).catch((err) => console.error('Premium activation failed:', err.message));
      }
    }
  } catch (err) {
    console.error('callback handling error:', err.message);
  }
  return sendJson(res, 200, { ResultCode: 0, ResultDesc: 'Accepted' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (req.method === 'OPTIONS') return sendJson(res, 204, {});
    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { ok: true, service: 'behere-payments' });
    }
    if (req.method === 'POST' && url.pathname === '/api/mpesa/stk-push') {
      return await handleStkPush(req, res);
    }
    if (req.method === 'POST' && url.pathname === '/api/mpesa/callback') {
      return await handleCallback(req, res);
    }
    const statusMatch = url.pathname.match(/^\/api\/mpesa\/status\/([^/]+)$/);
    if (req.method === 'GET' && statusMatch) {
      const record = store.get(decodeURIComponent(statusMatch[1]));
      if (!record) return sendJson(res, 404, { status: 'unknown', error: 'No such checkout request.' });
      return sendJson(res, 200, {
        checkoutRequestId: record.checkoutRequestId,
        status: record.status,
        resultDesc: record.resultDesc || undefined,
        amountKes: record.amount,
      });
    }
    return sendJson(res, 404, { error: 'Not found.' });
  } catch (err) {
    const statusCode = err.code === 'MPESA_NOT_CONFIGURED' ? 503 : err.statusCode || 502;
    console.error('request error:', err.message);
    return sendJson(res, statusCode, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`behere-payments listening on :${PORT}`);
  console.log(`Daraja env: ${process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox'}`);
});
