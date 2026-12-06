import { afterEach, describe, expect, it, vi } from 'vitest';

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock('./supabase/client', () => ({
  getSupabaseClient: () => ({ auth: { getSession } }),
}));

import { callSpotify } from './spotify';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Spotify function responses', () => {
  it('rejects a successful response without data instead of returning undefined', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
    getSession.mockResolvedValue({
      data: { session: { access_token: 'test-access-token' } },
      error: null,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Hello' }), { status: 200 }),
    ));

    await expect(callSpotify('status')).rejects.toThrow(
      'Spotify Edge Function returned an unexpected response. Redeploy the Noctivrex Spotify function.',
    );
  });
});
