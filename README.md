
# Noctivrex

Set it once. We do the math.

## Status
Includes email/password and Google authentication, profile onboarding, a personalized calorie target, step tracking, bodyweight and gym workout plans with session logging, and per-user Spotify playlists.

## Setup
1. `npm install`
2. Create a Supabase project, then apply `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_manual_activities.sql`, `supabase/migrations/0003_workout_logs.sql`, and `supabase/migrations/0004_remove_strava_integration.sql` in order (or run `supabase db push`).
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Set Edge Function secrets in Supabase: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_STATE_SECRET`, and `SITE_URL`.
5. Add your app origin to Supabase's allowed redirect URLs; set the same origin as the Site URL for email confirmations.
6. Deploy the Spotify Edge Function with `supabase functions deploy spotify`.
7. Run `npm run build`, `npm run test`, then `npm run dev`.

Migration 0002 allows manually logged walks and runs; migration 0003 adds private workout history.
Migration 0004 removes stored Strava connection tokens. Previously imported walk/run history is retained.
If you previously configured Strava, also remove its old credentials from Supabase Edge Function Secrets and your local ignored `.env`.

## Spotify playlists
1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). Copy its Client ID and Client Secret from the app overview.
2. In the Spotify app settings, add the exact Redirect URI `https://your-app.vercel.app/app` (replace this with your deployed app's URL).
3. Add `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_STATE_SECRET` (a new random value of at least 32 characters), and `SITE_URL` (the deployed origin, without a path) to Supabase **Project Settings → Edge Functions → Secrets**. Or run `supabase secrets set SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... SPOTIFY_STATE_SECRET=... SITE_URL=https://your-app.vercel.app` from the linked project.
4. Deploy `supabase/functions/spotify`, then use **Connect Spotify** on the tracker. Each signed-in Noctivrex user authorizes their own Spotify account; only that account's playlists are returned, and playlist links open in Spotify.

Spotify development-mode apps require the app owner to have Premium and can allowlist up to five Spotify users. The Spotify account using Noctivrex can use a free plan, but must be allowlisted while the app remains in development mode. This integration browses playlists; it does not play or control music inside Noctivrex.

For Edge Function editing in VS Code, install the Deno CLI and the recommended Deno extension to resolve `Deno` and `jsr:` imports. The workspace enables Deno only under `supabase/functions`; that folder's `deno.json` configures automatic npm dependency resolution.

## Troubleshooting
- If the tracker says `public.workout_logs` is missing, run `supabase/migrations/0003_workout_logs.sql` in the Supabase SQL Editor, then refresh the tracker. If the table still is not detected, run `NOTIFY pgrst, 'reload schema';`.
- If Spotify says it cannot reach the Edge Function, deploy `supabase/functions/spotify` and confirm Vercel's `VITE_SUPABASE_URL` is the project base URL (`https://<project-ref>.supabase.co`, without `/rest/v1`). After changing Vercel environment variables, redeploy the app. Check Supabase Edge Function logs if the function is reachable but returns an error.

Daily calories are estimated from profile details and goal. The dashboard keeps that suggested target visible even when food eaten is zero. Phone/watch step totals are entered manually; workout and walk/run calories are estimates.

## Google sign-in
1. In Supabase, enable Google under **Authentication → Providers** and enter the Google OAuth client ID and a newly rotated client secret there.
2. In Google Cloud Console, set the authorized redirect URI to the callback URL shown by the Supabase Google provider settings. Add your app origin to the authorized JavaScript origins.
3. Add the app origin to Supabase's allowed redirect URLs.

The Google client secret must remain in Supabase's provider settings; do not put it in `.env`, a `VITE_` variable, or browser code. The app starts Google sign-in through Supabase Auth.
