import { env, rzp } from './_razorpay.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const e = env();
  if (!e) return res.status(500).json({ error: 'Payments are not configured yet. Add the Razorpay environment variables.' });

  const { plan, name, email } = req.body || {};
  if (plan !== 'monthly' && plan !== 'yearly') return res.status(400).json({ error: 'Choose a valid plan.' });
  if (!name || !/^\S+@\S+\.\S+$/.test(String(email))) return res.status(400).json({ error: 'Enter your name and a valid email.' });

  const { ok, data } = await rzp(e, '/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      plan_id: plan === 'monthly' ? e.monthly : e.yearly,
      total_count: plan === 'monthly' ? 60 : 10,
      customer_notify: 1,
      notes: { name: String(name).slice(0, 100), email: String(email).slice(0, 150), plan }
    })
  });
  if (!ok) return res.status(502).json({ error: (data.error && data.error.description) || 'Could not start the subscription.' });
  return res.status(200).json({ subscription_id: data.id, key_id: e.keyId });
}
