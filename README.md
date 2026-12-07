# Noctivrex

Noctivrex is a React/Vite app with Supabase Authentication, profile-based calorie and macro estimates, weekly meal plans, guided workouts, and Razorpay Premium memberships.

## Memberships

- **Free:** calorie and macro estimates, one saved meal plan each week, diet/allergy filters, and two workouts with estimated calories.
- **Monthly Premium:** ₹199 per month.
- **Yearly Premium:** ₹1,199 per year.
- **Premium features:** refresh meal plans, three additional workouts, and CSV export.

Premium access is read from the Supabase subscription record and is not unlocked from browser storage. The weekly Free meal-plan limit is enforced by the `save_app_plan_snapshot` database function.

## Deploy to Vercel

1. Import the repository into Vercel with its root as the project root. `vercel.json` selects Vite, builds with `npm run build`, serves `dist`, and rewrites client-side routes to the app entry point.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `.env.example` as Vercel environment variables, then deploy. These values are included in the browser build; the anon key is public by design, so protect data with Row Level Security.
3. Configure Supabase Auth:
   - Set the production site URL and allowed redirect URLs under **Authentication → URL Configuration**.
   - For immediate email/password sign-in, turn off **Confirm email** under **Authentication → Providers → Email**.
   - Enable Google under **Authentication → Providers → Google**. Add the Google OAuth client ID and secret, and register the Supabase callback URL shown by Supabase in Google Cloud. Also allow the production site URL in Supabase's redirect URLs.
4. Apply the pending database migrations, including `0006_expand_vegan_meal_catalog.sql`, `0007_static_app_flow.sql`, and `0008_expand_vegetarian_meal_catalog.sql`, to the same Supabase project:
   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```
5. In Razorpay, create recurring INR plans: Monthly at ₹199 (19,900 paise) and Yearly at ₹1,199 (119,900 paise). Copy their plan IDs.
6. Set Supabase Edge Function secrets (never expose the service-role key in Vercel's frontend variables or browser code), then deploy billing:
   ```sh
   supabase secrets set SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   supabase secrets set SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
   supabase secrets set RAZORPAY_KEY_ID=YOUR_RAZORPAY_KEY_ID
   supabase secrets set RAZORPAY_KEY_SECRET=YOUR_RAZORPAY_KEY_SECRET
   supabase secrets set RAZORPAY_MONTHLY_PLAN_ID=YOUR_MONTHLY_PLAN_ID
   supabase secrets set RAZORPAY_YEARLY_PLAN_ID=YOUR_YEARLY_PLAN_ID
   supabase functions deploy billing
   supabase functions deploy razorpay-webhook
   ```
7. In Razorpay, add a webhook pointing to `https://YOUR_PROJECT.supabase.co/functions/v1/razorpay-webhook`. Subscribe to the subscription lifecycle events, including `subscription.activated`, `subscription.charged`, `subscription.cancelled`, `subscription.halted`, and `subscription.updated`. Add the webhook secret in Supabase:
   ```sh
   supabase secrets set RAZORPAY_WEBHOOK_SECRET=YOUR_RAZORPAY_WEBHOOK_SECRET
   ```
   Redeploy `razorpay-webhook` after setting the secret.
8. Test with Razorpay test keys and test plans before switching to live credentials.

Passwords are managed by Supabase Auth, which stores password hashes; Noctivrex never stores plaintext passwords. Vite bundles the browser Supabase client, while Razorpay subscription credentials and the Supabase service-role key remain server-side in Supabase Edge Functions.

## Local development

Use Node.js 22 or newer. Run `npm install`, copy `.env.example` to `.env.local`, set the Vite Supabase variables, and run `npm run dev`. Use `npm test` for the unit tests and `npm run build` to verify a production build. The app still requires a deployed Supabase project for authentication, database migrations, and billing.

## Repository map

- `src/`: React application, authentication, meal planning, workouts, and billing UI.
- `index.html`, `vite.config.ts`, `package.json`: Vite entry point and build/test configuration.
- `supabase/migrations/`: database schema, meal catalog, user data policies, and weekly plan enforcement.
- `supabase/functions/billing/`: authenticated Razorpay subscription create/status/verify/cancel actions.
- `supabase/functions/razorpay-webhook/`: verified subscription lifecycle updates.

Meal nutrition and workout calorie values are estimates, not medical advice. Users should check food labels for allergens and consult a clinician when appropriate.
