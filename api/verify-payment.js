import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, rzp } from './_razorpay.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const e = env();
  if (!e) return res.status(500).json({ error: 'Payments are not configured yet.' });

  const { razorpay_payment_id: pid, razorpay_subscription_id: sid, razorpay_signature: sig } = req.body || {};
  if (!pid || !sid || !sig) return res.status(400).json({ error: 'Missing payment details.' });

  const expected = createHmac('sha256', e.keySecret).update(`${pid}|${sid}`).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(sig));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(400).json({ error: 'Payment could not be verified.' });

  const { ok, data } = await rzp(e, `/subscriptions/${encodeURIComponent(sid)}`);
  if (!ok) return res.status(502).json({ error: 'Could not confirm your plan.' });
  const plan = data.plan_id === e.yearly ? 'yearly' : data.plan_id === e.monthly ? 'monthly' : null;
  if (!plan) return res.status(400).json({ error: 'Unknown plan.' });
  return res.status(200).json({ ok: true, plan });
}
