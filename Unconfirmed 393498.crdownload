// Shared helpers for the Razorpay serverless functions.
export function env() {
  const e = {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    monthly: process.env.RAZORPAY_MONTHLY_PLAN_ID,
    yearly: process.env.RAZORPAY_YEARLY_PLAN_ID
  };
  if (!e.keyId || !e.keySecret || !e.monthly || !e.yearly) return null;
  return e;
}

export async function rzp(e, path, init = {}) {
  const auth = Buffer.from(`${e.keyId}:${e.keySecret}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' }
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}
