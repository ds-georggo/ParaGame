import { useEffect, useMemo, useRef, useState } from 'react'
import { BOT_NAMES, BUILDING_TYPES, NEON_COLORS, UNIT_LIST } from '../game/constants'
import {
  buildInviteLink,
  createRoomChannel,
  generateRoomCode,
  getRoomCodeFromUrl,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase'
import { DinoIcon } from './DinoIcons'

function buildFourFactionRoster(humans) {
  const usedColors = new Set(humans.map((h) => h.color))
  const availableColors = NEON_COLORS.map((c) => c.hex).filter((hex) => !usedColors.has(hex))

  const roster = humans.slice(0, 4).map((h, idx) => ({
    id: `f_${idx}`,
    name: h.name || `Commander ${idx + 1}`,
    color: h.color,
    isBot: false,
    clientId: h.clientId,
  }))

  let botIdx = 0
  while (roster.length < 4) {
    const color = availableColors.shift() || NEON_COLORS[roster.length % NEON_COLORS.length].hex
    roster.push({
      id: `f_${roster.length}`,
      name: BOT_NAMES[botIdx % BOT_NAMES.length],
      color,
      isBot: true,
      clientId: null,
    })
    botIdx += 1
  }

  return roster
}

export function Lobby({ clientId, onStartMatch }) {
  const initialRoomFromUrl = useMemo(() => getRoomCodeFromUrl(), [])
  const [playerName, setPlayerName] = useState(
    () => localStorage.getItem('paragame_name') || 'DinoCommander',
  )
  const [selectedColor, setSelectedColor] = useState(NEON_COLORS[0].hex)
  const [roomCode, setRoomCode] = useState(() => initialRoomFromUrl || generateRoomCode())
  const [mode, setMode] = useState(() => (initialRoomFromUrl ? 'multiplayer' : 'singleplayer'))
  const [copied, setCopied] = useState(false)

  // Multiplayer room state
  const [roomStatus, setRoomStatus] = useState('disconnected') // disconnected | connecting | connected | error
  const [peers, setPeers] = useState([])
  const channelRef = useRef(null)
  const joinedAtRef = useRef(Date.now())

  useEffect(() => {
    localStorage.setItem('paragame_name', playerName)
  }, [playerName])

  // Manage Supabase Realtime Presence & Broadcast for Multiplayer Room mode
  useEffect(() => {
    if (mode !== 'multiplayer' || !isSupabaseConfigured) {
      setRoomStatus('disconnected')
      setPeers([])
      return
    }

    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    if (!cleanCode) {
      setRoomStatus('disconnected')
      setPeers([])
      return
    }

    setRoomStatus('connecting')
    joinedAtRef.current = Date.now()
    const channel = createRoomChannel(cleanCode, clientId)
    if (!channel) return
    channelRef.current = channel

    const syncPresenceList = () => {
      const state = channel.presenceState()
      const list = []
      for (const [key, entries] of Object.entries(state)) {
        if (!entries || entries.length === 0) continue
        const latest = entries[entries.length - 1]
        list.push({
          clientId: key,
          name: latest.name || 'Commander',
          color: latest.color || NEON_COLORS[0].hex,
          joinedAt: latest.joinedAt || 0,
        })
      }
      list.sort((a, b) => a.joinedAt - b.joinedAt || a.clientId.localeCompare(b.clientId))
      setPeers(list)
    }

    channel
      .on('presence', { event: 'sync' }, syncPresenceList)
      .on('presence', { event: 'join' }, syncPresenceList)
      .on('presence', { event: 'leave' }, syncPresenceList)
      .on('broadcast', { event: 'match_start' }, ({ payload }) => {
        if (!payload?.factions) return
        const localFaction = payload.factions.find((f) => f.clientId === clientId)
        if (!localFaction) return
        onStartMatch({
          mode: 'multiplayer',
          roomCode: cleanCode,
          factions: payload.factions,
          localFactionId: localFaction.id,
          hostClientId: payload.hostClientId,
          seed: payload.seed || 1337,
        })
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setRoomStatus('connected')
          await channel.track({
            name: playerName.trim() || 'Commander',
            color: selectedColor,
            joinedAt: joinedAtRef.current,
          })
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRoomStatus('error')
        }
      })

    return () => {
      if (supabase && channel) {
        supabase.removeChannel(channel)
      }
      channelRef.current = null
    }
    // Reconnect when roomCode or mode changes; name/color updates are tracked below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, roomCode, clientId])

  // Update presence metadata live when player edits name or color while connected
  useEffect(() => {
    if (mode !== 'multiplayer' || roomStatus !== 'connected' || !channelRef.current) return
    channelRef.current.track({
      name: playerName.trim() || 'Commander',
      color: selectedColor,
      joinedAt: joinedAtRef.current,
    })
  }, [playerName, selectedColor, mode, roomStatus])

  const isHost = useMemo(() => {
    if (peers.length === 0) return true
    return peers[0].clientId === clientId
  }, [peers, clientId])

  const previewRoster = useMemo(() => {
    const humans =
      mode === 'multiplayer' && peers.length > 0
        ? peers
        : [{ clientId, name: playerName.trim() || 'Commander', color: selectedColor }]
    return buildFourFactionRoster(humans)
  }, [mode, peers, clientId, playerName, selectedColor])

  const handleCopyInvite = async () => {
    const link = buildInviteLink(roomCode || 'PARAGAME')
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy invite link:', link)
    }
  }

  const handleStartSingleplayer = () => {
    const roster = buildFourFactionRoster([
      { clientId, name: playerName.trim() || 'Commander', color: selectedColor },
    ])
    onStartMatch({
      mode: 'singleplayer',
      roomCode: 'SOLO',
      factions: roster,
      localFactionId: roster[0].id,
      hostClientId: clientId,
      seed: Math.floor(Math.random() * 100000),
    })
  }

  const handleStartMultiplayer = async () => {
    if (!channelRef.current || roomStatus !== 'connected') return
    const humans =
      peers.length > 0
        ? peers
        : [{ clientId, name: playerName.trim() || 'Commander', color: selectedColor }]
    const roster = buildFourFactionRoster(humans)
    const seed = Math.floor(Math.random() * 100000)
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')

    await channelRef.current.send({
      type: 'broadcast',
      event: 'match_start',
      payload: {
        factions: roster,
        hostClientId: clientId,
        seed,
      },
    })

    const localFaction = roster.find((f) => f.clientId === clientId) || roster[0]
    onStartMatch({
      mode: 'multiplayer',
      roomCode: cleanCode,
      factions: roster,
      localFactionId: localFaction.id,
      hostClientId: clientId,
      seed,
    })
  }

  return (
    <div className="lobby-shell">
      <div className="lobby-card">
        <header className="lobby-header">
          <div className="lobby-brand">
            <div className="brand-badge" style={{ borderColor: selectedColor, boxShadow: `0 0 24px ${selectedColor}44` }}>
              <DinoIcon type="trex" color={selectedColor} size={36} />
            </div>
            <div>
              <h1>PARAGAME</h1>
              <p className="lobby-subtitle">Prehistoric Real-Time Strategy • 80% Territory Camp Domination</p>
            </div>
          </div>
          <div className="status-pill">
            <span className={`status-dot ${isSupabaseConfigured ? 'online' : 'offline'}`} />
            {isSupabaseConfigured ? 'Supabase Realtime Ready' : 'Offline Mode'}
          </div>
        </header>

        <div className="lobby-grid">
          <section className="lobby-panel">
            <h2>Commander Setup</h2>

            <label className="field-label">
              <span>Player Name</span>
              <input
                type="text"
                maxLength={18}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter commander name"
              />
            </label>

            <div className="field-label">
              <span>Neon Faction Color</span>
              <div className="color-picker">
                {NEON_COLORS.map((c) => {
                  const active = selectedColor === c.hex
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`color-swatch ${active ? 'active' : ''}`}
                      style={{
                        backgroundColor: c.hex,
                        boxShadow: active ? `0 0 16px ${c.hex}` : 'none',
                      }}
                      title={c.name}
                      onClick={() => setSelectedColor(c.hex)}
                    />
                  )
                })}
              </div>
            </div>

            <div className="mode-tabs">
              <button
                type="button"
                className={`mode-tab ${mode === 'singleplayer' ? 'active' : ''}`}
                onClick={() => setMode('singleplayer')}
              >
                Singleplayer (vs 3 AI Bots)
              </button>
              <button
                type="button"
                className={`mode-tab ${mode === 'multiplayer' ? 'active' : ''}`}
                onClick={() => setMode('multiplayer')}
              >
                Multiplayer Room
              </button>
            </div>

            <div className="field-label">
              <span>Room Code (Channel: paragame-{roomCode.toUpperCase() || '...'})</span>
              <div className="room-row">
                <input
                  type="text"
                  maxLength={12}
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                  }
                  placeholder="ROOM CODE"
                />
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setRoomCode(generateRoomCode())}
                >
                  Generate
                </button>
                <button type="button" className="secondary-btn" onClick={handleCopyInvite}>
                  {copied ? 'Copied!' : 'Copy Invite Link'}
                </button>
              </div>
            </div>

            {mode === 'singleplayer' ? (
              <button
                type="button"
                className="primary-btn"
                style={{ '--accent': selectedColor }}
                onClick={handleStartSingleplayer}
              >
                Play Singleplayer (vs 3 AI Bots)
              </button>
            ) : (
              <div className="mp-actions">
                <div className="mp-status-line">
                  <span>
                    Room Status:{' '}
                    <strong className={`mp-state-${roomStatus}`}>
                      {roomStatus === 'connected'
                        ? `Connected (${peers.length}/4 Players)`
                        : roomStatus === 'connecting'
                          ? 'Connecting to Supabase Realtime...'
                          : roomStatus === 'error'
                            ? 'Connection Error'
                            : 'Disconnected'}
                    </strong>
                  </span>
                  <span className="mp-hint">Empty slots auto-fill with AI Bots</span>
                </div>
                {isHost ? (
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ '--accent': selectedColor }}
                    disabled={roomStatus !== 'connected'}
                    onClick={handleStartMultiplayer}
                  >
                    Launch Multiplayer Match ({peers.length} Human + {Math.max(0, 4 - peers.length)} AI)
                  </button>
                ) : (
                  <div className="waiting-banner">
                    Waiting for Host ({peers[0]?.name || 'Host'}) to launch the match...
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="lobby-panel">
            <h2>4-Faction Match Roster</h2>
            <div className="roster-list">
              {previewRoster.map((f, idx) => (
                <div key={f.id} className="roster-row">
                  <span
                    className="roster-dot"
                    style={{ backgroundColor: f.color, boxShadow: `0 0 10px ${f.color}` }}
                  />
                  <span className="roster-name">
                    {f.name}
                    {f.clientId === clientId && <em className="tag-you">YOU</em>}
                    {mode === 'multiplayer' && !f.isBot && idx === 0 && (
                      <em className="tag-host">HOST</em>
                    )}
                  </span>
                  <span className="roster-slot">
                    {f.isBot ? 'AI Bot' : 'Human'} • Corner {idx + 1}
                  </span>
                </div>
              ))}
            </div>

            <h2 style={{ marginTop: '18px' }}>Dinosaur Units & Controls</h2>
            <div className="unit-legend">
              {UNIT_LIST.map((u) => (
                <div key={u.id} className="legend-card">
                  <DinoIcon type={u.id} color={selectedColor} size={30} />
                  <div className="legend-info">
                    <div className="legend-top">
                      <strong>
                        [{u.hotkey}] {u.name}
                      </strong>
                      <span className="amber-cost">
                        {u.requiresBuilding
                          ? `Needs ${BUILDING_TYPES[u.requiresBuilding].shortName}`
                          : 'Available at start'}
                      </span>
                    </div>
                    <span className="legend-role">{u.role}</span>
                  </div>
                </div>
              ))}
            </div>

            <ul className="controls-list">
              <li>
                <strong>Left-Click & Drag:</strong> Box-select dinosaurs • Click a Nest to set the production camp
              </li>
              <li>
                <strong>Right-Click:</strong> Move, attack, capture camps (4s), or send Foragers to gather Food / Wood / Stone
              </li>
              <li>
                <strong>Space:</strong> Select All Army • <strong>Q W E F T:</strong> Train • <strong>Z X C:</strong> Build • <strong>Arrows / Screen Edge / Wheel:</strong> Camera
              </li>
              <li>
                <strong>Victory:</strong> Hold <strong>80% of all camps (8/10)</strong> for <strong>15 seconds</strong>!
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
