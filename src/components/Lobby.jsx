import { useEffect, useMemo, useRef, useState } from 'react'
import { BOT_NAMES, BUILDING_TYPES, NEON_COLORS, UNIT_LIST, WORLD_HEIGHT, WORLD_WIDTH } from '../game/constants'
import {
  drawPteranodonSprite,
  drawRaptorSprite,
  drawTrexSprite,
  drawTrikeSprite,
  drawWaterRipples,
} from '../game/renderer'
import { createTerrainCanvas } from '../game/terrain'
import {
  buildInviteLink,
  createLobbyChannel,
  generateRoomCode,
  getRoomCodeFromUrl,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase'
import { DinoIcon } from './DinoIcons'

function LobbyBackgroundCanvas() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const terrain = createTerrainCanvas(2026)

    // Ambient roaming dinosaurs & soaring Pteranodons across the sunlit valley
    const walkers = [
      { type: 'raptor', x: 960, y: 820, angle: 0.3, speed: 52, phase: 0, color: '#2563eb' },
      { type: 'raptor', x: 925, y: 855, angle: 0.32, speed: 50, phase: 1.8, color: '#2563eb' },
      { type: 'triceratops', x: 1320, y: 1120, angle: -2.4, speed: 28, phase: 0.9, color: '#d97706' },
      { type: 'triceratops', x: 1370, y: 1150, angle: -2.35, speed: 27, phase: 2.5, color: '#d97706' },
      { type: 'trex', x: 1580, y: 760, angle: 2.1, speed: 26, phase: 0.4, color: '#dc2626' },
      { type: 'raptor', x: 1710, y: 1030, angle: -1.1, speed: 48, phase: 3.1, color: '#0d9488' },
    ]
    const flyers = [
      { cx: 1360, cy: 960, rx: 390, ry: 220, speed: 0.34, t: 0.0, color: '#2563eb' },
      { cx: 1460, cy: 1020, rx: 460, ry: 260, speed: -0.26, t: 2.2, color: '#d97706' },
      { cx: 1280, cy: 880, rx: 320, ry: 190, speed: 0.41, t: 4.1, color: '#dc2626' },
    ]

    let rafId = 0
    let lastTs = performance.now()
    let elapsed = 0

    const frame = (ts) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000)
      lastTs = ts
      elapsed += dt

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr)
        canvas.height = Math.floor(h * dpr)
      }

      // Gentle scenic camera drift across the sunlit valley
      const camX = WORLD_WIDTH * 0.5 + Math.sin(elapsed * 0.11) * 380
      const camY = WORLD_HEIGHT * 0.5 + Math.cos(elapsed * 0.085) * 240
      const zoom = 0.88

      const ctx = canvas.getContext('2d')
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.fillStyle = '#3e5229'
      ctx.fillRect(0, 0, w, h)

      ctx.translate(w / 2, h / 2)
      ctx.scale(zoom, zoom)
      ctx.translate(-camX, -camY)

      ctx.drawImage(terrain, 0, 0)
      drawWaterRipples(ctx, elapsed)

      // Update & draw roaming ground dinosaurs
      for (const d of walkers) {
        d.angle += Math.sin(elapsed * 0.5 + d.phase) * 0.12 * dt
        d.x += Math.cos(d.angle) * d.speed * dt
        d.y += Math.sin(d.angle) * d.speed * dt
        if (d.x < 450 || d.x > WORLD_WIDTH - 450) d.angle = Math.PI - d.angle
        if (d.y < 380 || d.y > WORLD_HEIGHT - 380) d.angle = -d.angle
        d.phase += dt * (d.type === 'raptor' ? 11 : 7)

        ctx.save()
        ctx.translate(d.x, d.y)
        ctx.fillStyle = 'rgba(20, 28, 12, 0.34)'
        ctx.beginPath()
        ctx.ellipse(4, 6, d.type === 'trex' ? 28 : 18, d.type === 'trex' ? 16 : 10, d.angle, 0, Math.PI * 2)
        ctx.fill()
        ctx.rotate(d.angle)
        if (d.type === 'raptor') drawRaptorSprite(ctx, d.color, d.phase, false, false)
        else if (d.type === 'triceratops') drawTrikeSprite(ctx, d.color, d.phase, false, false)
        else drawTrexSprite(ctx, d.color, d.phase, false)
        ctx.restore()
      }

      // Update & draw soaring Pteranodons with offset ground wing shadows
      for (const f of flyers) {
        f.t += dt * f.speed
        const x = f.cx + Math.cos(f.t) * f.rx
        const y = f.cy + Math.sin(f.t) * f.ry
        const vx = -Math.sin(f.t) * f.rx * f.speed
        const vy = Math.cos(f.t) * f.ry * f.speed
        const angle = Math.atan2(vy, vx)
        const flapPhase = elapsed * 8.5 + f.t * 2
        const wingBeat = Math.sin(flapPhase) * 7

        // Ground wing shadow
        ctx.save()
        ctx.translate(x + 22, y + 26)
        ctx.rotate(angle)
        ctx.fillStyle = 'rgba(18, 26, 12, 0.32)'
        ctx.beginPath()
        ctx.moveTo(14, 0)
        ctx.lineTo(-2, -26 + wingBeat * 0.4)
        ctx.lineTo(-10, -8)
        ctx.lineTo(-16, 0)
        ctx.lineTo(-10, 8)
        ctx.lineTo(-2, 26 - wingBeat * 0.4)
        ctx.closePath()
        ctx.fill()
        ctx.restore()

        // Flying Pteranodon
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(angle)
        drawPteranodonSprite(ctx, f.color, flapPhase, false)
        ctx.restore()
      }

      ctx.restore()
      rafId = requestAnimationFrame(frame)
    }

    rafId = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(rafId)
  }, [])

  return <canvas ref={canvasRef} className="lobby-bg-canvas" aria-hidden="true" />
}

