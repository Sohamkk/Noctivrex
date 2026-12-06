import { withSupabase, type SupabaseContext } from 'jsr:@supabase/server@^1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Plan = 'monthly' | 'yearly';

interface RazorpaySubscription {
  id: string;
  status?: string;
  current_end?: number;
  customer_id?: string;
}

interface RazorpayStatusRow {
  razorpay_subscription_id: string | null;
  status: string | null;
  plan: Plan | null;
  current_period_end: string | null;
  cancel_at_cycle_end: boolean;
}

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const publishableKeys = readSupabaseKeys(
  'SUPABASE_PUBLISHABLE_KEYS',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_ANON_KEY',
);
const secretKeys = readSupabaseKeys(
  'SUPABASE_SECRET_KEYS',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
);
const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
const monthlyPlanId = Deno.env.get('RAZORPAY_MONTHLY_PLAN_ID') ?? '';
const yearlyPlanId = Deno.env.get('RAZORPAY_YEARLY_PLAN_ID') ?? '';

function readSupabaseKeys(
  pluralName: string,
  singularName: string,
  legacyName: string,
): Record<string, string> {
  const pluralValue = Deno.env.get(pluralName);
  if (pluralValue) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(pluralValue);
    } catch {
      throw new Error(`${pluralName} must be a JSON object of named keys.`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${pluralName} must be a JSON object of named keys.`);
    }
    const keys: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (!name || typeof value !== 'string' || !value) {
        throw new Error(`${pluralName} must contain non-empty string keys.`);
      }
      keys[name] = value;
    }
    return keys;
  }

  const key = Deno.env.get(singularName) ?? Deno.env.get(legacyName) ?? '';
  return key ? { default: key } : {};
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function requireSupabaseConfig(): void {
  if (!supabaseUrl || !publishableKeys.default || !secretKeys.default) {
    throw new Error('Supabase server configuration is incomplete.');
  }
}

function requireRazorpayConfig(plan?: Plan): void {
  if (!razorpayKeyId || !razorpayKeySecret) {
    throw new Error('Razorpay is not configured on the server.');
  }
  if (plan === 'monthly' && !monthlyPlanId) {
    throw new Error('Set RAZORPAY_MONTHLY_PLAN_ID to the monthly plan ID from Razorpay.');
  }
  if (plan === 'yearly' && !yearlyPlanId) {
    throw new Error('Set RAZORPAY_YEARLY_PLAN_ID to the yearly plan ID from Razorpay.');
  }
}

async function requestRazorpay<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  requireRazorpayConfig();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json() as T & { error?: { description?: string } };
  if (!response.ok) {
    throw new Error(result.error?.description ?? `Razorpay request failed (${response.status}).`);
  }
  return result;
}

async function verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string): Promise<boolean> {
  requireRazorpayConfig();
  if (!/^[\da-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(razorpayKeySecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = new Uint8Array(await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${paymentId}|${subscriptionId}`),
  ));
  const expectedHex = Array.from(expected, (byte) => byte.toString(16).padStart(2, '0')).join('');
  let difference = expectedHex.length ^ signature.length;
  for (let index = 0; index < expectedHex.length; index += 1) {
    difference |= expectedHex.charCodeAt(index) ^ (signature.toLowerCase().charCodeAt(index) || 0);
  }
  return difference === 0;
}

function isPremium(row: RazorpayStatusRow | null): boolean {
  if (!row || !['active', 'trialing'].includes(row.status ?? '')) return false;
  return !row.current_period_end || new Date(row.current_period_end).getTime() > Date.now();
}

async function getSubscription(
  admin: SupabaseContext['supabaseAdmin'],
  userId: string,
): Promise<RazorpayStatusRow | null> {
  const { data, error } = await admin.from('subscriptions')
    .select('razorpay_subscription_id, status, plan, current_period_end, cancel_at_cycle_end')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as RazorpayStatusRow | null;
}

