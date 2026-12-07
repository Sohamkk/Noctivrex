export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });

  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return res.status(503).json({ error: 'Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel.' });
  }

  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).json({ url, anonKey });
}
