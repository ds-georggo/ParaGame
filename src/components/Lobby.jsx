import { useEffect, useMemo, useRef, useState } from 'react'
import { assignBannerColors, BOT_NAMES, BUILDING_TYPES, NEON_COLORS, UNIT_LIST } from '../game/constants'
import { CAMPAIGN_MISSIONS, getCampaignUnlockedUnits, loadCampaignProgress } from '../game/campaign'
import { readSavedGame } from '../game/savedGame'
import { readSetting, writeSetting } from '../lib/storage'
import { buildInviteLink, generateRoomCode, getRoomCodeFromUrl, isSupabaseConfigured } from '../lib/roomCodes'
import { DinoIcon } from './DinoIcons'
import { ValleyExhibit } from './ValleyExhibit'
import { GraphicsSelect } from './ModelSwitch'

function buildFourFactionRoster(humans) {
  const roster = humans.slice(0, 4).map((h, idx) => {
    return {
      id: `f_${idx}`,
      name: h.name || `Commander ${idx + 1}`,
      color: h.color,
      isBot: false,
      clientId: h.clientId,
    }
  })

  let botIdx = 0
  while (roster.length < 4) {
    roster.push({
      id: `f_${roster.length}`,
      name: BOT_NAMES[botIdx % BOT_NAMES.length],
      isBot: true,
      clientId: null,
    })
    botIdx += 1
  }

  return assignBannerColors(roster)
}

