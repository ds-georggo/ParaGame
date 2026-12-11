import { useEffect, useMemo, useRef, useState } from 'react'
import { BOT_NAMES, BUILDING_TYPES, NEON_COLORS, UNIT_LIST } from '../game/constants'
import { CAMPAIGN_MISSIONS, getCampaignUnlockedUnits, loadCampaignProgress } from '../game/campaign'
import { buildInviteLink, generateRoomCode, getRoomCodeFromUrl, isSupabaseConfigured } from '../lib/roomCodes'
import { DinoIcon } from './DinoIcons'
import { ValleyExhibit } from './ValleyExhibit'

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

export function Lobby({ clientId, onStartMatch, onOpenCampaign, modelLooks, onModelLook }) {
  const initialRoomFromUrl = useMemo(() => getRoomCodeFromUrl(), [])
  const campaignProgress = useMemo(() => loadCampaignProgress(), [])
  const campaignCleared = useMemo(
    () => CAMPAIGN_MISSIONS.filter((m) => campaignProgress[m.id]?.completed).length,
    [campaignProgress],
  )
  const campaignUnlockedUnits = useMemo(
    () => getCampaignUnlockedUnits(campaignProgress),
    [campaignProgress],
  )
  const [playerName, setPlayerName] = useState(
    () => localStorage.getItem('paragame_name') || 'DinoCommander',
  )
  const [selectedColor, setSelectedColor] = useState(NEON_COLORS[0].hex)
  const [roomCode, setRoomCode] = useState(() => initialRoomFromUrl || generateRoomCode())
  const [mode, setMode] = useState(() => (initialRoomFromUrl ? 'multiplayer' : 'singleplayer'))
  const [copied, setCopied] = useState(false)
  const [realtime, setRealtime] = useState(null)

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

  useEffect(() => {
    if (mode !== 'multiplayer' || !isSupabaseConfigured || realtime) return
    let active = true
    setRoomStatus('connecting')
    import('../lib/supabase').then((module) => {
      if (active) setRealtime(module)
    }, (error) => {
      if (active) {
        console.error('Cannot load multiplayer:', error)
        setRoomStatus('error')
      }
    })
    return () => { active = false }
  }, [mode, realtime])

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

    if (!realtime) return
    const { createLobbyChannel, supabase } = realtime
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
  }, [mode, roomCode, clientId, realtime])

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

  const handleStartSingleplayer = (tutorial = false) => {
    const roster = buildFourFactionRoster([
      { clientId, name: playerName.trim() || 'Commander', color: selectedColor },
    ])
    onStartMatch({
      mode: 'singleplayer',
      tutorial,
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
    <main className="lobby-shell">
      <div className="lobby-card">
        <header className="lobby-header">
          <div className="lobby-brand">
            <div className="brand-crest">
              <div className="crest-inner">
                <DinoIcon type="trex" color={selectedColor} size={36} />
              </div>
            </div>
            <strong>ParaGame</strong>
          </div>
          <span className="landing-edition">Prehistoric strategy</span>
        </header>

        <div className="landing-hero">
          <div className="landing-copy">
            {mode === 'singleplayer' ? (
              <>
                <p className="landing-kicker">Four clans · Ten nests</p>
                <h1>Raise a herd.<br /><em>Rule the valley.</em></h1>
                <p className="landing-intro">Gather supplies, hatch dinosaurs and claim wild nests. Hold eight nests for fifteen seconds to win.</p>
                <button type="button" className="landing-play" onClick={() => handleStartSingleplayer()}>
                  Play solo <span>vs. 3 AI clans</span><b aria-hidden="true">→</b>
                </button>
                <div className="landing-actions landing-actions-3">
                  <button
                    type="button"
                    className="campaign-entry-btn"
                    onClick={() => onOpenCampaign?.({ playerName: playerName.trim() || 'DinoCommander', playerColor: selectedColor })}
                  >
                    Campaign <small>{campaignCleared}/{CAMPAIGN_MISSIONS.length} stages cleared</small>
                  </button>
                  <button type="button" onClick={() => handleStartSingleplayer(true)}>Learn to play <small>Guided tutorial</small></button>
                  <button type="button" onClick={() => setMode('multiplayer')}>Multiplayer <small>Create or join a room</small></button>
                </div>
              </>
            ) : (
              <section className="landing-room">
                <button className="landing-back" type="button" onClick={() => setMode('singleplayer')}>← Back to start</button>
                <h1>Multiplayer room</h1>
                <p>Share the code or invite link. Any empty seats go to AI clans.</p>
                <div className="field-label">
                  <label htmlFor="room-code">Room code</label>
                  <div className="room-row">
                    <input id="room-code" maxLength={12} value={roomCode} placeholder="ROOM CODE"
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} />
                    <button type="button" className="secondary-btn" onClick={() => setRoomCode(generateRoomCode())}>Generate</button>
                    <button type="button" className="secondary-btn" disabled={!roomCode} onClick={handleCopyInvite}>
                      {copied ? 'Copied!' : 'Copy Invite Link'}
                    </button>
                  </div>
                </div>
                <div className="mp-actions">
                  <span className={`mp-status-line mp-state-${roomStatus}`} role="status">
                    {!isSupabaseConfigured ? 'Multiplayer is not configured on this host.' : ({
                      connected: `Connected (${peers.length}/4 players)`,
                      connecting: 'Connecting to the room…',
                      error: 'Connection failed. Return to the start screen to retry.',
                      disconnected: 'Disconnected',
                    })[roomStatus]}
                  </span>
                  {isHost ? (
                    <button type="button" className="primary-btn" disabled={roomStatus !== 'connected'} onClick={handleStartMultiplayer}>
                      Launch match · {peers.length} human + {Math.max(0, 4 - peers.length)} AI
                    </button>
                  ) : <div className="waiting-banner">Waiting for {peers[0]?.name || 'the host'} to launch…</div>}
                </div>
                <div className="roster-list">
                  {previewRoster.map((f, idx) => (
                    <div key={f.id} className="roster-row">
                      <span className="roster-dot" style={{ backgroundColor: f.color }} />
                      <span className="roster-name">
                        {f.name}
                        {f.clientId === clientId && <em className="tag-you">YOU</em>}
                        {!f.isBot && idx === 0 && <em className="tag-host">HOST</em>}
                      </span>
                      <span className="roster-slot">{f.isBot ? 'AI Bot' : 'Human'} · Corner {idx + 1}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
          <ValleyExhibit modelLooks={modelLooks} onModelLook={onModelLook} />
        </div>
        <div className="landing-details">
          <details>
            <summary><span className="roster-dot" style={{ backgroundColor: selectedColor }} /> Commander <strong>{playerName || 'Commander'}</strong></summary>
            <div className="details-body">
              <label className="field-label">Player name
                <input maxLength={18} value={playerName} onChange={(e) => setPlayerName(e.target.value)} />
              </label>
              <div className="field-label">Faction banner
                <div className="color-picker">{NEON_COLORS.map((c) => (
                  <button key={c.id} type="button" aria-label={c.name} title={c.name}
                    aria-pressed={selectedColor === c.hex} className={`color-swatch ${selectedColor === c.hex ? 'active' : ''}`}
                    style={{ backgroundColor: c.hex }} onClick={() => setSelectedColor(c.hex)} />
                ))}</div>
              </div>
            </div>
          </details>
          <details>
            <summary>Field guide <strong>Dinosaurs &amp; controls</strong></summary>
            <div className="details-body">
            <div className="unit-legend">
              {UNIT_LIST.map((u) => (
                <div key={u.id} className="legend-card">
                  <DinoIcon type={u.id} color={selectedColor} size={30} />
                  <div className="legend-info">
                    <div className="legend-top">
                      <strong>
                        [{u.hotkey}] {u.name} <span className="role-pill">{u.roleTag}</span>
                        {campaignUnlockedUnits.has(u.id) && <span className="unlocked-pill">Unlocked</span>}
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
                <strong>Left-Click & Drag:</strong> Box-select dinosaurs • Click a Nest to set the active hatchery
              </li>
              <li>
                <strong>Right-Click:</strong> Move, attack, capture Nests (4s), or send Foragers to gather Food / Wood / Stone
              </li>
              <li>
                <strong>WASD / Arrows / Middle-Drag / Wheel:</strong> Smooth camera pan &amp; cursor zoom • <strong>H / Home:</strong> Center on Great Nest
              </li>
              <li>
                <strong>Q E R F T:</strong> Train Dinos • <strong>Z X C:</strong> Build • <strong>Space:</strong> Select Army • <strong>.</strong> Idle Forager
              </li>
              <li>
                <strong>Victory:</strong> Hold <strong>80% of all Nests (8/10)</strong> for <strong>15 seconds</strong>!
              </li>
            </ul>
            </div>
          </details>
        </div>
      </div>
    </main>
  )
}