export default {
  fetch: withSupabase({
    auth: 'publishable',
    env: { url: supabaseUrl, publishableKeys, secretKeys },
    cors: { headers: corsHeaders },
  }, async (request, ctx) => {
    if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

    try {
      requireSupabaseConfig();
      const authorization = request.headers.get('Authorization') ?? '';
      const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!token) throw new Error('Sign in before managing a subscription.');

      const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: publishableKeys.default,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!userResponse.ok) throw new Error('Your session expired. Please sign in again.');
      const user = await userResponse.json() as { id?: string };
      if (!user.id) throw new Error('Your session expired. Please sign in again.');

      const body = await request.json() as Record<string, unknown>;

      switch (body.action) {
        case 'status': {
          const row = await getSubscription(ctx.supabaseAdmin, user.id);
          return jsonResponse({
            data: {
              active: isPremium(row),
              status: row?.status ?? null,
              plan: row?.plan ?? null,
              currentPeriodEnd: row?.current_period_end ?? null,
              cancelAtCycleEnd: row?.cancel_at_cycle_end ?? false,
            },
          });
        }

        case 'create': {
          const plan = body.plan;
          if (plan !== 'monthly' && plan !== 'yearly') {
            return jsonResponse({ error: 'Choose a valid subscription plan.' }, 400);
          }
          requireRazorpayConfig(plan);

          const { data: reserved, error: reservationError } = await ctx.supabaseAdmin.rpc(
            'reserve_razorpay_subscription',
            { p_user_id: user.id, p_plan: plan },
          );
          if (reservationError) throw new Error(reservationError.message);
          if (!reserved) {
            const existing = await getSubscription(ctx.supabaseAdmin, user.id);
            if (!existing?.razorpay_subscription_id || existing.plan !== plan) {
              throw new Error('Unable to resume the pending Razorpay subscription.');
            }
            return jsonResponse({
              data: {
                keyId: razorpayKeyId,
                subscriptionId: existing.razorpay_subscription_id,
              },
            });
          }

          const planId = plan === 'monthly' ? monthlyPlanId : yearlyPlanId;
          let created: RazorpaySubscription;
          try {
            created = await requestRazorpay<RazorpaySubscription>('POST', '/subscriptions', {
              plan_id: planId,
              total_count: plan === 'monthly' ? 1200 : 100,
              customer_notify: true,
              notes: { supabase_user_id: user.id },
            });
          } catch (error) {
            const { error: releaseError } = await ctx.supabaseAdmin.from('subscriptions')
              .update({ status: 'creation_failed' })
              .eq('user_id', user.id)
              .is('razorpay_subscription_id', null);
            if (releaseError) {
              const releaseMessage = releaseError.message;
              throw new Error(`Razorpay could not create the subscription, and the reservation could not be released: ${releaseMessage}`);
            }
            throw error;
          }
          if (!created.id) {
            const { error: releaseError } = await ctx.supabaseAdmin.from('subscriptions')
              .update({ status: 'creation_failed' })
              .eq('user_id', user.id)
              .is('razorpay_subscription_id', null);
            if (releaseError) {
              throw new Error(`Razorpay returned no subscription ID and the reservation could not be released: ${releaseError.message}`);
            }
            throw new Error('Razorpay did not return a subscription ID.');
          }

          const { error: saveError } = await ctx.supabaseAdmin.from('subscriptions').upsert({
            user_id: user.id,
            razorpay_subscription_id: created.id,
            razorpay_customer_id: created.customer_id ?? null,
            status: created.status ?? 'created',
            plan,
            current_period_end: created.current_end
              ? new Date(created.current_end * 1000).toISOString()
              : null,
            cancel_at_cycle_end: false,
          }, { onConflict: 'user_id' });
          if (saveError) {
            try {
              await requestRazorpay('POST', `/subscriptions/${encodeURIComponent(created.id)}/cancel`, {
                cancel_at_cycle_end: false,
              });
            } catch (cancelError) {
              const cancelMessage = cancelError instanceof Error ? cancelError.message : 'unknown cancellation error';
              throw new Error(`Could not save the subscription. Automatic cancellation also failed: ${cancelMessage}`);
            }
            const { error: releaseError } = await ctx.supabaseAdmin.from('subscriptions')
              .update({ status: 'creation_failed' })
              .eq('user_id', user.id)
              .is('razorpay_subscription_id', null);
            if (releaseError) {
              throw new Error(`Subscription creation failed and the reservation could not be released: ${releaseError.message}`);
            }
            throw new Error(`Could not save the subscription: ${saveError.message}`);
          }

          return jsonResponse({
            data: {
              keyId: razorpayKeyId,
              subscriptionId: created.id,
            },
          });
        }

        case 'verify': {
          const subscriptionId = typeof body.subscriptionId === 'string' ? body.subscriptionId : '';
          const paymentId = typeof body.paymentId === 'string' ? body.paymentId : '';
          const signature = typeof body.signature === 'string' ? body.signature : '';
          if (!subscriptionId || !paymentId || !signature) {
            throw new Error('Razorpay did not return the required payment verification details.');
          }
          const row = await getSubscription(ctx.supabaseAdmin, user.id);
          if (row?.razorpay_subscription_id !== subscriptionId) {
            throw new Error('This payment does not match your subscription.');
          }
          if (!await verifyCheckoutSignature(paymentId, subscriptionId, signature)) {
            throw new Error('Razorpay payment signature could not be verified.');
          }
          return jsonResponse({ data: { verified: true, active: isPremium(row) } });
        }

        case 'cancel': {
          const row = await getSubscription(ctx.supabaseAdmin, user.id);
          if (!row?.razorpay_subscription_id || !isPremium(row)) {
            throw new Error('No active subscription was found.');
          }
          if (row.cancel_at_cycle_end) {
            return jsonResponse({ data: { cancelAtCycleEnd: true } });
          }
          await requestRazorpay(
            'POST',
            `/subscriptions/${encodeURIComponent(row.razorpay_subscription_id)}/cancel`,
            { cancel_at_cycle_end: true },
          );
          const { error: updateError } = await ctx.supabaseAdmin.from('subscriptions')
            .update({ cancel_at_cycle_end: true })
            .eq('user_id', user.id)
            .eq('razorpay_subscription_id', row.razorpay_subscription_id);
          if (updateError) throw new Error(updateError.message);
          return jsonResponse({ data: { cancelAtCycleEnd: true } });
        }

        default:
          return jsonResponse({ error: 'Unknown billing action.' }, 400);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Subscription request failed.';
      const status = message.includes('Sign in') || message.includes('session expired') ? 401 : 400;
      return jsonResponse({ error: message }, status);
    }
  }),
};