export function Lobby({ clientId, initialRoom, onStartMatch, onOpenCampaign, modelLooks, onModelLook, quality, onQualityChange }) {
  const initialRoomFromUrl = useMemo(() => initialRoom || getRoomCodeFromUrl(), [initialRoom])
  const [savedGame] = useState(readSavedGame)
  const [difficulty, setDifficulty] = useState('standard')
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
    () => readSetting('paragame_name') || 'DinoCommander',
  )
  const [selectedColor, setSelectedColor] = useState(() => readSetting('paragame_color') || NEON_COLORS[0].hex)
  const [roomCode, setRoomCode] = useState(() => initialRoomFromUrl || generateRoomCode())
  const [mode, setMode] = useState(() => (initialRoomFromUrl ? 'multiplayer' : 'singleplayer'))
  const [copied, setCopied] = useState(false)
  const [realtime, setRealtime] = useState(null)

  // Multiplayer room state (powered by reliable Broadcast peer discovery)
  const [roomStatus, setRoomStatus] = useState('disconnected') // disconnected | connecting | connected | error
  const [peers, setPeers] = useState([])
  const [ready, setReady] = useState(false)
  const [starting, setStarting] = useState(false)
  const [launchError, setLaunchError] = useState('')
  const channelRef = useRef(null)
  const peersMapRef = useRef(new Map())
  const joinedAtRef = useRef(Date.now())
  const selfInfoRef = useRef({ name: playerName, color: selectedColor })

  useEffect(() => {
    selfInfoRef.current = { name: playerName.trim() || 'Commander', color: selectedColor, ready }
    writeSetting('paragame_name', playerName)
    writeSetting('paragame_color', selectedColor)
  }, [playerName, selectedColor, ready])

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
    setReady(false)
    setLaunchError('')
    setPeers([])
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
      ready: selfInfoRef.current.ready,
      joinedAt: joinedAtRef.current,
    })

    const upsertPeer = (p) => {
      if (!p?.clientId) return
      peersMapRef.current.set(p.clientId, {
        clientId: p.clientId,
        name: p.name || 'Commander',
        color: p.color || NEON_COLORS[0].hex,
        ready: Boolean(p.ready),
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
        if (cancelled || !payload?.matchId || !Array.isArray(payload.factions)) return
        const localFaction = payload.factions.find((f) => f.clientId === clientId)
        if (!localFaction) return
        onStartMatch({
          mode: 'multiplayer',
          matchId: payload.matchId,
          roomCode: cleanCode,
          factions: payload.factions,
          localFactionId: localFaction.id,
          hostClientId: payload.hostClientId,
          seed: payload.seed,
        })
      })
      .subscribe((status) => {
        if (cancelled) return
        if (status === 'SUBSCRIBED') {
          if (heartbeatId) window.clearInterval(heartbeatId)
          setRoomStatus('connected')
          upsertPeer(buildSelfPayload())
          channel.send({ type: 'broadcast', event: 'lobby_hello', payload: buildSelfPayload() }).catch(() => {})
          heartbeatId = window.setInterval(() => {
            if (cancelled || channelRef.current !== channel) return
            upsertPeer(buildSelfPayload())
            channel.send({ type: 'broadcast', event: 'lobby_state', payload: buildSelfPayload() }).catch(() => {})
          }, 2000)
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          window.clearInterval(heartbeatId)
          setRoomStatus('error')
        }
      })

    return () => {
      cancelled = true
      if (heartbeatId) window.clearInterval(heartbeatId)
      if (channel.state === 'joined') {
        channel.send({ type: 'broadcast', event: 'lobby_leave', payload: { clientId } }).catch(() => {})
      }
      supabase.removeChannel(channel)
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
      ready,
      joinedAt: joinedAtRef.current,
    }
    peersMapRef.current.set(clientId, { ...payload, lastSeen: Date.now() })
    const list = Array.from(peersMapRef.current.values()).sort(
      (a, b) => a.joinedAt - b.joinedAt || a.clientId.localeCompare(b.clientId),
    )
    setPeers(list)
    channelRef.current.send({ type: 'broadcast', event: 'lobby_state', payload }).catch(() => {})
  }, [playerName, selectedColor, ready, mode, roomStatus, clientId])

  const isHost = useMemo(() => {
    if (peers.length === 0) return true
    return peers[0].clientId === clientId
  }, [peers, clientId])
  const seats = peers.slice(0, 4)
  const roomFull = peers.length > 4 && !seats.some((p) => p.clientId === clientId)
  const canLaunch = isHost && roomStatus === 'connected' && seats.length > 0 &&
    seats.slice(1).every((player) => player.ready) && !starting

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
      difficulty: tutorial ? 'standard' : difficulty,
      roomCode: 'SOLO',
      factions: roster,
      localFactionId: roster[0].id,
      hostClientId: clientId,
      seed: Math.floor(Math.random() * 100000),
    })
  }

  const handleStartMultiplayer = async () => {
    const channel = channelRef.current
    if (!channel || !canLaunch) return
    setStarting(true)
    setLaunchError('')
    const roster = buildFourFactionRoster(seats)
    const seed = Math.floor(Math.random() * 100000)
    const matchId = generateRoomCode()
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')

    try {
      const status = await channel.send({
        type: 'broadcast',
        event: 'match_start',
        payload: { factions: roster, hostClientId: clientId, seed, matchId },
      })
      if (status !== 'ok') throw new Error(`Match start: ${status}`)
    } catch (error) {
      console.error('Could not launch match:', error)
      setLaunchError('Match start failed. Check your connection and try again.')
      setStarting(false)
      return
    }
    if (channelRef.current !== channel) return
    onStartMatch({
      mode: 'multiplayer',
      matchId,
      roomCode: cleanCode,
      factions: roster,
      localFactionId: roster[0].id,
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
                {savedGame?.error && <p role="alert">{savedGame.error}</p>}
                {savedGame?.checkpoint && (
                  <button type="button" className="continue-btn" onClick={() => onStartMatch(savedGame)}>
                    Continue · {savedGame.scenario?.title || 'Solo match'} · {savedGame.difficulty}
                  </button>
                )}
                <button type="button" className="landing-play" onClick={() => handleStartSingleplayer()}>
                  Play solo <span>vs. 3 AI clans</span><b aria-hidden="true">→</b>
                </button>
                <div className="solo-options">
                  <label>Solo AI
                    <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)}>
                      <option value="easy">Easy</option>
                      <option value="standard">Standard</option>
                      <option value="hard">Hard</option>
                    </select>
                  </label>
                  <GraphicsSelect quality={quality} onChange={onQualityChange} />
                </div>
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
                <button className="landing-back" type="button" disabled={starting} onClick={() => setMode('singleplayer')}>← Back to start</button>
                <h1>Multiplayer room</h1>
                <p>Share the code or invite link. Any empty seats go to AI clans.</p>
                <div className="field-label">
                  <label htmlFor="room-code">Room code</label>
                  <div className="room-row">
                    <input id="room-code" maxLength={12} value={roomCode} disabled={starting} placeholder="ROOM CODE"
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} />
                    <button type="button" className="secondary-btn" disabled={starting} onClick={() => setRoomCode(generateRoomCode())}>Generate</button>
                    <button type="button" className="secondary-btn" disabled={!roomCode} onClick={handleCopyInvite}>
                      {copied ? 'Copied!' : 'Copy Invite Link'}
                    </button>
                  </div>
                </div>
                <div className="mp-actions">
                  <span className={`mp-status-line mp-state-${roomStatus}`} role="status">
                    {!isSupabaseConfigured ? 'Multiplayer is not configured on this host.' : ({
                      connected: `Connected (${seats.length}/4 players)`,
                      connecting: 'Connecting to the room…',
                      error: 'Connection failed. Return to the start screen to retry.',
                      disconnected: 'Disconnected',
                    })[roomStatus]}
                  </span>
                  {launchError && <span role="alert">{launchError}</span>}
                  {roomFull ? <div className="waiting-banner">Room full. Generate another code to host a new match.</div> : isHost ? (
                    <button type="button" className="primary-btn" disabled={!canLaunch} onClick={handleStartMultiplayer}>
                      {starting ? 'Launching…' : roomStatus !== 'connected' ? 'Launch match' : !canLaunch ? 'Waiting for players to ready up…' :
                        `Launch match · ${seats.length} human + ${4 - seats.length} AI`}
                    </button>
                  ) : (
                    <button type="button" className="primary-btn" disabled={roomStatus !== 'connected'}
                      aria-pressed={ready} onClick={() => setReady(!ready)}>
                      {ready ? 'Ready · click to cancel' : 'Ready up'}
                    </button>
                  )}
                </div>
                <div className="roster-list">
                  {previewRoster.map((f, idx) => (
                    <div key={f.id} className="roster-row">
                      <span className="roster-dot" style={{ backgroundColor: f.color }} />
                      <span className="roster-name">
                        {f.name}
                        {f.clientId === clientId && <em className="tag-you">YOU</em>}
                        {!f.isBot && idx === 0 && <em className="tag-host">HOST</em>}
                        {!f.isBot && idx > 0 && seats[idx]?.ready && <em className="tag-you">READY</em>}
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
                <strong>Left-Click & Drag:</strong> Box-select dinosaurs • Click a Nest to set the active hatchery • Click an egg to cancel and refund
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
                <strong>Valley map:</strong> Left-click to look, right-click to issue orders • <strong>Esc:</strong> Cancel placement or open the menu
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
