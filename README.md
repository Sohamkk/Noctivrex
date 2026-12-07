# Noctivrex

Set it once. We do the math. A static website (no build step) with a calorie and macro calculator, a 7-day meal plan builder, and Razorpay memberships.

## Plans
- Free: targets, 7-day plan, allergy filters, 2 shuffles a week
- Monthly: Rs 199 per month
- Yearly: Rs 1,199 per year (recommended, saves Rs 1,189 versus 12 monthly payments)

## Files
- index.html, styles.css, app.js, meals.js: the website
- api/create-subscription.js: creates a Razorpay subscription for the chosen plan
- api/verify-payment.js: verifies the payment signature and confirms the plan
- api/_razorpay.js: shared helper
- vercel.json, package.json, .env.example, .gitignore

## Setup
1. In the Razorpay Dashboard, create two subscription plans in INR: Monthly at Rs 199 (19900 paise, period monthly) and Yearly at Rs 1,199 (119900 paise, period yearly). Copy both plan IDs.
2. In Vercel, import this folder as a project (Framework Preset: Other, no build command).
3. Add the four environment variables from .env.example in Vercel, then redeploy.
4. Test with Razorpay test keys first (rzp_test_...) and test plans, then switch to live keys.
5. Local testing: install the Vercel CLI and run `vercel dev`. Opening index.html directly works for the calculator, but payments need the api folder.

## Important notes
- Premium status is stored in the visitor's browser (localStorage) after the payment signature is verified. That is fine for unlocking shuffles and CSV export, but a determined user can edit it. To enforce Premium properly, store the subscription in a database (for example Supabase) tied to a user account.
- Add a Razorpay webhook (subscription.charged, subscription.cancelled, subscription.halted) to track renewals and cancellations server-side. Without it, browser access runs for the paid period (31 days or 366 days) from purchase and does not auto-extend on renewal until the visitor pays again.
- Meal nutrition values are estimates. Users should always check labels for allergens.