function buildFourFactionRoster(humans) {
  const usedColors = new Set()
  const palette = NEON_COLORS.map((c) => c.hex)

  const roster = humans.slice(0, 4).map((h, idx) => {
    let color = h.color
    if (!color || usedColors.has(color)) {
      color = palette.find((hex) => !usedColors.has(hex)) || palette[idx % palette.length]
    }
    usedColors.add(color)
    return {
      id: `f_${idx}`,
      name: h.name || `Commander ${idx + 1}`,
      color,
      isBot: false,
      clientId: h.clientId,
    }
  })

  let botIdx = 0
  while (roster.length < 4) {
    const color = palette.find((hex) => !usedColors.has(hex)) || palette[roster.length % palette.length]
    usedColors.add(color)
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

  // Multiplayer room state (powered by reliable Broadcast peer discovery)
  const [roomStatus, setRoomStatus] = useState('disconnected') // disconnected | connecting | connected | error
  const [peers, setPeers] = useState([])
  const channelRef = useRef(null)
  const peersMapRef = useRef(new Map())
  const joinedAtRef = useRef(Date.now())
  const selfInfoRef = useRef({ name: playerName, color: selectedColor })

  useEffect(() => {
    selfInfoRef.current = { name: playerName.trim() || 'Commander', color: selectedColor }
    localStorage.setItem('paragame_name', playerName)
  }, [playerName, selectedColor])

  // Manage Supabase Realtime Broadcast peer discovery & match_start on dedicated lobby channel
  useEffect(() => {
    if (mode !== 'multiplayer' || !isSupabaseConfigured) {
      setRoomStatus('disconnected')
      setPeers([])
      peersMapRef.current.clear()
      return
    }

    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    if (!cleanCode) {
      setRoomStatus('disconnected')
      setPeers([])
      peersMapRef.current.clear()
      return
    }

    let cancelled = false
    setRoomStatus('connecting')
    joinedAtRef.current = Date.now()
    peersMapRef.current = new Map()

    const channel = createLobbyChannel(cleanCode, clientId)
    if (!channel) return
    channelRef.current = channel

    const publishPeersState = () => {
      if (cancelled) return
      const now = Date.now()
      for (const [key, peer] of peersMapRef.current.entries()) {
        if (key !== clientId && now - peer.lastSeen > 7500) {
          peersMapRef.current.delete(key)
        }
      }
      const list = Array.from(peersMapRef.current.values()).sort(
        (a, b) => a.joinedAt - b.joinedAt || a.clientId.localeCompare(b.clientId),
      )
      setPeers(list)
    }

    const buildSelfPayload = () => ({
      clientId,
      name: selfInfoRef.current.name,
      color: selfInfoRef.current.color,
      joinedAt: joinedAtRef.current,
    })

    const upsertPeer = (p) => {
      if (!p?.clientId) return
      peersMapRef.current.set(p.clientId, {
        clientId: p.clientId,
        name: p.name || 'Commander',
        color: p.color || NEON_COLORS[0].hex,
        joinedAt: p.joinedAt || Date.now(),
        lastSeen: Date.now(),
      })
      publishPeersState()
    }

    let heartbeatId = null

    channel
      .on('broadcast', { event: 'lobby_hello' }, ({ payload }) => {
        upsertPeer(payload)
        // Reply immediately so the joining player sees us right away
        if (channelRef.current === channel) {
          channel.send({ type: 'broadcast', event: 'lobby_state', payload: buildSelfPayload() }).catch(() => {})
        }
      })
      .on('broadcast', { event: 'lobby_state' }, ({ payload }) => {
        upsertPeer(payload)
      })
      .on('broadcast', { event: 'lobby_leave' }, ({ payload }) => {
        if (payload?.clientId && payload.clientId !== clientId) {
          peersMapRef.current.delete(payload.clientId)
          publishPeersState()
        }
      })
      .on('broadcast', { event: 'match_start' }, ({ payload }) => {
        if (cancelled || !payload?.factions) return
        const localFaction =
          payload.factions.find((f) => f.clientId === clientId) ||
          payload.factions.find((f) => f.clientId !== payload.hostClientId) ||
          payload.factions[1]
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
      .subscribe((status) => {
        if (cancelled) return
        if (status === 'SUBSCRIBED') {
          setRoomStatus('connected')
          upsertPeer(buildSelfPayload())
          channel.send({ type: 'broadcast', event: 'lobby_hello', payload: buildSelfPayload() }).catch(() => {})
          heartbeatId = window.setInterval(() => {
            if (cancelled || channelRef.current !== channel) return
            upsertPeer(buildSelfPayload())
            channel.send({ type: 'broadcast', event: 'lobby_state', payload: buildSelfPayload() }).catch(() => {})
          }, 2000)
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRoomStatus('error')
        }
      })

    return () => {
      cancelled = true
      if (heartbeatId) window.clearInterval(heartbeatId)
      if (channel) {
        channel.send({ type: 'broadcast', event: 'lobby_leave', payload: { clientId } }).catch(() => {})
        if (supabase) supabase.removeChannel(channel)
      }
      if (channelRef.current === channel) channelRef.current = null
    }
    // Reconnect when roomCode or mode changes; name/color updates are broadcast below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, roomCode, clientId])

  // Broadcast name/color updates live while connected
  useEffect(() => {
    if (mode !== 'multiplayer' || roomStatus !== 'connected' || !channelRef.current) return
    const payload = {
      clientId,
      name: playerName.trim() || 'Commander',
      color: selectedColor,
      joinedAt: joinedAtRef.current,
    }
    peersMapRef.current.set(clientId, { ...payload, lastSeen: Date.now() })
    const list = Array.from(peersMapRef.current.values()).sort(
      (a, b) => a.joinedAt - b.joinedAt || a.clientId.localeCompare(b.clientId),
    )
    setPeers(list)
    channelRef.current.send({ type: 'broadcast', event: 'lobby_state', payload }).catch(() => {})
  }, [playerName, selectedColor, mode, roomStatus, clientId])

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
    await new Promise((r) => setTimeout(r, 120))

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
      <LobbyBackgroundCanvas />
      <div className="lobby-vignette" aria-hidden="true" />
      <div className="lobby-card">
        <header className="lobby-header">
          <div className="lobby-brand">
            <div className="brand-crest" style={{ '--crest-color': selectedColor }}>
              <div className="crest-inner">
                <DinoIcon type="trex" color={selectedColor} size={42} />
              </div>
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
              <span>Faction Banner Color</span>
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
                        [{u.hotkey}] {u.name} <span className="role-pill">{u.roleTag}</span>
                      </strong>
                      <span className="amber-cost">
                        {u.requiresBuilding
                          ? `Needs ${BUILDING_TYPES[u.requiresBuilding].shortName}`
                          : 'Available at start'}
                      </span>
                    </div>
                    <span className="legend-role">
                      {u.role} — {u.strengths}
                    </span>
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
                <strong>WASD / Arrows / Middle-Drag / Wheel:</strong> Smooth camera pan &amp; cursor zoom • <strong>H / Home:</strong> Center on Great Nest
              </li>
              <li>
                <strong>Q E R F T:</strong> Train Dinos • <strong>Z X C:</strong> Build • <strong>Space:</strong> Select Army • <strong>.</strong> Idle Forager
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
