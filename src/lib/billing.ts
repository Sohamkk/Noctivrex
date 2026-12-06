import { getSupabaseClient } from './supabase/client';

export type SubscriptionPlan = 'monthly' | 'yearly';
export type BillingAction = 'status' | 'create' | 'verify' | 'cancel';

export interface SubscriptionStatus {
  active: boolean;
  status: string | null;
  plan: SubscriptionPlan | null;
  currentPeriodEnd: string | null;
  cancelAtCycleEnd: boolean;
}

export interface RazorpayCheckoutResult {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string };
  handler: (result: RazorpayCheckoutResult) => void | Promise<void>;
  modal: { ondismiss: () => void };
  theme: { color: string };
}

interface RazorpayCheckoutInstance {
  open(): void;
  on(
    event: 'payment.failed',
    handler: (response: { error?: { description?: string } }) => void,
  ): void;
}

interface RazorpayConstructor {
  new(options: RazorpayCheckoutOptions): RazorpayCheckoutInstance;
}

interface BillingResponse<T> {
  data?: T;
  error?: unknown;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

export async function callBilling<T>(
  action: BillingAction,
  body: Record<string, string> = {},
): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase authentication is not configured.');

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (sessionError) throw new Error(sessionError.message);
  if (!session) throw new Error('Please sign in again to manage your subscription.');
  if (!url || !anonKey) throw new Error('Supabase is not configured.');

  let response: Response;
  try {
    response = await fetch(`${url}/functions/v1/billing`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, ...body }),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('Cannot reach the billing function. Confirm it is deployed to this Supabase project.');
    }
    throw error;
  }

  let result: BillingResponse<T>;
  try {
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Invalid response body.');
    }
    result = payload as BillingResponse<T>;
  } catch {
    throw new Error(`Billing request failed (${response.status}).`);
  }
  if (!response.ok || result.error) {
    throw new Error(typeof result.error === 'string' ? result.error : `Billing request failed (${response.status}).`);
  }
  if (result.data === undefined || result.data === null) {
    throw new Error('Billing function returned an unexpected response. Redeploy the Noctivrex billing function.');
  }
  return result.data;
}

let checkoutScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (checkoutScriptPromise) return checkoutScriptPromise;

  const scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve();
      else reject(new Error('Razorpay Checkout loaded without its payment interface.'));
    };
    script.onerror = () => reject(new Error('Unable to load Razorpay Checkout.'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    checkoutScriptPromise = null;
    throw error;
  });

  checkoutScriptPromise = scriptPromise;
  return scriptPromise;
}
