import { createClient } from '@supabase/supabase-js'
import { isSupabaseConfigured } from './roomCodes'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  : null

export function createLobbyChannel(roomCode, clientId) {
  if (!supabase) return null
  const safeCode = String(roomCode || 'DEFAULT')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
  return supabase.channel(`paragame-lobby-${safeCode}`, {
    config: {
      broadcast: { self: false, ack: true },
      presence: { key: clientId },
    },
  })
}

export function createRoomChannel(roomCode, clientId, matchId) {
  if (!supabase) return null
  const safeCode = String(roomCode || 'DEFAULT')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
  return supabase.channel(`paragame-${safeCode}-${matchId}`, {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: clientId },
    },
  })
}
