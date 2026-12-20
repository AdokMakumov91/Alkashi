import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// Публичный ключ: новое имя (publishable) или прежнее (anon) — подойдёт любое.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

/** true, если в .env.local указаны настоящие URL и публичный ключ Supabase. */
export const isConfigured = Boolean(url && key && !url.includes('xxxxxxxx'));

// Ведущий и гость хранят сессию под разными ключами, поэтому
// ведущий может открыть /join/... в соседней вкладке и не потерять вход.
const isGuestPage =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/join');

export const supabase = createClient(
  isConfigured ? (url as string) : 'http://localhost:54321',
  isConfigured ? (key as string) : 'not-configured',
  {
    auth: {
      storageKey: isGuestPage ? 'boss-shots-guest' : 'boss-shots-host',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    realtime: { params: { eventsPerSecond: 10 } },
  },
);
