const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = readServiceRoleKey();
const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';

function readServiceRoleKey(): string {
  const pluralValue = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (pluralValue) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(pluralValue);
    } catch {
      throw new Error('SUPABASE_SECRET_KEYS must be a JSON object of named keys.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('SUPABASE_SECRET_KEYS must be a JSON object of named keys.');
    }
    const keys = parsed as Record<string, unknown>;
    const defaultKey = keys.default;
    if (typeof defaultKey !== 'string' || !defaultKey) {
      throw new Error('SUPABASE_SECRET_KEYS must include a non-empty default key.');
    }
    return defaultKey;
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

interface RazorpayWebhookEvent {
  event?: string;
  created_at?: number;
  payload?: {
    subscription?: {
      entity?: {
        id?: string;
        status?: string;
        customer_id?: string;
        current_end?: number;
        cancel_at_cycle_end?: boolean;
      };
    };
  };
}

function response(message: string, status = 200): Response {
  return Response.json({ message }, { status });
}

async function signatureMatches(body: string, signature: string): Promise<boolean> {
  if (!/^[\da-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = new Uint8Array(await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(body),
  ));
  const expectedHex = Array.from(expected, (byte) => byte.toString(16).padStart(2, '0')).join('');
  let difference = expectedHex.length ^ signature.length;
  for (let index = 0; index < expectedHex.length; index += 1) {
    difference |= expectedHex.charCodeAt(index) ^ (signature.toLowerCase().charCodeAt(index) || 0);
  }
  return difference === 0;
}

function statusForEvent(event: string, entityStatus?: string): string | null {
  const eventStatuses: Record<string, string> = {
    'subscription.authenticated': 'authenticated',
    'subscription.activated': 'active',
    'subscription.charged': 'active',
    'subscription.pending': 'pending',
    'subscription.halted': 'halted',
    'subscription.paused': 'paused',
    'subscription.resumed': 'active',
    'subscription.cancelled': 'cancelled',
    'subscription.completed': 'completed',
  };
  if (eventStatuses[event]) return eventStatuses[event];
  if (event !== 'subscription.updated') return null;

  const allowedStatuses = new Set([
    'created', 'authenticated', 'active', 'pending', 'halted', 'paused', 'cancelled', 'completed',
  ]);
  return entityStatus && allowedStatuses.has(entityStatus) ? entityStatus : null;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return response('Method not allowed.', 405);
  if (!supabaseUrl || !serviceRoleKey || !webhookSecret) {
    console.error('Razorpay webhook server configuration is incomplete.');
    return response('Webhook server configuration is incomplete.', 500);
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature') ?? '';
  if (!await signatureMatches(rawBody, signature)) {
    return response('Invalid Razorpay webhook signature.', 401);
  }

  let event: RazorpayWebhookEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookEvent;
  } catch {
    return response('Invalid webhook JSON.', 400);
  }

  const entity = event.payload?.subscription?.entity;
  const subscriptionId = entity?.id;
  const status = event.event ? statusForEvent(event.event, entity?.status) : null;
  if (!subscriptionId || !status) return response('Webhook event ignored.');
  if (!Number.isSafeInteger(event.created_at) || !event.created_at || event.created_at < 0) {
    return response('Webhook event timestamp is invalid.', 400);
  }
  const eventCreatedAt = event.created_at;

  try {
    const subscriptionQuery = new URLSearchParams({
      select: 'user_id',
      razorpay_subscription_id: `eq.${subscriptionId}`,
      limit: '1',
    });
    const subscriptionResponse = await fetch(
      `${supabaseUrl}/rest/v1/subscriptions?${subscriptionQuery.toString()}`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      },
    );
    if (!subscriptionResponse.ok) {
      throw new Error(`Could not look up the subscription (${subscriptionResponse.status}).`);
    }

    const rows = await subscriptionResponse.json() as Array<{ user_id: string }>;
    const userId = rows[0]?.user_id;
    if (!userId) return response('Subscription event ignored.');

    const update: Record<string, unknown> = {
      status,
      razorpay_event_created_at: eventCreatedAt,
    };
    if (entity.current_end && Number.isFinite(entity.current_end)) {
      update.current_period_end = new Date(entity.current_end * 1000).toISOString();
    }
    if (typeof entity.customer_id === 'string') update.razorpay_customer_id = entity.customer_id;
    if (typeof entity.cancel_at_cycle_end === 'boolean') {
      update.cancel_at_cycle_end = entity.cancel_at_cycle_end;
    }

    const updateQuery = new URLSearchParams({
      user_id: `eq.${userId}`,
      razorpay_subscription_id: `eq.${subscriptionId}`,
      razorpay_event_created_at: `lt.${eventCreatedAt}`,
    });
    const updateResponse = await fetch(
      `${supabaseUrl}/rest/v1/subscriptions?${updateQuery.toString()}`,
      {
        method: 'PATCH',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(update),
      },
    );
    if (!updateResponse.ok) {
      throw new Error(`Could not update subscription status (${updateResponse.status}).`);
    }

    return response('Webhook processed.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Webhook processing failed.');
    return response('Webhook processing failed.', 500);
  }
});
