// M-Pesa (Safaricom Daraja) STK Push client.
// The app NEVER talks to Daraja directly — consumer key/secret + passkey live
// only on the server in /server/mpesa. This client calls that server, sending
// only the customer's phone number. The destination Paybill and the KES 100
// amount are preset server-side (MPESA_SHORTCODE + PREMIUM_PRICE_KES), so
// customers never type any BeHere payment details. (Cards are NOT charged via
// Daraja — that needs a separate card gateway; see server/mpesa/DARAJA-SETUP.md.)
export const PREMIUM_PRICE_KES = 100;
export const PREMIUM_PLAN = 'BeHere Premium (monthly)';

const apiUrl = process.env.EXPO_PUBLIC_PAYMENTS_API_URL; // e.g. https://api.behere.co.ke

export function normalizeKenyanPhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, '');
  let normalized = digits;
  if (digits.startsWith('+')) normalized = digits.slice(1);
  if (normalized.startsWith('0')) normalized = `254${normalized.slice(1)}`;
  if (!/^254[17]\d{8}$/.test(normalized)) {
    throw new Error('Enter a valid Safaricom number, e.g. 0712 345 678.');
  }
  return normalized;
}

export interface StkPushResult {
  checkoutRequestId: string;
  merchantRequestId: string;
  customerMessage: string;
}

export interface PaymentStatus {
  checkoutRequestId: string;
  status: 'pending' | 'paid' | 'failed' | 'cancelled' | 'unknown';
  resultDesc?: string;
  amountKes?: number;
}

/**
 * Initiates an Lipa na M-Pesa Online (STK Push) prompt on the customer's phone.
 * Throws a plain-language error the UI can show when the payments server is
 * not configured (EXPO_PUBLIC_PAYMENTS_API_URL unset) or unreachable.
 */
export async function requestStkPush(input: {
  phone: string;
  userId: string;
  amountKes?: number;
}): Promise<StkPushResult> {
  if (!apiUrl) {
    throw new Error(
      'Payments server is not configured yet. Set EXPO_PUBLIC_PAYMENTS_API_URL and deploy server/mpesa (see behere/server/mpesa/README.md).',
    );
  }
  const phone = normalizeKenyanPhone(input.phone);
  const res = await fetch(`${apiUrl.replace(/\/$/, '')}/api/mpesa/stk-push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone,
      amount: input.amountKes ?? PREMIUM_PRICE_KES,
      accountReference: input.userId,
      transactionDesc: PREMIUM_PLAN,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as StkPushResult & { error?: string; message?: string };
  if (!res.ok || !body.checkoutRequestId) {
    throw new Error(body.error ?? body.message ?? `Payment server error (${res.status}). Please try again.`);
  }
  return body;
}

export async function pollPaymentStatus(checkoutRequestId: string): Promise<PaymentStatus> {
  if (!apiUrl) throw new Error('Payments server is not configured.');
  const res = await fetch(`${apiUrl.replace(/\/$/, '')}/api/mpesa/status/${encodeURIComponent(checkoutRequestId)}`);
  if (!res.ok) throw new Error(`Could not check payment status (${res.status}).`);
  return (await res.json()) as PaymentStatus;
}
