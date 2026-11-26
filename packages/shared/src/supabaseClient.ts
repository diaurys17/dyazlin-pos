import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
}

export function createSupabasePosClient(env: SupabaseEnvConfig): SupabaseClient | null {
  if (!env.url || !env.anonKey) return null;
  return createClient(env.url, env.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 5,
      },
    },
  });
}
