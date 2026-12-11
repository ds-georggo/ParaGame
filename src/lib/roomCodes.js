export const isSupabaseConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

export function getRoomCodeFromUrl() {
  const raw = new URLSearchParams(window.location.search).get('room') || ''
  return raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12)
}

export function buildInviteLink(roomCode) {
  const url = new URL(window.location.href)
  url.searchParams.set('room', roomCode.toUpperCase())
  return url.toString()
}
