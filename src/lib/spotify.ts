import { getSupabaseClient } from './supabase/client';

export interface SpotifyStatus {
  connected: boolean;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description: string | null;
  trackCount: number;
  imageUrl: string | null;
  spotifyUrl: string;
}

export interface SpotifyPlaylistPage {
  items: SpotifyPlaylist[];
  total: number;
  nextOffset: number | null;
}

interface SpotifyResponse<T> {
  data?: T;
  error?: unknown;
}

export async function callSpotify<T>(
  action: 'start' | 'exchange' | 'status' | 'playlists' | 'disconnect',
  body: Record<string, string | number> = {},
): Promise<T> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase authentication is not configured.');

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (sessionError) throw new Error(sessionError.message);
  if (!session) throw new Error('Please sign in again to connect Spotify.');
  if (!url || !anonKey) throw new Error('Supabase is not configured.');

  let response: Response;
  try {
    response = await fetch(`${url}/functions/v1/spotify`, {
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
      throw new Error('Cannot reach the Spotify Edge Function. Confirm it is deployed and this app uses the correct Supabase project URL.');
    }
    throw error;
  }

  let result: SpotifyResponse<T>;
  try {
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Invalid response body.');
    }
    result = payload as SpotifyResponse<T>;
  } catch {
    throw new Error(`Spotify request failed (${response.status}).`);
  }
  if (!response.ok || result.error) {
    throw new Error(typeof result.error === 'string' ? result.error : `Spotify request failed (${response.status}).`);
  }
  if (result.data === undefined || result.data === null) {
    throw new Error('Spotify Edge Function returned an unexpected response. Redeploy the Noctivrex Spotify function.');
  }
  return result.data;
}
