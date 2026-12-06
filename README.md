
# Noctivrex

Set it once. We do the math.

## Status
Includes email/password and Google authentication, profile onboarding, a personalized calorie target, step tracking, bodyweight and gym workout plans with session logging, and per-user Spotify playlists.

## Setup
1. `npm install`
2. Create a Supabase project. With the Supabase CLI installed, run `supabase login` and `supabase link --project-ref <project-ref>`.
3. Apply `supabase/migrations/0001_init.sql` through `supabase/migrations/0006_expand_vegan_meal_catalog.sql` in order in the SQL Editor, or run `supabase db push` from the linked project.
4. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. Set Edge Function secrets in Supabase: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_STATE_SECRET`, and `SITE_URL`.
6. Add your app origin to Supabase's allowed redirect URLs; set the same origin as the Site URL for email confirmations.
7. Deploy the Spotify Edge Function with `supabase functions deploy spotify`.
8. Configure Razorpay plans and webhooks as described below, then deploy `billing` and `razorpay-webhook`.
9. Run `npm run build`, `npm run test`, then `npm run dev`.

Migration 0002 allows manually logged walks and runs; migration 0003 adds private workout history.
Migration 0004 removes stored Strava connection tokens. Previously imported walk/run history is retained.
Migration 0005 replaces Stripe subscription columns with Razorpay identifiers, adds the transaction-safe weekly meal-plan save function, and seeds the starter meal catalog.
Migration 0006 adds more vegan breakfast, lunch, and dinner choices so common allergen exclusions are less likely to leave fewer than three eligible options.
If you previously configured Strava, also remove its old credentials from Supabase Edge Function Secrets and your local ignored `.env`.

## Email authentication and delivery
Supabase Auth stores email credentials and securely hashes passwords; the app does not store passwords itself. Keep **Confirm email** enabled in Supabase **Authentication → Sign In / Providers → Email**. New email/password signups must confirm before signing in; configure a custom SMTP provider in Supabase **Authentication → SMTP Settings** so confirmation emails reach users.

Supabase's built-in mailer is for development only: it sends only to addresses on the project's organization team and is limited to 2 emails per hour. Verify your sender/domain with the provider and check Supabase Auth logs if delivery fails. Do not put SMTP credentials in `.env` or browser code.

For Resend, verify a domain you own and create an API key with sending access. In Supabase SMTP Settings, use host `smtp.resend.com`, port `465`, username `resend`, and the API key as the password. Set the sender email to an address at your verified domain and the sender name to `Noctivrex`. Do not use `onboarding@resend.dev` for general Auth email delivery.

## Razorpay subscriptions
1. In Razorpay, create monthly and yearly subscription plans with the currency and prices you want to charge. Copy each plan ID.
2. Add these secrets in Supabase **Project Settings → Edge Functions → Secrets**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_MONTHLY_PLAN_ID`, `RAZORPAY_YEARLY_PLAN_ID`, and `RAZORPAY_WEBHOOK_SECRET`. Keep the key secret server-side; do not add it to `.env`, a `VITE_` variable, or browser code.
3. Deploy the authenticated billing function: `supabase functions deploy billing`.
4. In Razorpay, add a webhook pointing to `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook` and subscribe to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.paused`, `subscription.resumed`, `subscription.cancelled`, `subscription.completed`, and `subscription.updated`.
5. Deploy the public webhook handler: `supabase functions deploy razorpay-webhook`. Its public access is configured in `supabase/config.toml`; the billing function remains JWT-protected.

The app gets subscription prices from the Razorpay plans, so checkout displays the configured amount. Premium unlocks additional weekly meal-plan generations and three additional guided workouts; the core tracker remains available without a subscription. Free accounts can generate one meal plan per week. The webhook, not the browser callback, is the source of truth for paid access.

The starter meal catalog contains estimated nutrition values. Users can exclude comma-separated allergens when generating a plan, but should always verify ingredient and product labels.

## Spotify playlists
1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). Copy its Client ID and Client Secret from the app overview.
2. In the Spotify app settings, add the exact Redirect URI `https://your-app.vercel.app/app` (replace this with your deployed app's URL).
3. Add `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_STATE_SECRET` (a new random value of at least 32 characters), and `SITE_URL` (the deployed origin, without a path) to Supabase **Project Settings → Edge Functions → Secrets**. Or run `supabase secrets set SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... SPOTIFY_STATE_SECRET=... SITE_URL=https://your-app.vercel.app` from the linked project.
4. Deploy `supabase/functions/spotify`, then use **Connect Spotify** on the tracker. Each signed-in Noctivrex user authorizes their own Spotify account; only that account's playlists are returned, and playlist links open in Spotify.

This integration browses playlists; playback opens in Spotify and is not embedded in Noctivrex. Spotify's Web Playback SDK requires Premium and Spotify's prior written approval for commercial projects, so in-app playback is not enabled.

For Edge Function editing in VS Code, install the Deno CLI and the recommended Deno extension to resolve `Deno` and `jsr:` imports. The workspace enables Deno only under `supabase/functions`; that folder's `deno.json` configures automatic npm dependency resolution.

## Troubleshooting
- If billing says it cannot reach the Edge Function, confirm the CLI is linked to the same project as the app's `VITE_SUPABASE_URL`, apply migrations through `0005_razorpay_meal_plans.sql`, set the Razorpay secrets, and deploy both `billing` and `razorpay-webhook`.
- If a vegan meal plan reports too few options, apply `supabase/migrations/0006_expand_vegan_meal_catalog.sql` to the same Supabase project used by the app.
- If the tracker says `public.workout_logs` is missing, run `supabase/migrations/0003_workout_logs.sql` in the Supabase SQL Editor, then refresh the tracker. If the table still is not detected, run `NOTIFY pgrst, 'reload schema';`.
- If Spotify says it cannot reach the Edge Function, deploy `supabase/functions/spotify` and confirm Vercel's `VITE_SUPABASE_URL` is the project base URL (`https://<project-ref>.supabase.co`, without `/rest/v1`). After changing Vercel environment variables, redeploy the app. Check Supabase Edge Function logs if the function is reachable but returns an error.

Daily calories are estimated from profile details and goal. The dashboard keeps that suggested target visible even when food eaten is zero. Phone/watch step totals are entered manually; workout and walk/run calories are estimates.

## Google sign-in
1. In Supabase, enable Google under **Authentication → Providers** and enter the Google OAuth client ID and a newly rotated client secret there.
2. In Google Cloud Console, set the authorized redirect URI to the callback URL shown by the Supabase Google provider settings. Add your app origin to the authorized JavaScript origins.
3. Add the app origin to Supabase's allowed redirect URLs.

The Google client secret must remain in Supabase's provider settings; do not put it in `.env`, a `VITE_` variable, or browser code. The app starts Google sign-in through Supabase Auth.
