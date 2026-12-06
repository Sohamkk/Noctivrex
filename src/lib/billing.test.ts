import { afterEach, describe, expect, it, vi } from 'vitest';

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock('./supabase/client', () => ({
  getSupabaseClient: () => ({ auth: { getSession } }),
}));

import { callBilling } from './billing';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('billing function requests', () => {
  it('sends authenticated subscription actions and returns their data', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
    getSession.mockResolvedValue({
      data: { session: { access_token: 'test-access-token' } },
      error: null,
    });
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { subscriptionId: 'sub_test' } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);

    await expect(callBilling<{ subscriptionId: string }>('create', { plan: 'monthly' }))
      .resolves.toEqual({ subscriptionId: 'sub_test' });
    expect(fetch).toHaveBeenCalledWith(
      'https://example.supabase.co/functions/v1/billing',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-access-token' }),
        body: JSON.stringify({ action: 'create', plan: 'monthly' }),
      }),
    );
  });

  it('rejects a successful response without subscription data', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
    getSession.mockResolvedValue({
      data: { session: { access_token: 'test-access-token' } },
      error: null,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Unexpected payload' }), { status: 200 }),
    ));

    await expect(callBilling('status')).rejects.toThrow(
      'Billing function returned an unexpected response. Redeploy the Noctivrex billing function.',
    );
  });
});
