import { withSupabase, type SupabaseContext } from 'jsr:@supabase/server@^1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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

interface SpotifyIntegration {
  access_token: string;
  refresh_token: string;
  expires_at: string;
}

interface SpotifyTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

interface SpotifyPlaylistItem {
  id: string;
  name: string;
  description?: string | null;
  external_urls?: { spotify?: string };
  images?: Array<{ url: string }>;
  items?: { total?: number };
  tracks?: { total?: number };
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
const spotifyClientId = Deno.env.get('SPOTIFY_CLIENT_ID') ?? '';
const spotifyClientSecret = Deno.env.get('SPOTIFY_CLIENT_SECRET') ?? '';
const stateSecret = Deno.env.get('SPOTIFY_STATE_SECRET') ?? '';
const siteUrl = Deno.env.get('SITE_URL') ?? '';

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function stateKey(): Promise<CryptoKey> {
  if (stateSecret.length < 32) {
    throw new Error('Set SPOTIFY_STATE_SECRET to a random value of at least 32 characters.');
  }
  return await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(stateSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function signState(payload: Record<string, unknown>): Promise<string> {
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await stateKey(),
    new TextEncoder().encode(encoded),
  );
  return `${encoded}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function verifyState(state: string): Promise<Record<string, unknown>> {
  const [encoded, signature, extra] = state.split('.');
  if (!encoded || !signature || extra) throw new Error('Invalid Spotify authorization state.');
  const signatureBytes = new Uint8Array(base64UrlDecode(signature));
  const valid = await crypto.subtle.verify(
    'HMAC',
    await stateKey(),
    signatureBytes,
    new TextEncoder().encode(encoded),
  );
  if (!valid) throw new Error('Invalid Spotify authorization state.');

  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as Record<string, unknown>;
  if (typeof payload.userId !== 'string' || typeof payload.redirectTo !== 'string' ||
      typeof payload.expiresAt !== 'number' || payload.expiresAt < Date.now()) {
    throw new Error('Spotify authorization expired. Please try connecting again.');
  }
  return payload;
}

function validateRedirectTo(redirectTo: unknown): string {
  if (typeof redirectTo !== 'string') throw new Error('A valid app redirect URL is required.');
  const parsed = new URL(redirectTo);
  const productionOrigin = siteUrl ? new URL(siteUrl).origin : '';
  const localOrigin = parsed.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
    parsed.port === '5173';
  if (parsed.pathname !== '/app' || parsed.search || parsed.hash ||
      (parsed.origin !== productionOrigin && !localOrigin)) {
    throw new Error('Spotify redirect URL is not an allowed app URL.');
  }
  return parsed.toString();
}

function requiredSupabaseEnv(): void {
  if (!supabaseUrl || !publishableKeys.default || !secretKeys.default) {
    throw new Error('Supabase server configuration is incomplete. Configure the publishable and secret keys for this project.');
  }
}

function requiredSpotifyOAuthEnv(): void {
  if (!spotifyClientId || !spotifyClientSecret) throw new Error('Spotify OAuth is not configured on the server.');
}

function requiredSiteUrl(): void {
  if (!siteUrl) throw new Error('Set SITE_URL to your deployed app origin in Supabase Edge Function Secrets.');
}

async function requestSpotifyToken(parameters: Record<string, string>): Promise<SpotifyTokenResponse> {
  requiredSpotifyOAuthEnv();
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${spotifyClientId}:${spotifyClientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(parameters),
  });
  const result = await response.json() as SpotifyTokenResponse & { error_description?: string };
  if (!response.ok || !result.access_token || !result.expires_in) {
    throw new Error(result.error_description ?? 'Spotify token request failed.');
  }
  return result;
}

async function getValidIntegration(
  admin: SupabaseContext['supabaseAdmin'],
  userId: string,
): Promise<SpotifyIntegration> {
  const { data, error } = await admin.from('integrations')
    .select('access_token, refresh_token, expires_at')
    .eq('user_id', userId)
    .eq('provider', 'spotify')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Connect your Spotify account first.');

  const integration = data as SpotifyIntegration;
  if (new Date(integration.expires_at).getTime() > Date.now() + 60_000) return integration;

  const refreshed = await requestSpotifyToken({
    grant_type: 'refresh_token',
    refresh_token: integration.refresh_token,
  });
  const updated = {
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token ?? integration.refresh_token,
    expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
  };
  const { error: updateError } = await admin.from('integrations')
    .update(updated)
    .eq('user_id', userId)
    .eq('provider', 'spotify');
  if (updateError) throw new Error(updateError.message);
  return { ...integration, ...updated };
}

export default {
  fetch: withSupabase({
    auth: 'publishable',
    env: { url: supabaseUrl, publishableKeys, secretKeys },
    cors: { headers: corsHeaders },
  }, async (request, ctx) => {
    if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

    try {
      requiredSupabaseEnv();
      const authorization = request.headers.get('Authorization') ?? '';
      const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!token) throw new Error('Sign in before connecting Spotify.');

      const admin = ctx.supabaseAdmin;
      const { data: { user }, error: userError } = await admin.auth.getUser(token);
      if (userError || !user) throw new Error('Your session expired. Please sign in again.');

      const body = await request.json() as Record<string, unknown>;

      switch (body.action) {
      case 'start': {
        requiredSpotifyOAuthEnv();
        requiredSiteUrl();
        const redirectTo = validateRedirectTo(body.redirectTo);
        const state = await signState({
          userId: user.id,
          redirectTo,
          expiresAt: Date.now() + 10 * 60 * 1000,
          nonce: base64UrlEncode(crypto.getRandomValues(new Uint8Array(24))),
        });
        const authorizeUrl = new URL('https://accounts.spotify.com/authorize');
        authorizeUrl.search = new URLSearchParams({
          client_id: spotifyClientId,
          redirect_uri: redirectTo,
          response_type: 'code',
          scope: 'playlist-read-private playlist-read-collaborative',
          state,
        }).toString();
        return jsonResponse({ data: { authorizeUrl: authorizeUrl.toString() } });
      }

      case 'exchange': {
        requiredSpotifyOAuthEnv();
        requiredSiteUrl();
        const code = typeof body.code === 'string' ? body.code : '';
        const state = typeof body.state === 'string' ? body.state : '';
        const redirectTo = validateRedirectTo(body.redirectTo);
        if (!code) throw new Error('Spotify authorization code is missing. Start the Spotify connection again.');
        if (code.length > 4096) throw new Error('Spotify authorization code is invalid. Start the Spotify connection again.');
        if (!state) throw new Error('Spotify authorization state is missing. Start the Spotify connection again.');
        const stateData = await verifyState(state);
        if (stateData.userId !== user.id || stateData.redirectTo !== redirectTo) {
          throw new Error('Spotify authorization did not match the signed-in account.');
        }

        const token = await requestSpotifyToken({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectTo,
        });
        const { error } = await admin.from('integrations').upsert({
          user_id: user.id,
          provider: 'spotify',
          access_token: token.access_token,
          refresh_token: token.refresh_token ?? '',
          expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
          athlete_id: null,
          last_synced_at: null,
        }, { onConflict: 'user_id,provider' });
        if (error) throw new Error(error.message);
        return jsonResponse({ data: { connected: true } });
      }

      case 'status': {
        const { data, error } = await admin.from('integrations')
          .select('user_id')
          .eq('user_id', user.id)
          .eq('provider', 'spotify')
          .maybeSingle();
        if (error) throw new Error(error.message);
        return jsonResponse({ data: { connected: Boolean(data) } });
      }

      case 'playlists': {
        const integration = await getValidIntegration(admin, user.id);
        const rawOffset = Number(body.offset ?? 0);
        const offset = Number.isInteger(rawOffset) ? Math.min(100_000, Math.max(0, rawOffset)) : 0;
        const playlistsUrl = new URL('https://api.spotify.com/v1/me/playlists');
        playlistsUrl.search = new URLSearchParams({ limit: '50', offset: String(offset) }).toString();
        const response = await fetch(playlistsUrl, {
          headers: { Authorization: `Bearer ${integration.access_token}` },
        });
        if (!response.ok) {
          if (response.status === 401) throw new Error('Spotify authorization expired. Reconnect your account.');
          if (response.status === 403) {
            throw new Error('This Spotify account is not allowed to use the app yet. Add it to the Spotify app allowlist.');
          }
          throw new Error(`Spotify playlist request failed (${response.status}).`);
        }
        const result = await response.json() as {
          items?: SpotifyPlaylistItem[];
          total?: number;
          next?: string | null;
        };
        const items = (result.items ?? []).flatMap((playlist) => {
          const spotifyUrl = playlist.external_urls?.spotify;
          if (!playlist.id || !playlist.name || !spotifyUrl?.startsWith('https://open.spotify.com/playlist/')) {
            return [];
          }
          const imageUrl = playlist.images?.[0]?.url;
          return [{
            id: playlist.id,
            name: playlist.name,
            description: playlist.description ?? null,
            trackCount: playlist.items?.total ?? playlist.tracks?.total ?? 0,
            imageUrl: imageUrl?.startsWith('https://') ? imageUrl : null,
            spotifyUrl,
          }];
        });
        const total = result.total ?? items.length;
        const nextOffset = result.next && offset + 50 < total ? offset + 50 : null;
        return jsonResponse({ data: { items, total, nextOffset } });
      }

      case 'disconnect': {
        const { error } = await admin.from('integrations')
          .delete()
          .eq('user_id', user.id)
          .eq('provider', 'spotify');
        if (error) throw new Error(error.message);
        return jsonResponse({ data: { connected: false } });
      }

      default:
        return jsonResponse({ error: 'Unknown Spotify action.' }, 400);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Spotify request failed.';
      const status = message.includes('Sign in') || message.includes('session expired') ? 401 : 400;
      return jsonResponse({ error: message }, status);
    }
  }),
};
