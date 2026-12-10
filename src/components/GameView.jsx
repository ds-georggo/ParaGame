import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEngine } from '../game/audio'
import {
  CAMP_CAPTURE_RADIUS,
  DOMINATION_THRESHOLD,
  MAX_UNITS_PER_FACTION,
  UNIT_LIST,
  UNIT_TYPES,
} from '../game/constants'
import { GameEngine } from '../game/engine'
import { computeViewportTransform, renderGame, screenToWorld } from '../game/renderer'
import { createTerrainCanvas } from '../game/terrain'
import { createRoomChannel, supabase } from '../lib/supabase'
import { DinoIcon } from './DinoIcons'

export function GameView({ matchConfig, clientId, onExitToLobby, onPlayAgain }) {
  const canvasRef = useRef(null)
  const engineRef = useRef(null)
  const channelRef = useRef(null)
  const selectedIdsRef = useRef(new Set())
  const selectedSpawnCampRef = useRef(null)
  const dragBoxRef = useRef({ active: false, startX: 0, startY: 0, endX: 0, endY: 0 })
  const hoverCampRef = useRef(null)
  const transformRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 })

  const isAuthority =
    matchConfig.mode === 'singleplayer' || matchConfig.hostClientId === clientId

  const [hud, setHud] = useState(null)
  const [selectedCount, setSelectedCount] = useState(0)
  const [spawnCampId, setSpawnCampId] = useState(null)
  const [muted, setMuted] = useState(soundEngine.isMuted())
  const [netConnected, setNetConnected] = useState(matchConfig.mode === 'singleplayer')

  // Helper to broadcast multiplayer commands over Supabase Realtime
  const broadcastEvent = useCallback((event, payload) => {
    if (!channelRef.current) return
    channelRef.current.send({
      type: 'broadcast',
      event,
      payload,
    })
  }, [])

  // Initialize Engine, Terrain, Animation Loop, and Supabase Realtime Broadcast Sync
  useEffect(() => {
    const terrainCanvas = createTerrainCanvas(matchConfig.seed || 1337)
    const engine = new GameEngine({
      factions: matchConfig.factions,
      localFactionId: matchConfig.localFactionId,
      isAuthority,
      callbacks: {
        onSpawn: (unitType, factionId) => {
          if (factionId === matchConfig.localFactionId || unitType === 'trex') {
            soundEngine.playSpawn(unitType)
          }
        },
        onAttack: (isApex) => {
          soundEngine.playChomp(isApex)
        },
        onCampCaptured: (campId, ownerId) => {
          soundEngine.playCampCaptured(ownerId === matchConfig.localFactionId)
          if (isAuthority && matchConfig.mode === 'multiplayer') {
            broadcastEvent('camp_captured', { campId, ownerId })
          }
        },
        onDominationAlarm: (secondsLeft) => {
          soundEngine.playDominationAlarm(secondsLeft)
        },
        onMatchEnd: (winnerId, reason) => {
          soundEngine.playMatchEnd(winnerId === matchConfig.localFactionId)
          if (isAuthority && matchConfig.mode === 'multiplayer') {
            broadcastEvent('match_over', { winnerId, reason, snapshot: engine.exportSnapshot() })
          }
        },
      },
    })

    engineRef.current = engine
    selectedIdsRef.current = new Set()

    // Default active spawn camp to player's starting corner camp
    const initialOwned = engine.getOwnedCamps(matchConfig.localFactionId)[0]
    selectedSpawnCampRef.current = initialOwned ? initialOwned.id : null
    setSpawnCampId(selectedSpawnCampRef.current)
    setHud(engine.getHudState())

    // Connect Supabase Realtime Broadcast channel in Multiplayer mode
    let channel = null
    if (matchConfig.mode === 'multiplayer') {
      channel = createRoomChannel(matchConfig.roomCode, clientId)
      if (channel) {
        channelRef.current = channel
        channel
          .on('broadcast', { event: 'cmd_move' }, ({ payload }) => {
            if (!payload) return
            engine.commandMoveOrAttack(
              payload.factionId,
              payload.unitIds,
              payload.x,
              payload.y,
              payload.targetUnitId,
              payload.targetCampId,
            )
          })
          .on('broadcast', { event: 'cmd_spawn' }, ({ payload }) => {
            if (!payload) return
            engine.spawnUnit(payload.factionId, payload.unitType, payload.campId)
          })
          .on('broadcast', { event: 'state_sync' }, ({ payload }) => {
            if (!isAuthority && payload) {
              engine.applySnapshot(payload)
            }
          })
          .on('broadcast', { event: 'match_over' }, ({ payload }) => {
            if (!isAuthority && payload?.snapshot) {
              engine.applySnapshot(payload.snapshot)
            }
          })
          .subscribe((status) => {
            setNetConnected(status === 'SUBSCRIBED')
          })
      }
    }

    // Main 60fps requestAnimationFrame loop
    let rafId = 0
    let lastTs = performance.now()
    let hudAccum = 0
    let syncAccum = 0

    const frame = (ts) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000)
      lastTs = ts

      engine.step(dt)

      // Prune dead units from selection
      if (selectedIdsRef.current.size > 0) {
        const aliveIds = new Set(engine.units.map((u) => u.id))
        let changed = false
        for (const id of selectedIdsRef.current) {
          if (!aliveIds.has(id)) {
            selectedIdsRef.current.delete(id)
            changed = true
          }
        }
        if (changed) setSelectedCount(selectedIdsRef.current.size)
      }

      // Ensure spawn camp remains an owned camp
      const currentSpawnCamp = engine.camps.find((c) => c.id === selectedSpawnCampRef.current)
      if (!currentSpawnCamp || currentSpawnCamp.ownerId !== matchConfig.localFactionId) {
        const fallback = engine.getOwnedCamps(matchConfig.localFactionId)[0]
        const nextId = fallback ? fallback.id : null
        if (nextId !== selectedSpawnCampRef.current) {
          selectedSpawnCampRef.current = nextId
          setSpawnCampId(nextId)
        }
      }

      // Render responsive high-DPI canvas
      const canvas = canvasRef.current
      if (canvas) {
        const dpr = window.devicePixelRatio || 1
        const cssW = canvas.clientWidth
        const cssH = canvas.clientHeight
        const targetW = Math.floor(cssW * dpr)
        const targetH = Math.floor(cssH * dpr)
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }
        const ctx = canvas.getContext('2d')
        ctx.save()
        ctx.scale(dpr, dpr)
        transformRef.current = renderGame({
          ctx,
          width: cssW,
          height: cssH,
          terrainCanvas,
          engine,
          selectedUnitIds: selectedIdsRef.current,
          selectedSpawnCampId: selectedSpawnCampRef.current,
          dragBox: dragBoxRef.current,
          hoverCampId: hoverCampRef.current,
        })
        ctx.restore()
      }

      // Periodic React HUD refresh (~10 Hz)
      hudAccum += dt
      if (hudAccum >= 0.1 || engine.matchOver) {
        hudAccum = 0
        setHud(engine.getHudState())
      }

      // Authoritative host broadcasts Realtime snapshots (~6 Hz)
      if (isAuthority && matchConfig.mode === 'multiplayer' && channelRef.current) {
        syncAccum += dt
        if (syncAccum >= 0.16) {
          syncAccum = 0
          broadcastEvent('state_sync', engine.exportSnapshot())
        }
      }

      rafId = requestAnimationFrame(frame)
    }

    rafId = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(rafId)
      if (supabase && channel) {
        supabase.removeChannel(channel)
      }
      channelRef.current = null
    }
  }, [matchConfig, clientId, isAuthority, broadcastEvent])

  const handleSpawn = useCallback(
    (unitType) => {
      const engine = engineRef.current
      if (!engine || engine.matchOver) return
      const campId = selectedSpawnCampRef.current
      if (matchConfig.mode === 'multiplayer' && !isAuthority) {
        // Optimistic local spawn + broadcast to host
        broadcastEvent('cmd_spawn', {
          factionId: matchConfig.localFactionId,
          unitType,
          campId,
        })
        engine.spawnUnit(matchConfig.localFactionId, unitType, campId)
      } else {
        const unit = engine.spawnUnit(matchConfig.localFactionId, unitType, campId)
        if (unit && matchConfig.mode === 'multiplayer') {
          broadcastEvent('cmd_spawn', {
            factionId: matchConfig.localFactionId,
            unitType,
            campId,
          })
        }
      }
      setHud(engine.getHudState())
    },
    [matchConfig, isAuthority, broadcastEvent],
  )

  const handleSelectAllArmy = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const mine = engine.units.filter((u) => u.factionId === matchConfig.localFactionId)
    selectedIdsRef.current = new Set(mine.map((u) => u.id))
    setSelectedCount(selectedIdsRef.current.size)
    if (mine.length > 0) soundEngine.playSelect()
  }, [matchConfig.localFactionId])

  const handleToggleMute = useCallback(() => {
    const next = !soundEngine.isMuted()
    soundEngine.setMuted(next)
    setMuted(next)
  }, [])

  // Keyboard hotkeys: 1/2/3 spawn dinos, Space selects all army, M mutes
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      if (e.key === '1') {
        handleSpawn('raptor')
      } else if (e.key === '2') {
        handleSpawn('trike')
      } else if (e.key === '3') {
        handleSpawn('trex')
      } else if (e.code === 'Space') {
        e.preventDefault()
        handleSelectAllArmy()
      } else if (e.key.toLowerCase() === 'm') {
        handleToggleMute()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSpawn, handleSelectAllArmy, handleToggleMute])

  // Canvas pointer helpers
  const getCanvasPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const handleMouseDown = (e) => {
    const engine = engineRef.current
    if (!engine || engine.matchOver) return
    const pt = getCanvasPoint(e)

    if (e.button === 0) {
      // Start drag-box selection
      dragBoxRef.current = {
        active: true,
        startX: pt.x,
        startY: pt.y,
        endX: pt.x,
        endY: pt.y,
      }
    } else if (e.button === 2) {
      // Right-click command: move / attack enemy / capture camp
      if (selectedIdsRef.current.size === 0) return
      const world = screenToWorld(pt.x, pt.y, transformRef.current)

      // Check if clicking an enemy unit
      let targetEnemy = null
      let bestDist = 34
      for (const u of engine.units) {
        if (u.factionId === matchConfig.localFactionId) continue
        const d = Math.hypot(u.x - world.x, u.y - world.y)
        if (d < bestDist + UNIT_TYPES[u.type].radius) {
          bestDist = d
          targetEnemy = u
        }
      }

      // Check if clicking inside a camp
      let targetCamp = null
      if (!targetEnemy) {
        for (const c of engine.camps) {
          if (Math.hypot(c.x - world.x, c.y - world.y) <= CAMP_CAPTURE_RADIUS * 0.85) {
            targetCamp = c
            break
          }
        }
      }

      const unitIds = Array.from(selectedIdsRef.current)
      const destX = targetEnemy ? targetEnemy.x : targetCamp ? targetCamp.x : world.x
      const destY = targetEnemy ? targetEnemy.y : targetCamp ? targetCamp.y : world.y

      engine.commandMoveOrAttack(
        matchConfig.localFactionId,
        unitIds,
        destX,
        destY,
        targetEnemy ? targetEnemy.id : null,
        targetCamp ? targetCamp.id : null,
      )
      soundEngine.playCommand()

      if (matchConfig.mode === 'multiplayer') {
        broadcastEvent('cmd_move', {
          factionId: matchConfig.localFactionId,
          unitIds,
          x: destX,
          y: destY,
          targetUnitId: targetEnemy ? targetEnemy.id : null,
          targetCampId: targetCamp ? targetCamp.id : null,
        })
      }
    }
  }

  const handleMouseMove = (e) => {
    const engine = engineRef.current
    if (!engine) return
    const pt = getCanvasPoint(e)

    if (dragBoxRef.current.active) {
      dragBoxRef.current.endX = pt.x
      dragBoxRef.current.endY = pt.y
    }

    const world = screenToWorld(pt.x, pt.y, transformRef.current)
    let foundCamp = null
    for (const c of engine.camps) {
      if (Math.hypot(c.x - world.x, c.y - world.y) <= CAMP_CAPTURE_RADIUS * 0.85) {
        foundCamp = c.id
        break
      }
    }
    hoverCampRef.current = foundCamp
  }

  const handleMouseUp = (e) => {
    const engine = engineRef.current
    if (!engine || e.button !== 0 || !dragBoxRef.current.active) return

    const box = dragBoxRef.current
    box.active = false

    const dragDist = Math.hypot(box.endX - box.startX, box.endY - box.startY)
    const transform = computeViewportTransform(
      canvasRef.current.clientWidth,
      canvasRef.current.clientHeight,
    )

    if (dragDist < 8) {
      // Single left-click: select single unit OR select owned camp as active spawn point
      const world = screenToWorld(box.endX, box.endY, transform)

      let clickedUnit = null
      let bestDist = 30
      for (const u of engine.units) {
        if (u.factionId !== matchConfig.localFactionId) continue
        const d = Math.hypot(u.x - world.x, u.y - world.y)
        if (d < bestDist + UNIT_TYPES[u.type].radius) {
          bestDist = d
          clickedUnit = u
        }
      }

      if (clickedUnit) {
        selectedIdsRef.current = new Set([clickedUnit.id])
        setSelectedCount(1)
        soundEngine.playSelect()
        return
      }

      const clickedOwnedCamp = engine.camps.find(
        (c) =>
          c.ownerId === matchConfig.localFactionId &&
          Math.hypot(c.x - world.x, c.y - world.y) <= 55,
      )
      if (clickedOwnedCamp) {
        selectedSpawnCampRef.current = clickedOwnedCamp.id
        setSpawnCampId(clickedOwnedCamp.id)
        soundEngine.playSelect()
        return
      }

      // Clicked empty ground -> clear selection
      selectedIdsRef.current = new Set()
      setSelectedCount(0)
    } else {
      // Box-select all player's dinosaurs inside drag rectangle
      const p1 = screenToWorld(Math.min(box.startX, box.endX), Math.min(box.startY, box.endY), transform)
      const p2 = screenToWorld(Math.max(box.startX, box.endX), Math.max(box.startY, box.endY), transform)

      const nextSelected = new Set()
      for (const u of engine.units) {
        if (u.factionId !== matchConfig.localFactionId) continue
        if (u.x >= p1.x && u.x <= p2.x && u.y >= p1.y && u.y <= p2.y) {
          nextSelected.add(u.id)
        }
      }
      selectedIdsRef.current = nextSelected
      setSelectedCount(nextSelected.size)
      if (nextSelected.size > 0) soundEngine.playSelect()
    }
  }

  const localFactionHud = useMemo(
    () => hud?.factions.find((f) => f.id === matchConfig.localFactionId) || null,
    [hud, matchConfig.localFactionId],
  )

  const dominationFaction = useMemo(
    () => hud?.factions.find((f) => f.id === hud?.dominationFactionId) || null,
    [hud],
  )

  const winnerFaction = useMemo(
    () => hud?.factions.find((f) => f.id === hud?.winnerFactionId) || null,
    [hud],
  )

  const activeSpawnCampName = useMemo(() => {
    const camp = engineRef.current?.camps.find((c) => c.id === spawnCampId)
    return camp ? camp.name : 'No Owned Camp'
  }, [spawnCampId, hud])

  return (
    <div className="game-viewport">
      <canvas
        ref={canvasRef}
        className="game-canvas"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* TOP HUD: Territory Control Bar & Economy */}
      {hud && (
        <header className="top-hud">
          <div className="top-left-stats">
            <div className="amber-box">
              <span className="amber-gem" />
              <div>
                <div className="amber-value">{localFactionHud?.amber ?? 0}</div>
                <div className="amber-rate">
                  +{localFactionHud?.income.toFixed(1) ?? '0.0'}/s Amber
                </div>
              </div>
            </div>
            <div className="room-badge">
              {matchConfig.mode === 'multiplayer' ? (
                <>
                  <span className={`status-dot ${netConnected ? 'online' : 'offline'}`} />
                  Room {matchConfig.roomCode}
                </>
              ) : (
                'Solo vs 3 AI'
              )}
            </div>
          </div>

          <div className="territory-panel">
            <div className="territory-header">
              <span>TERRITORY CONTROL</span>
              <span className="dom-goal">80% (8/10 Camps) to Trigger Domination</span>
            </div>
            <div className="territory-bar">
              {hud.factions.map((f) => (
                <div
                  key={f.id}
                  className="territory-segment"
                  style={{
                    width: `${f.campPercent}%`,
                    backgroundColor: f.color,
                    boxShadow: f.campPercent > 0 ? `0 0 12px ${f.color}88` : 'none',
                  }}
                  title={`${f.name}: ${f.campsOwned}/10 camps (${f.campPercent}%)`}
                />
              ))}
              <div
                className="domination-marker"
                style={{ left: `${DOMINATION_THRESHOLD * 100}%` }}
                title="80% Domination Threshold"
              />
            </div>
            <div className="faction-pills">
              {hud.factions.map((f) => (
                <div
                  key={f.id}
                  className={`faction-pill ${f.id === matchConfig.localFactionId ? 'is-me' : ''}`}
                >
                  <span className="pill-dot" style={{ backgroundColor: f.color }} />
                  <span className="pill-name">{f.name}</span>
                  <strong style={{ color: f.color }}>{f.campPercent}%</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="top-actions">
            <button type="button" className="hud-icon-btn" onClick={handleToggleMute} title="Toggle Sound (M)">
              {muted ? '🔇 Muted' : '🔊 Sound'}
            </button>
            <button type="button" className="hud-icon-btn danger" onClick={onExitToLobby}>
              Exit
            </button>
          </div>
        </header>
      )}

      {/* DRAMATIC 15-SECOND DOMINATION COUNTDOWN BANNER */}
      {hud && !hud.matchOver && dominationFaction && (
        <div
          className="domination-banner"
          style={{
            borderColor: dominationFaction.color,
            boxShadow: `0 0 32px ${dominationFaction.color}66`,
          }}
        >
          <div className="dom-label">DOMINATION VICTORY COUNTDOWN</div>
          <div className="dom-main">
            <span style={{ color: dominationFaction.color }}>{dominationFaction.name}</span> holds{' '}
            <strong>{dominationFaction.campPercent}%</strong> —{' '}
            <span className="dom-timer">{hud.dominationTimer.toFixed(1)}s</span>
          </div>
          <div className="dom-sub">
            {dominationFaction.id === matchConfig.localFactionId
              ? 'Hold 80% of all camps until 0.0s to claim victory!'
              : 'Capture their camps immediately to break their 80% domination!'}
          </div>
        </div>
      )}

      {/* BOTTOM COMMAND HUD */}
      {hud && !hud.matchOver && (
        <footer className="bottom-hud">
          <div className="spawn-info">
            <span className="spawn-label">ACTIVE SPAWN CAMP</span>
            <strong style={{ color: localFactionHud?.color }}>{activeSpawnCampName}</strong>
            <span className="army-cap">
              Army: {localFactionHud?.unitCount ?? 0}/{MAX_UNITS_PER_FACTION} • Selected:{' '}
              {selectedCount}
            </span>
          </div>

          <div className="spawn-buttons">
            {UNIT_LIST.map((u) => {
              const canAfford =
                (localFactionHud?.amber ?? 0) >= u.cost &&
                spawnCampId !== null &&
                (localFactionHud?.unitCount ?? 0) < MAX_UNITS_PER_FACTION
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`spawn-btn ${canAfford ? 'ready' : 'locked'}`}
                  style={{ '--accent': localFactionHud?.color || '#00f5ff' }}
                  disabled={!canAfford}
                  onClick={() => handleSpawn(u.id)}
                  title={`${u.name} (${u.cost} Amber) — ${u.role}`}
                >
                  <span className="hotkey-badge">{u.hotkey}</span>
                  <DinoIcon type={u.id} color={localFactionHud?.color || '#00f5ff'} size={32} />
                  <div className="spawn-btn-text">
                    <span className="spawn-name">{u.name}</span>
                    <span className="spawn-meta">
                      {u.cost} Amber • {u.maxHp} HP
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="command-extras">
            <button
              type="button"
              className="select-all-btn"
              style={{ '--accent': localFactionHud?.color || '#00f5ff' }}
              onClick={handleSelectAllArmy}
            >
              Select All Army <span>[Space]</span>
            </button>
            <div className="controls-hint">
              LMB Drag: Select • RMB: Move / Attack / Capture • Click Owned Camp: Set Spawn
            </div>
          </div>
        </footer>
      )}

      {/* VICTORY / DEFEAT SUMMARY MODAL */}
      {hud?.matchOver && winnerFaction && (
        <div className="summary-backdrop">
          <div
            className="summary-modal"
            style={{
              borderColor: winnerFaction.color,
              boxShadow: `0 0 48px ${winnerFaction.color}44`,
            }}
          >
            <div className="summary-kicker">
              {winnerFaction.id === matchConfig.localFactionId ? 'APEX VICTORY' : 'EXTINCTION — DEFEAT'}
            </div>
            <h2 style={{ color: winnerFaction.color }}>
              {winnerFaction.id === matchConfig.localFactionId
                ? 'You Dominated the Island!'
                : `${winnerFaction.name} Wins!`}
            </h2>
            <p className="summary-reason">
              Win Condition: <strong>{hud.winReason}</strong> • Match Duration:{' '}
              <strong>
                {Math.floor(hud.time / 60)}m {Math.floor(hud.time % 60)}s
              </strong>
            </p>

            <table className="summary-table">
              <thead>
                <tr>
                  <th>Faction</th>
                  <th>Final Camps</th>
                  <th>Camps Captured</th>
                  <th>Dinos Spawned</th>
                  <th>Kills</th>
                </tr>
              </thead>
              <tbody>
                {[...hud.factions]
                  .sort((a, b) => b.campsOwned - a.campsOwned || b.campsCaptured - a.campsCaptured)
                  .map((f) => (
                    <tr
                      key={f.id}
                      className={f.id === matchConfig.localFactionId ? 'highlight-row' : ''}
                    >
                      <td>
                        <span className="pill-dot" style={{ backgroundColor: f.color }} />
                        {f.name}
                        {f.id === matchConfig.localFactionId ? ' (You)' : ''}
                      </td>
                      <td>
                        {f.campsOwned}/10 ({f.campPercent}%)
                      </td>
                      <td>{f.campsCaptured}</td>
                      <td>{f.dinosSpawned}</td>
                      <td>{f.kills}</td>
                    </tr>
                  ))}
              </tbody>
            </table>

            <div className="summary-actions">
              <button
                type="button"
                className="primary-btn"
                style={{ '--accent': localFactionHud?.color || '#00f5ff' }}
                onClick={onPlayAgain}
              >
                Play Again
              </button>
              <button type="button" className="secondary-btn" onClick={onExitToLobby}>
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
