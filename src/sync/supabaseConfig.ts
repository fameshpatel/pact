import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Paste your Supabase Project URL and Anon Key below (Project Settings -> API)
export const SUPABASE_URL = 'https://supabase.com/dashboard/project/wkriynxnpfrldkeqbdac/settings/api-keys';
export const SUPABASE_ANON_KEY = 'sb_publishable_2suc1MbIeIJPiJkfQHQGQA_DgZAvrWR';

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return (
    SUPABASE_URL.trim().startsWith('https://') &&
    SUPABASE_ANON_KEY.trim().length > 20
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return client;
}
