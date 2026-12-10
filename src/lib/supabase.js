import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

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

export function createRoomChannel(roomCode, clientId) {
  if (!supabase) return null
  const safeCode = String(roomCode || 'DEFAULT')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
  return supabase.channel(`paragame-${safeCode}`, {
    config: {
      broadcast: { self: false, ack: false },
      presence: { key: clientId },
    },
  })
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export function getRoomCodeFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search)
    const raw = params.get('room')
    if (!raw) return ''
    return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12)
  } catch {
    return ''
  }
}

export function buildInviteLink(roomCode) {
  const url = new URL(window.location.href)
  url.searchParams.set('room', roomCode.toUpperCase())
  return url.toString()
}
