import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEngine } from '../game/audio'
import { BIOMES, getNextMission, saveMissionResult } from '../game/campaign'
import {
  BUILDING_LIST,
  BUILDING_TYPES,
  CAMP_CAPTURE_RADIUS,
  DOMINATION_THRESHOLD,
  UNIT_LIST,
  UNIT_TYPES,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../game/constants'
import { GameEngine } from '../game/engine'
import { FogOfWar } from '../game/fog'
import { restoreGame, saveGame } from '../game/savedGame'
import { renderMinimap } from '../game/renderer'
import { Renderer3D } from '../game/renderer3d'
import { createTerrainCanvas } from '../game/terrain'
import { createRoomChannel, supabase } from '../lib/supabase'
import { DinoIcon } from './DinoIcons'
import { CommandPanel } from './CommandPanel'
import { GraphicsSelect, ModelSwitch } from './ModelSwitch'

const MINI_W = 210
const MINI_H = 150

const LESSON = [
  ['Find your Forager', 'Rival clans wait while you learn. Click a Forager at your nest, or press the period key (.) to select an idle worker.', 'Select a Forager'],
  ['Bring home wood', 'With a Forager selected, right-click a tree marked Wood. The worker gathers a bundle, then delivers it automatically.', 'Gather nearby wood'],
  ['Hatch a raider', 'Press E or choose Raptor in Clan Commands. Watch the hatchery queue until the new Velociraptor emerges.', 'Train a Raptor'],
  ['Claim a wild nest', 'Press Space, then right-click the green ping on the Valley Map. Hold the ring for four seconds. This nest has no guards.', 'Send army to practice nest'],
]

function applyCommand(engine, c) {
  switch (c.k) {
    case 'move':
      engine.commandMoveOrAttack(c.f, c.ids, c.x, c.y, c.tu ?? null, c.tc ?? null, c.ot ?? null)
      return true
    case 'queue':
      return engine.queueUnit(c.f, c.type, c.camp)
    case 'cancel':
      return engine.cancelEgg(c.f, c.camp, c.egg)
    case 'gather':
      engine.commandGather(c.f, c.ids, c.node)
      return true
    case 'build':
      return Boolean(engine.placeBuilding(c.f, c.type, c.x, c.y, c.ids?.[0] ?? null))
    case 'assist':
      engine.commandBuild(c.f, c.ids, c.bid)
      return true
    case 'stop':
      engine.commandStop(c.f, c.ids)
      return true
    case 'hold':
      engine.commandHoldPosition(c.f, c.ids)
      return true
    case 'rally':
      return engine.setRallyPoint(c.f, c.camp, c.x, c.y)
    default:
      return false
  }
}

function formatTime(sec) {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function MatchDialog({ title, onDismiss, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog className="match-dialog" ref={ref} aria-labelledby="match-dialog-title"
      onCancel={(event) => { event.preventDefault(); onDismiss?.() }}>
      <h2 id="match-dialog-title">{title}</h2>
      {children}
    </dialog>
  )
}

export function GameView({
  matchConfig,
  clientId,
  onExitToLobby,
  onPlayAgain,
  onRestart,
  onNextMission,
  modelLooks,
  onModelLook,
  quality,
  onQualityChange,
}) {
  const canvasRef = useRef(null)
  const miniRef = useRef(null)
  const renderer3dRef = useRef(null)
  const engineRef = useRef(null)
  const fogRef = useRef(null)
  const channelRef = useRef(null)
  const cameraRef = useRef({ x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 0.9 })
  const camVelRef = useRef({ x: 0, y: 0 })
  const panDragRef = useRef({ active: false, lastX: 0, lastY: 0 })
  const keysRef = useRef(new Set())
  const mouseRef = useRef({ x: 0, y: 0, inside: false })
  const selectedIdsRef = useRef(new Set())
  const previewIdsRef = useRef(new Set())
  const selectedCampRef = useRef(null)
  const selectedBuildingRef = useRef(null)
  const prodCampRef = useRef(null)
  const dragBoxRef = useRef({ active: false, startX: 0, startY: 0, endX: 0, endY: 0 })
  const dragElRef = useRef(null)
  const hoverCampRef = useRef(null)
  const modeRef = useRef(null)
  const ghostRef = useRef(null)
  const groupsRef = useRef({ 1: [], 2: [], 3: [] })
  const lastClickRef = useRef({ time: 0, unitId: null })
  const idleCursorRef = useRef(0)
  const practiceNest = useRef(null)
  const lookRef = useRef(modelLooks)
  const qualityRef = useRef(quality)
  const [modelStatus, setModelStatus] = useState({})
  useEffect(() => { lookRef.current = modelLooks }, [modelLooks])
  useEffect(() => {
    qualityRef.current = quality
    renderer3dRef.current?.setQuality(quality)
  }, [quality])

  const localId = matchConfig.localFactionId
  const multiplayer = matchConfig.mode === 'multiplayer'
  const isAuthority = !multiplayer || matchConfig.hostClientId === clientId
  const isCampaign = matchConfig.mode === 'campaign' && Boolean(matchConfig.scenario)
  const guided = matchConfig.mode === 'singleplayer' && matchConfig.tutorial === true
  const [lessonStep, setLessonStep] = useState(0)
  const [advisorToast, setAdvisorToast] = useState(null)
  const [campaignResult, setCampaignResult] = useState(null)
  const advisorTimerRef = useRef(null)

  const [hud, setHud] = useState(null)
  const [mode, setMode] = useState(null)
  const [muted, setMuted] = useState(soundEngine.isMuted())
  const [netConnected, setNetConnected] = useState(!multiplayer)
  const connectedRef = useRef(!multiplayer)
  const [failure, setFailure] = useState(null)
  const stoppedRef = useRef(false)
  const [menu, setMenu] = useState(null)
  const menuRef = useRef(null)
  const [saveStatus, setSaveStatus] = useState('')
  const [, setSelVersion] = useState(0)

  const broadcastEvent = useCallback((event, payload) => {
    const channel = channelRef.current
    if (channel?.state !== 'joined') return
    return channel.send({ type: 'broadcast', event, payload }).then((status) => {
      if (status !== 'ok') console.warn(`Could not send ${event}: ${status}`)
    }, (error) => console.error(`Could not send ${event}:`, error))
  }, [])

  const setModeBoth = useCallback((m) => {
    modeRef.current = m
    if (!m || !m.startsWith('build:')) ghostRef.current = null
    setMode(m)
  }, [])

  const openMenu = useCallback((next) => {
    menuRef.current = next
    setMenu(next)
    setSaveStatus('')
    setModeBoth(null)
    keysRef.current.clear()
    mouseRef.current.inside = false
    camVelRef.current = { x: 0, y: 0 }
    panDragRef.current.active = false
    dragBoxRef.current.active = false
    previewIdsRef.current.clear()
  }, [setModeBoth])

  const interruptMatch = useCallback((message) => {
    stoppedRef.current = true
    setFailure(message)
  }, [])

  const leaveMatch = async () => {
    if (multiplayer && !engineRef.current?.matchOver) {
      await broadcastEvent('player_left', { clientId })
    }
    onExitToLobby()
  }

  const handleSave = () => {
    const saved = saveGame(engineRef.current, matchConfig.seed, fogRef.current,
      cameraRef.current, groupsRef.current, prodCampRef.current)
    setSaveStatus(saved ? 'Saved on this device. Choose Continue in the lobby.' : 'Save failed. Check browser storage and free space.')
  }

  const dispatch = useCallback(
    (cmd) => {
      const engine = engineRef.current
      if (!engine || engine.matchOver || stoppedRef.current || menuRef.current || !connectedRef.current) return false
      if (isAuthority) return applyCommand(engine, cmd)
      broadcastEvent('cmd', cmd)
      return true
    },
    [isAuthority, broadcastEvent],
  )

  const refreshSel = useCallback(() => setSelVersion((v) => v + 1), [])

  const setSelection = useCallback(
    (ids, campId = null, buildingId = null) => {
      selectedIdsRef.current = new Set(ids)
      selectedCampRef.current = campId
      selectedBuildingRef.current = buildingId
      if (campId !== null) prodCampRef.current = campId
      if (guided && engineRef.current?.units.some((u) => u.factionId === localId && u.type === 'forager' && selectedIdsRef.current.has(u.id))) {
        setLessonStep((s) => s === 0 ? 1 : s)
      }
      refreshSel()
    },
    [guided, localId, refreshSel],
  )

  const getProdCamp = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return null
    return (
      engine.camps.find((c) => c.id === prodCampRef.current && c.ownerId === localId) ||
      engine.camps.find((c) => c.ownerId === localId) ||
      null
    )
  }, [localId])

  const openMatch = useCallback(() => {
    const scenario = matchConfig.scenario || null
    const checkpoint = matchConfig.checkpoint
    const biome = scenario?.biomeId ? BIOMES[scenario.biomeId] : null
    const terrainCanvas = createTerrainCanvas(matchConfig.seed || 1337, {
      biome,
      waterPonds: scenario?.waterPonds || null,
      camps: scenario?.camps || null,
    })
    const fog = new FogOfWar()
    fogRef.current = fog

    const engine = new GameEngine({
      factions: matchConfig.factions,
      localFactionId: localId,
      isAuthority,
      scenario,
      difficulty: matchConfig.difficulty || 'standard',
      callbacks: {
        onAdvisor: (text) => {
          setAdvisorToast(text)
          if (advisorTimerRef.current) clearTimeout(advisorTimerRef.current)
          advisorTimerRef.current = setTimeout(() => setAdvisorToast(null), 7000)
        },
        onSpawn: (unitType, factionId) => {
          if (factionId === localId || unitType === 'trex') soundEngine.playSpawn(unitType)
          if (guided && factionId === localId && unitType === 'raptor') {
            const next = practiceNest.current?.ownerId === localId ? LESSON.length : 3
            setLessonStep((s) => s === 2 ? next : s)
          }
        },
        onDelivery: (owner, resource) => {
          if (guided && owner === localId && resource === 'wood') setLessonStep((s) => s === 1 ? 2 : s)
        },
        onAttack: (isApex) => soundEngine.playChomp(isApex),
        onCampCaptured: (campId, ownerId) => {
          soundEngine.playCampCaptured(ownerId === localId)
          if (guided && ownerId === localId) setLessonStep((s) => s === 3 ? 4 : s)
        },
        onDominationAlarm: (secondsLeft) => soundEngine.playDominationAlarm(secondsLeft),
        onMatchEnd: (winnerId, reason) => {
          openMenu(null)
          soundEngine.playMatchEnd(winnerId === localId)
          if (scenario && winnerId === localId) {
            const bonusMet = Boolean(engine.scenarioState.bonusObjective?.done)
            const parMet = engine.time <= scenario.parTime
            const saved = saveMissionResult(scenario.id, {
              time: engine.time,
              bonusMet,
              parTime: scenario.parTime,
              difficulty: matchConfig.difficulty || 'standard',
            })
            setCampaignResult({ ...saved, bonusMet, parMet })
          }
          if (isAuthority && multiplayer) {
            broadcastEvent('match_over', { winnerId, reason, snapshot: engine.exportSnapshot() })
          }
        },
      },
    })
    if (checkpoint) {
      try {
        restoreGame(engine, fog, checkpoint)
      } catch (error) {
        console.error('Cannot restore match:', error)
        interruptMatch('Could not open this saved match. Start a new game to replace it.')
        return
      }
    }
    engineRef.current = engine

    const startCamp = engine.getOwnedCamps(localId)[0]
    prodCampRef.current = startCamp ? startCamp.id : null
    selectedIdsRef.current = new Set()
    selectedCampRef.current = null
    selectedBuildingRef.current = null
    if (checkpoint) {
      cameraRef.current = { ...checkpoint.camera }
      groupsRef.current = checkpoint.groups
      prodCampRef.current = checkpoint.hatchery
    } else if (startCamp) {
      // Center 3D AoE4 camera directly on the player's starting Great Nest
      cameraRef.current = { x: startCamp.x, y: startCamp.y, zoom: 1.05 }
      if (guided) {
        const distance = (c) => Math.hypot(c.x - startCamp.x, c.y - startCamp.y)
        practiceNest.current = engine.camps.filter((c) => c.ownerId === null).sort((a, b) => distance(a) - distance(b))[0]
        engine.units = engine.units.filter((u) => u.factionId !== WILD_FACTION_ID || u.homeCampId !== practiceNest.current.id)
      }
    }
    fog.update(engine, localId)
    setHud(engine.getHudState())

    const surface = canvasRef.current
    let r3d
    try {
      r3d = new Renderer3D(surface, fog, engine, matchConfig.seed || 1337,
        (type, status) => setModelStatus((previous) => ({ ...previous, [type]: status })), qualityRef.current)
    } catch (error) {
      console.error('Cannot start 3D match:', error)
      interruptMatch('3D is unavailable. Enable WebGL 2 and hardware acceleration or try a different browser.')
      return
    }
    renderer3dRef.current = r3d
    const contextLost = () => interruptMatch('The graphics context was lost. Try Low graphics or reload the page.')
    surface.addEventListener('webglcontextlost', contextLost)

    let cancelled = false
    let channel = null
    let watchdog
    if (multiplayer) {
      channel = createRoomChannel(matchConfig.roomCode, clientId, matchConfig.matchId)
      if (channel) {
        channelRef.current = channel
        let lastSignal = performance.now()
        const updateConnection = (connected) => {
          if (connectedRef.current === connected) return
          connectedRef.current = connected
          setNetConnected(connected)
        }
        const receiveState = (snapshot) => {
          if (isAuthority || cancelled || stoppedRef.current || !snapshot) return
          lastSignal = performance.now()
          engine.applySnapshot(snapshot)
          updateConnection(true)
        }
        channel
          .on('broadcast', { event: 'cmd' }, ({ payload }) => {
            if (isAuthority && payload && !engine.matchOver && !stoppedRef.current) {
              applyCommand(engine, payload)
              // Push immediate state update after processing remote player command
              broadcastEvent('state_sync', engine.exportSnapshot())
            }
          })
          .on('broadcast', { event: 'client_ready' }, () => {
            if (isAuthority) {
              broadcastEvent('state_sync', engine.exportSnapshot())
            }
          })
          .on('broadcast', { event: 'state_sync' }, ({ payload }) => receiveState(payload))
          .on('broadcast', { event: 'match_over' }, ({ payload }) => receiveState(payload?.snapshot))
          .on('broadcast', { event: 'player_left' }, ({ payload }) => {
            if (cancelled || engine.matchOver) return
            if (payload?.clientId === matchConfig.hostClientId) {
              interruptMatch('The host left. This match has ended.')
            } else if (isAuthority) {
              const departed = engine.factions.find((f) => f.clientId === payload?.clientId)
              if (departed) departed.isBot = true
            }
          })
          .subscribe((status) => {
            if (cancelled) return
            const ok = status === 'SUBSCRIBED'
            if (connectedRef.current) lastSignal = performance.now()
            updateConnection(ok && isAuthority)
            if (ok && !isAuthority) broadcastEvent('client_ready', { clientId })
          })
        watchdog = window.setInterval(() => {
          if (cancelled || stoppedRef.current || engine.matchOver || (isAuthority && connectedRef.current)) return
          const silence = performance.now() - lastSignal
          if (silence > 15000) {
            interruptMatch(isAuthority ? 'Room connection lost. This match has ended.' : 'Host unavailable. This match has ended.')
          } else if (silence > 3000) {
            updateConnection(false)
            if (!isAuthority) broadcastEvent('client_ready', { clientId })
          }
        }, 1000)
      } else interruptMatch('Multiplayer is not available on this host.')
    }

    let rafId = 0
    let lastTs = null
    let hudAccum = 0
    let syncAccum = 0
    let frameCount = 0

    const visibilityChanged = () => {
      lastTs = null
      if (!multiplayer && document.hidden && !engine.matchOver && !menuRef.current) openMenu('pause')
    }
    document.addEventListener('visibilitychange', visibilityChanged)

    const frame = (ts) => {
      if (stoppedRef.current) return
      if ((!multiplayer && menuRef.current) || !connectedRef.current) {
        lastTs = null
        rafId = requestAnimationFrame(frame)
        return
      }
      const elapsed = lastTs === null ? 0 : Math.min(2, (ts - lastTs) / 1000)
      const dt = Math.min(0.05, elapsed)
      lastTs = ts
      frameCount += 1

      engine.step(elapsed, !guided)

      if (selectedIdsRef.current.size > 0) {
        const alive = new Set(engine.units.map((u) => u.id))
        let changed = false
        for (const id of selectedIdsRef.current) {
          if (!alive.has(id)) {
            selectedIdsRef.current.delete(id)
            changed = true
          }
        }
        if (changed) refreshSel()
      }

      const canvas = canvasRef.current
      if (canvas && r3d) {
        const cssW = canvas.clientWidth
        const cssH = canvas.clientHeight

        // Smooth velocity-damped camera panning: WASD + Arrow keys + screen-edge scrolling
        const cam = cameraRef.current
        const vel = camVelRef.current
        const maxSpeed = 980 / cam.zoom
        let dirX = 0
        let dirY = 0
        const keys = keysRef.current
        if (keys.has('arrowleft') || keys.has('a')) dirX -= 1
        if (keys.has('arrowright') || keys.has('d')) dirX += 1
        if (keys.has('arrowup') || keys.has('w')) dirY -= 1
        if (keys.has('arrowdown') || keys.has('s')) dirY += 1
        const m = mouseRef.current
        if (m.inside && !dragBoxRef.current.active && !panDragRef.current.active) {
          if (m.x < 14) dirX -= 1
          if (m.x > window.innerWidth - 14) dirX += 1
          if (m.y < 14) dirY -= 1
          if (m.y > window.innerHeight - 14) dirY += 1
        }
        const len = Math.hypot(dirX, dirY)
        const targetVx = len > 0 ? (dirX / len) * maxSpeed : 0
        const targetVy = len > 0 ? (dirY / len) * maxSpeed : 0
        const blend = 1 - Math.exp(-14 * dt)
        vel.x += (targetVx - vel.x) * blend
        vel.y += (targetVy - vel.y) * blend
        if (Math.abs(vel.x) < 2) vel.x = 0
        if (Math.abs(vel.y) < 2) vel.y = 0
        cam.x += vel.x * dt
        cam.y += vel.y * dt
        r3d.clampTarget(cam)

        const fogUpdated = frameCount % 2 === 0
        if (fogUpdated) fog.update(engine, localId)

        r3d.syncAndRender({
          dt,
          modelLooks: lookRef.current,
          width: cssW,
          height: cssH,
          camera: cam,
          fog,
          engine,
          selectedUnitIds: selectedIdsRef.current,
          previewUnitIds: previewIdsRef.current,
          selectedCampId: selectedCampRef.current,
          selectedBuildingId: selectedBuildingRef.current,
          buildGhost: ghostRef.current,
          fogUpdated,
        })

        // Sync 2D drag-selection overlay div cleanly over WebGL canvas
        const dragEl = dragElRef.current
        if (dragEl) {
          const box = dragBoxRef.current
          if (box.active && Math.hypot(box.endX - box.startX, box.endY - box.startY) >= 6) {
            dragEl.style.display = 'block'
            dragEl.style.left = `${Math.min(box.startX, box.endX)}px`
            dragEl.style.top = `${Math.min(box.startY, box.endY)}px`
            dragEl.style.width = `${Math.abs(box.endX - box.startX)}px`
            dragEl.style.height = `${Math.abs(box.endY - box.startY)}px`
          } else {
            dragEl.style.display = 'none'
          }
        }

        const mini = miniRef.current
        if (mini) {
          const mw = mini.clientWidth
          const mh = mini.clientHeight
          const dpr = Math.min(window.devicePixelRatio || 1, 2)
          const pixelW = Math.max(1, Math.round(mw * dpr))
          const pixelH = Math.max(1, Math.round(mh * dpr))
          if (mini.width !== pixelW || mini.height !== pixelH) {
            mini.width = pixelW
            mini.height = pixelH
          }
          const mctx = mini.getContext('2d')
          mctx.setTransform(pixelW / Math.max(1, mw), 0, 0, pixelH / Math.max(1, mh), 0, 0)
          const quad = r3d.getVisibleGroundQuad(cssW, cssH)
          renderMinimap({
            ctx: mctx,
            width: mw,
            height: mh,
            terrainCanvas,
            fog,
            engine,
            camera: cam,
            viewW: cssW,
            viewH: cssH,
            quad,
          })
        }
      }

      hudAccum += elapsed
      if (hudAccum >= 0.1 || engine.matchOver) {
        hudAccum = 0
        setHud(engine.getHudState())
      }

      if (engine.matchOver) return
      if (isAuthority && multiplayer && channelRef.current) {
        syncAccum += elapsed
        if (syncAccum >= 0.16) {
          syncAccum = 0
          broadcastEvent('state_sync', engine.exportSnapshot())
        }
      }

      rafId = requestAnimationFrame(frame)
    }
    rafId = requestAnimationFrame(frame)

    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      window.clearInterval(watchdog)
      window.clearTimeout(advisorTimerRef.current)
      document.removeEventListener('visibilitychange', visibilityChanged)
      surface.removeEventListener('webglcontextlost', contextLost)
      r3d?.dispose()
      if (renderer3dRef.current === r3d) renderer3dRef.current = null
      if (supabase && channel) supabase.removeChannel(channel)
      if (channelRef.current === channel) channelRef.current = null
    }
  }, [matchConfig, clientId, isAuthority, broadcastEvent, localId, refreshSel, guided, multiplayer, openMenu, interruptMatch])

  useEffect(() => {
    let close
    // Let the loading state paint; a discarded StrictMode mount never allocates a world.
    const pending = requestAnimationFrame(() => { close = openMatch() })
    return () => { cancelAnimationFrame(pending); close?.() }
  }, [openMatch])

  useEffect(() => {
    const engine = engineRef.current
    const target = practiceNest.current
    if (!engine || !target || lessonStep !== 3) return
    const ping = { x: target.x, y: target.y, color: '#4ade80', createdAt: engine.time, until: Infinity }
    engine.minimapPings.push(ping)
    return () => { ping.until = engine.time }
  }, [lessonStep])

  const combatIds = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return []
    return engine.units
      .filter((u) => selectedIdsRef.current.has(u.id) && u.type !== 'forager')
      .map((u) => u.id)
  }, [])

  const handleQueue = useCallback(
    (type) => {
      const camp = getProdCamp()
      if (!camp) return
      if (dispatch({ k: 'queue', f: localId, type, camp: camp.id })) soundEngine.playSelect()
    },
    [dispatch, getProdCamp, localId],
  )

  const handleSelectAllArmy = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const army = engine.units.filter((u) => u.factionId === localId && u.type !== 'forager')
    setSelection(army.map((u) => u.id))
    if (army.length > 0) soundEngine.playSelect()
  }, [localId, setSelection])

  const handleStop = useCallback(() => {
    const ids = [...selectedIdsRef.current]
    if (ids.length) dispatch({ k: 'stop', f: localId, ids })
    setModeBoth(null)
  }, [dispatch, localId, setModeBoth])

  const handleHold = useCallback(() => {
    const ids = combatIds()
    if (ids.length) dispatch({ k: 'hold', f: localId, ids })
    setModeBoth(null)
  }, [combatIds, dispatch, localId, setModeBoth])

  const startMode = useCallback(
    (m) => {
      if (m === 'attack_move' && combatIds().length === 0) return
      if (m === 'rally' && !getProdCamp()) return
      setModeBoth(modeRef.current === m ? null : m)
    },
    [combatIds, getProdCamp, setModeBoth],
  )

  const startBuild = useCallback(
    (type) => {
      const engine = engineRef.current
      if (!engine) return
      if (!engine.isBuildingAllowed(type)) return
      const faction = engine.getFaction(localId)
      if (!engine.canAffordBuilding(faction, type)) return
      if (!engine.units.some((u) => u.factionId === localId && u.type === 'forager')) return
      setModeBoth(`build:${type}`)
    },
    [localId, setModeBoth],
  )

  const handleCenterOnNest = useCallback(() => {
    const camp = getProdCamp()
    if (!camp) return
    cameraRef.current.x = camp.x
    cameraRef.current.y = camp.y
    camVelRef.current = { x: 0, y: 0 }
    setSelection([], camp.id)
    soundEngine.playSelect()
  }, [getProdCamp, setSelection])

  const handleSelectIdleForager = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const idle = engine.units.filter(
      (u) =>
        u.factionId === localId &&
        u.type === 'forager' &&
        !u.hasOrder &&
        u.orderType !== 'gather' &&
        u.orderType !== 'return' &&
        u.orderType !== 'build',
    )
    if (idle.length === 0) return
    const pick = idle[idleCursorRef.current % idle.length]
    idleCursorRef.current += 1
    setSelection([pick.id])
    cameraRef.current.x = pick.x
    cameraRef.current.y = pick.y
    camVelRef.current = { x: 0, y: 0 }
    soundEngine.playSelect()
  }, [localId, setSelection])

  const handleToggleMute = useCallback(() => {
    const next = !soundEngine.isMuted()
    soundEngine.setMuted(next)
    setMuted(next)
  }, [])

  useEffect(() => {
    const unitByHotkey = new Map(UNIT_LIST.map((u) => [u.hotkey.toLowerCase(), u.id]))
    const buildByHotkey = new Map(BUILDING_LIST.map((b) => [b.hotkey.toLowerCase(), b.id]))

    const onKeyDown = (e) => {
      if (stoppedRef.current || engineRef.current?.matchOver) return
      const key = e.key.toLowerCase()
      if (key === 'escape') {
        e.preventDefault()
        if (e.repeat) return
        if (menuRef.current) openMenu(null)
        else if (modeRef.current) setModeBoth(null)
        else openMenu('pause')
        return
      }
      if (menuRef.current || !connectedRef.current || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return

      if (key.startsWith('arrow') || ['w', 'a', 's', 'd'].includes(key)) {
        if (key.startsWith('arrow')) e.preventDefault()
        keysRef.current.add(key)
        return
      }
      if (['1', '2', '3'].includes(key)) {
        e.preventDefault()
        const engine = engineRef.current
        if (!engine) return
        if (e.ctrlKey) {
          groupsRef.current[key] = [...selectedIdsRef.current]
        } else {
          const alive = new Set(engine.units.filter((u) => u.factionId === localId).map((u) => u.id))
          const ids = groupsRef.current[key].filter((id) => alive.has(id))
          if (ids.length) {
            setSelection(ids)
            const first = engine.units.find((u) => u.id === ids[0])
            if (first) {
              cameraRef.current.x = first.x
              cameraRef.current.y = first.y
            }
            soundEngine.playSelect()
          }
        }
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (unitByHotkey.has(key)) handleQueue(unitByHotkey.get(key))
      else if (buildByHotkey.has(key)) startBuild(buildByHotkey.get(key))
      else if (key === 'v') startMode('attack_move')
      else if (key === 'b') handleStop()
      else if (key === 'n') handleHold()
      else if (key === 'g') startMode('rally')
      else if (key === 'h' || key === 'home') handleCenterOnNest()
      else if (key === '.') handleSelectIdleForager()
      else if (e.code === 'Space') {
        e.preventDefault()
        handleSelectAllArmy()
      } else if (key === 'm') handleToggleMute()
    }
    const onKeyUp = (e) => keysRef.current.delete(e.key.toLowerCase())
    const onBlur = () => keysRef.current.clear()
    const onMouseMoveWin = (e) => {
      mouseRef.current = { x: e.clientX, y: e.clientY, inside: true }
    }
    const onLeave = () => {
      mouseRef.current.inside = false
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('mousemove', onMouseMoveWin)
    document.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('mousemove', onMouseMoveWin)
      document.removeEventListener('mouseleave', onLeave)
    }
  }, [
    handleQueue,
    startBuild,
    startMode,
    handleStop,
    handleHold,
    handleCenterOnNest,
    handleSelectIdleForager,
    handleSelectAllArmy,
    handleToggleMute,
    openMenu,
    setModeBoth,
    setSelection,
    localId,
  ])

  const getPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const toWorld = (pt) => {
    const canvas = canvasRef.current
    const r3d = renderer3dRef.current
    if (!canvas || !r3d) return { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 }
    return r3d.screenToWorld(pt.x, pt.y, canvas.clientWidth, canvas.clientHeight)
  }

  const getUnitsInScreenRect = (x1, y1, x2, y2) => {
    const engine = engineRef.current
    const r3d = renderer3dRef.current
    const canvas = canvasRef.current
    if (!engine || !r3d || !canvas) return []
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const ids = []
    for (const u of engine.units) {
      if (u.factionId !== localId) continue
      const yH = u.type === 'pteranodon' ? 72 : 14
      const sp = r3d.worldToScreen(u.x, u.y, yH, w, h)
      if (sp.inFront && sp.x >= x1 && sp.x <= x2 && sp.y >= y1 && sp.y <= y2) {
        ids.push(u.id)
      }
    }
    return ids
  }

  const executeMode = (m, world) => {
    const engine = engineRef.current
    if (m === 'attack_move') {
      const ids = combatIds()
      if (ids.length) {
        dispatch({ k: 'move', f: localId, ids, x: world.x, y: world.y, ot: 'attack_move' })
        soundEngine.playCommand()
      }
      setModeBoth(null)
    } else if (m === 'rally') {
      const camp = getProdCamp()
      if (camp) dispatch({ k: 'rally', f: localId, camp: camp.id, x: world.x, y: world.y })
      setModeBoth(null)
    } else if (m.startsWith('build:')) {
      const type = m.slice(6)
      if (!engine.canPlaceBuilding(localId, type, world.x, world.y)) return
      const foragers = engine.units
        .filter((u) => selectedIdsRef.current.has(u.id) && u.type === 'forager')
        .map((u) => u.id)
      if (dispatch({ k: 'build', f: localId, type, x: world.x, y: world.y, ids: foragers })) {
        soundEngine.playCommand()
        setModeBoth(null)
      }
    }
  }

  const handleRightClick = (world) => {
    const engine = engineRef.current
    const fog = fogRef.current
    if (modeRef.current) {
      setModeBoth(null)
      return
    }
    const ids = [...selectedIdsRef.current]
    if (ids.length === 0) {
      const camp = engine.camps.find((c) => c.id === selectedCampRef.current && c.ownerId === localId)
      if (camp) dispatch({ k: 'rally', f: localId, camp: camp.id, x: world.x, y: world.y })
      return
    }

    const selected = engine.units.filter((u) => selectedIdsRef.current.has(u.id))
    const foragers = selected.filter((u) => u.type === 'forager').map((u) => u.id)
    const combat = selected.filter((u) => u.type !== 'forager').map((u) => u.id)

    const node = engine.resources.find(
      (r) => r.amount > 0 && fog.isExplored(r.x, r.y) && Math.hypot(r.x - world.x, r.y - world.y) <= r.radius + 16,
    )
    if (node && foragers.length) {
      dispatch({ k: 'gather', f: localId, ids: foragers, node: node.id })
      if (combat.length) dispatch({ k: 'move', f: localId, ids: combat, x: node.x, y: node.y })
      soundEngine.playCommand()
      return
    }

    const site = engine.buildings.find(
      (b) =>
        b.factionId === localId &&
        !b.completed &&
        Math.hypot(b.x - world.x, b.y - world.y) <= (BUILDING_TYPES[b.type]?.radius || 40) + 10,
    )
    if (site && foragers.length) {
      dispatch({ k: 'assist', f: localId, ids: foragers, bid: site.id })
      soundEngine.playCommand()
      return
    }

    let enemy = null
    let best = Infinity
    for (const u of engine.units) {
      if (u.factionId === localId || !fog.isVisible(u.x, u.y)) continue
      const d = Math.hypot(u.x - world.x, u.y - world.y)
      if (d < UNIT_TYPES[u.type].radius + 20 && d < best) {
        best = d
        enemy = u
      }
    }
    if (enemy) {
      dispatch({ k: 'move', f: localId, ids, x: enemy.x, y: enemy.y, tu: enemy.id })
      soundEngine.playCommand()
      return
    }

    const camp = engine.camps.find(
      (c) => Math.hypot(c.x - world.x, c.y - world.y) <= CAMP_CAPTURE_RADIUS * 0.85,
    )
    if (camp && combat.length) {
      dispatch({ k: 'move', f: localId, ids: combat, x: camp.x, y: camp.y, tc: camp.id })
      if (foragers.length) dispatch({ k: 'move', f: localId, ids: foragers, x: world.x, y: world.y })
      soundEngine.playCommand()
      return
    }

    dispatch({ k: 'move', f: localId, ids, x: world.x, y: world.y })
    soundEngine.playCommand()
  }

  const handleMouseDown = (e) => {
    const engine = engineRef.current
    if (!engine || engine.matchOver || !connectedRef.current || stoppedRef.current) return
    const pt = getPoint(e)
    const world = toWorld(pt)
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      // Middle-mouse drag or Alt+Left-drag to grab and pan map smoothly
      e.preventDefault()
      panDragRef.current = { active: true, lastX: pt.x, lastY: pt.y }
      camVelRef.current = { x: 0, y: 0 }
      return
    }
    if (e.button === 0) {
      if (modeRef.current) {
        executeMode(modeRef.current, world)
        return
      }
      dragBoxRef.current = { active: true, startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y }
      previewIdsRef.current = new Set()
    } else if (e.button === 2) {
      handleRightClick(world)
    }
  }

  const handleMouseMove = (e) => {
    const engine = engineRef.current
    if (!engine) return
    const pt = getPoint(e)

    if (panDragRef.current.active) {
      const dx = pt.x - panDragRef.current.lastX
      const dy = pt.y - panDragRef.current.lastY
      panDragRef.current.lastX = pt.x
      panDragRef.current.lastY = pt.y
      cameraRef.current.x -= dx / cameraRef.current.zoom
      cameraRef.current.y -= dy / cameraRef.current.zoom
      return
    }

    if (dragBoxRef.current.active) {
      dragBoxRef.current.endX = pt.x
      dragBoxRef.current.endY = pt.y
      // Exact 3D screen-projected selection preview before mouse release
      const box = dragBoxRef.current
      if (Math.hypot(box.endX - box.startX, box.endY - box.startY) >= 8) {
        previewIdsRef.current = new Set(
          getUnitsInScreenRect(
            Math.min(box.startX, box.endX),
            Math.min(box.startY, box.endY),
            Math.max(box.startX, box.endX),
            Math.max(box.startY, box.endY),
          ),
        )
      } else {
        previewIdsRef.current = new Set()
      }
    }
    const world = toWorld(pt)
    const hover = engine.camps.find(
      (c) => Math.hypot(c.x - world.x, c.y - world.y) <= CAMP_CAPTURE_RADIUS * 0.85,
    )
    hoverCampRef.current = hover ? hover.id : null

    const m = modeRef.current
    if (m && m.startsWith('build:')) {
      const type = m.slice(6)
      const faction = engine.getFaction(localId)
      ghostRef.current = {
        type,
        x: world.x,
        y: world.y,
        valid: engine.canPlaceBuilding(localId, type, world.x, world.y) && engine.canAffordBuilding(faction, type),
      }
    }
  }

  const handleMouseUp = (e) => {
    if (panDragRef.current.active && (e.button === 1 || e.button === 0)) {
      panDragRef.current.active = false
      return
    }
    const engine = engineRef.current
    const box = dragBoxRef.current
    if (!engine || e.button !== 0 || !box.active) return
    box.active = false
    previewIdsRef.current = new Set()

    const dragDist = Math.hypot(box.endX - box.startX, box.endY - box.startY)
    if (dragDist < 8) {
      const world = toWorld({ x: box.endX, y: box.endY })

      const canvas = canvasRef.current
      const r3d = renderer3dRef.current
      let clicked = null
      let bestDist = Infinity
      for (const u of engine.units) {
        if (u.factionId !== localId) continue
        const yH = u.type === 'pteranodon' ? 72 : 14
        const sp = r3d.worldToScreen(u.x, u.y, yH, canvas.clientWidth, canvas.clientHeight)
        if (!sp.inFront) continue
        const d = Math.hypot(sp.x - box.endX, sp.y - box.endY)
        const hitRad = Math.max(22, UNIT_TYPES[u.type].radius * cameraRef.current.zoom * 1.15)
        if (d < hitRad && d < bestDist) {
          bestDist = d
          clicked = u
        }
      }
      if (clicked) {
        const now = performance.now()
        const isDoubleClick =
          lastClickRef.current.unitId === clicked.id && now - lastClickRef.current.time < 360
        lastClickRef.current = { time: now, unitId: clicked.id }

        if (isDoubleClick) {
          // Double-click selects all visible owned dinosaurs of the same type on screen
          const canvas = canvasRef.current
          const allVis = getUnitsInScreenRect(0, 0, canvas.clientWidth, canvas.clientHeight)
          const visSet = new Set(allVis)
          const matching = engine.units
            .filter((u) => visSet.has(u.id) && u.type === clicked.type)
            .map((u) => u.id)
          setSelection(matching.length ? matching : [clicked.id])
        } else {
          setSelection([clicked.id])
        }
        soundEngine.playSelect()
        return
      }

      const building = engine.buildings.find(
        (b) =>
          b.factionId === localId &&
          Math.hypot(b.x - world.x, b.y - world.y) <= (BUILDING_TYPES[b.type]?.radius || 40),
      )
      if (building) {
        setSelection([], null, building.id)
        soundEngine.playSelect()
        return
      }

      const camp = engine.camps.find(
        (c) => c.ownerId === localId && Math.hypot(c.x - world.x, c.y - world.y) <= 62,
      )
      if (camp) {
        setSelection([], camp.id)
        cameraRef.current.x = camp.x
        cameraRef.current.y = camp.y
        soundEngine.playSelect()
        return
      }
      setSelection([])
    } else {
      const ids = getUnitsInScreenRect(
        Math.min(box.startX, box.endX),
        Math.min(box.startY, box.endY),
        Math.max(box.startX, box.endX),
        Math.max(box.startY, box.endY),
      )
      setSelection(ids)
      if (ids.length) soundEngine.playSelect()
    }
  }

  const handleWheel = (e) => {
    const canvas = canvasRef.current
    const r3d = renderer3dRef.current
    if (!canvas || !r3d) return
    const cam = cameraRef.current
    const pt = getPoint(e)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const before = r3d.screenToWorld(pt.x, pt.y, w, h)
    cam.zoom = Math.max(0.45, Math.min(1.65, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)))
    r3d.updateCamera(cam)
    const after = r3d.screenToWorld(pt.x, pt.y, w, h)
    cam.x += before.x - after.x
    cam.y += before.y - after.y
  }

  const moveCameraFromMini = (e) => {
    const rect = miniRef.current.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH
    const y = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT
    if (e.button === 2) {
      handleRightClick({ x, y })
      return
    }
    if (e.type === 'mousedown' && e.button !== 0) return
    camVelRef.current = { x: 0, y: 0 }
    cameraRef.current.x = x
    cameraRef.current.y = y
  }

  const engine = engineRef.current
  const me = useMemo(() => hud?.factions.find((f) => f.id === localId) || null, [hud, localId])
  const winner = useMemo(
    () => hud?.factions.find((f) => f.id === hud?.winnerFactionId) || null,
    [hud],
  )
  const domFaction = useMemo(
    () => hud?.factions.find((f) => f.id === hud?.dominationFactionId) || null,
    [hud],
  )

  const prodCamp = getProdCamp()
  const selUnits = engine ? engine.units.filter((u) => selectedIdsRef.current.has(u.id)) : []
  const inspectSpecies = selUnits.length && selUnits.every((u) => u.type === selUnits[0].type) ? selUnits[0].type : null
  const selBuilding = engine?.buildings.find((b) => b.id === selectedBuildingRef.current) || null
  const selCamp = engine?.camps.find((c) => c.id === selectedCampRef.current) || null
  const hasForager = engine ? engine.units.some((u) => u.factionId === localId && u.type === 'forager') : false

  const typeCounts = {}
  for (const u of selUnits) typeCounts[u.type] = (typeCounts[u.type] || 0) + 1

  const requiredCamps = Math.ceil((hud?.totalCamps || 10) * DOMINATION_THRESHOLD)

  const practiceAction = () => {
    if (lessonStep === 2) { handleQueue('raptor'); return }
    if (lessonStep === 3) {
      const target = practiceNest.current
      const army = engine.units.filter((u) => u.factionId === localId && !UNIT_TYPES[u.type].isWorker)
      if (!army.length || !target) return
      const ids = army.map((u) => u.id)
      setSelection(ids)
      dispatch({ k: 'move', f: localId, ids, x: target.x, y: target.y, tc: target.id })
      cameraRef.current.x = target.x
      cameraRef.current.y = target.y
      return
    }
    const workers = engine.units.filter((u) => u.factionId === localId && u.type === 'forager')
    const worker = workers.find((u) => selectedIdsRef.current.has(u.id)) || workers.find((u) => !u.hasOrder) || workers[0]
    if (!worker) return
    setSelection([worker.id])
    cameraRef.current.x = worker.x
    cameraRef.current.y = worker.y
    if (lessonStep === 1) {
      const distance = (r) => Math.hypot(r.x - worker.x, r.y - worker.y)
      const tree = engine.resources.filter((r) => r.type === 'wood' && r.amount > 0 && fogRef.current.isExplored(r.x, r.y))
        .sort((a, b) => distance(a) - distance(b))[0]
      if (tree) dispatch({ k: 'gather', f: localId, ids: [worker.id], node: tree.id })
    }
  }

  return (
    <div className={`game-viewport ${mode ? 'mode-active' : ''}`} data-lesson={guided ? lessonStep : undefined}>
      {/* ZONE 1: FIXED 44px TOP RESOURCE & ERA BAR (NEVER OVERLAPS MAP) */}
      {hud && me && (
        <header className="top-bar">
          <div className="res-group">
            <div className="res-chip" title="Food (Berry Bushes & Carcasses)">
              <span className="res-ico food" />
              <strong>{me.food}</strong>
            </div>
            <div className="res-chip" title="Wood (Prehistoric Trees)">
              <span className="res-ico wood" />
              <strong>{me.wood}</strong>
            </div>
            <div className="res-chip" title="Stone (Rock Outcrops)">
              <span className="res-ico stone" />
              <strong>{me.stone}</strong>
            </div>
            <div className="res-chip" title="Amber (passive income from captured Nests)">
              <span className="res-ico amber" />
              <strong>{me.amber}</strong>
              <em>+{me.amberIncome.toFixed(1)}/s</em>
            </div>
            <div className={`res-chip ${me.supplyUsed >= me.supplyCap ? 'capped' : ''}`} title="Population">
              <span className="res-ico pop" />
              <strong>
                {me.supplyUsed}/{me.supplyCap}
              </strong>
            </div>
            {me.idleForagers > 0 && (
              <button
                type="button"
                className="idle-worker-btn"
                onClick={handleSelectIdleForager}
                aria-label={`Select an idle Forager (${me.idleForagers} available)`}
                title="Click or press [.] to select & center on an idle Forager"
              >
                Idle<span className="top-wide"> Forager</span>: {me.idleForagers} [.]
              </button>
            )}
          </div>

          <div className="top-right-info">
            <span className="epoch-name">{me.epoch}</span>
            <span className="match-timer">{formatTime(hud.time)}</span>
            <span className="dom-chip" title="Territory control"><span className="top-wide">Territory </span>{me.campPercent}%</span>
            <span className="room-chip">
              {multiplayer ? (
                <>
                  <span className={`status-dot ${netConnected ? 'online' : 'offline'}`} />
                  Room {matchConfig.roomCode}
                </>
              ) : isCampaign ? (
                `Stage ${matchConfig.scenario.stage} · ${matchConfig.difficulty === 'hard' ? 'Hard' : 'Standard'}`
              ) : (
                guided ? 'Guided practice' : `Solo · ${matchConfig.difficulty || 'standard'}`
              )}
            </span>
            <button type="button" className="wood-btn" onClick={handleCenterOnNest} title="Center on Great Nest [H]">
              Nest [H]
            </button>
            <button type="button" className="wood-btn" onClick={handleToggleMute} title="Toggle sound (M)" aria-pressed={!muted}>
              {muted ? 'Muted' : 'Sound on'}
            </button>
            <button type="button" className="wood-btn" title="Menu [Esc]" onClick={() => openMenu('pause')}>
              {multiplayer ? 'Menu' : 'Pause'}
            </button>
            <button type="button" className="wood-btn danger" onClick={() => openMenu('leave')}>
              Exit
            </button>
          </div>
        </header>
      )}

      {/* ZONE 2: DEDICATED PLAYABLE MAP VIEWPORT (flex: 1, min-height: 0) */}
      <main className="canvas-stage">
        <canvas
          ref={canvasRef}
          className="game-canvas"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div ref={dragElRef} className="drag-select-box" style={{ display: 'none' }} />

        {!hud && <div className="valley-loading" role="status">Preparing the valley…</div>}
        {hud && guided && (
          <aside className="victory-panel practice-guide" aria-label="Guided tutorial">
            <div className="practice-progress">Field lesson · {Math.min(lessonStep + 1, LESSON.length)} / {LESSON.length}</div>
            <div aria-live="polite">
              <h2>{LESSON[lessonStep]?.[0] || 'Your clan is ready.'}</h2>
              <p>{LESSON[lessonStep]?.[1] || 'You can feed a clan, hatch a herd and claim territory. In a full match, hold 8 of 10 nests for 15 seconds to win.'}</p>
            </div>
            <button type="button" className="primary-btn" onClick={lessonStep === LESSON.length ? onPlayAgain : practiceAction}>
              {LESSON[lessonStep]?.[2] || 'Start a solo match'}
            </button>
            <button type="button" className="landing-back" onClick={() => openMenu('leave')}>Leave tutorial</button>
          </aside>
        )}
        {hud && isCampaign && hud.scenario && (
          <aside className="victory-panel mission-panel" aria-label="Mission objectives">
            <header className="mission-head">
              <span className="mission-stage-tag">STAGE {hud.scenario.stage}</span>
              <span className="vp-title">{hud.scenario.title}</span>
              <span className="mission-nests-pill">{me?.campsOwned ?? 0}/{hud.totalCamps || 10} Nests</span>
            </header>
            {hud.scenario.nextWave && (
              <button
                type="button"
                className="wave-countdown"
                title="Click to inspect incoming wave direction"
                onClick={() => {
                  cameraRef.current.x = hud.scenario.nextWave.x
                  cameraRef.current.y = hud.scenario.nextWave.y
                }}
              >
                ⚔ Incoming wave in <strong>{formatTime(hud.scenario.nextWave.remaining)}</strong>
              </button>
            )}
            <ul className="mission-obj-list">
              {hud.scenario.objectives.map((o) => (
                <li key={o.id} className={o.done ? 'done' : ''}>
                  <span className="obj-check" aria-hidden="true">{o.done ? '✓' : '▸'}</span>
                  <span className="obj-label">{o.label}</span>
                  {o.progressText && <span className="obj-prog">{o.progressText}</span>}
                </li>
              ))}
            </ul>
            {hud.scenario.bonusObjective && (
              <div className={`mission-bonus ${hud.scenario.bonusObjective.done ? 'done' : 'active'}`}>
                <span className="bonus-star" aria-hidden="true">★</span>
                <span className="bonus-text">{hud.scenario.bonusObjective.label.replace(/^Bonus:\s*/i, '')}</span>
                <strong>{hud.scenario.bonusObjective.progressText}</strong>
              </div>
            )}
            <div className="mission-par-row">
              <span>★ Par Time {formatTime(hud.scenario.parTime)}</span>
              <span>{hud.scenario.difficulty === 'hard' ? 'Hard AI' : 'Standard'}</span>
            </div>
            {hud.scenario.canClaimVictory && !hud.matchOver && (
              <div className="mission-claim">
                <strong role="status">Objectives met. Keep playing for the bonus or finish now.</strong>
                <button type="button" className="primary-btn" onClick={() => engine.claimVictory()}>Claim victory</button>
              </div>
            )}
          </aside>
        )}
        {hud && !guided && !isCampaign && (
          <aside className="victory-panel">
            <div className="vp-title">PATHS TO VICTORY &amp; SCORE</div>
            <div className="vp-sub">
              Domination: hold {requiredCamps}/{hud.totalCamps || 10} Nests (80%) for 15s
              {me ? ` — you: ${me.campsOwned}/${hud.totalCamps || 10}` : ''}
            </div>
            <div className="vp-bar">
              {hud.factions.map((f) => (
                <div
                  key={f.id}
                  className="vp-seg"
                  style={{ width: `${f.campPercent}%`, backgroundColor: f.color }}
                  title={`${f.name}: ${f.campsOwned}/${hud.totalCamps || 10} Nests`}
                />
              ))}
              <div className="vp-marker" style={{ left: `${DOMINATION_THRESHOLD * 100}%` }} />
            </div>
            {hud.factions.map((f) => (
              <div key={f.id} className={`vp-row ${f.id === localId ? 'is-me' : ''}`}>
                <span className="vp-dot" style={{ backgroundColor: f.color }} />
                <span className="vp-name">{f.name}{multiplayer && f.isBot ? ' (AI)' : ''}</span>
                <span className="vp-camps">{f.campsOwned} {f.campsOwned === 1 ? 'Nest' : 'Nests'}</span>
                <strong>{f.score}</strong>
              </div>
            ))}
          </aside>
        )}

        {advisorToast && !hud?.matchOver && !domFaction && !mode && (
          <div className="advisor-toast" role="status" aria-live="polite" onClick={() => setAdvisorToast(null)}>
            <span className="advisor-tag">ADVISOR</span>
            <span>{advisorToast}</span>
          </div>
        )}

        {hud && !hud.matchOver && domFaction && (
          <div className="domination-banner" style={{ borderColor: domFaction.color }}>
            <div className="dom-label">DOMINATION VICTORY COUNTDOWN</div>
            <div className="dom-main">
              <span style={{ color: domFaction.color }}>{domFaction.name}</span> holds {domFaction.campPercent}% —{' '}
              <span className="dom-timer">{hud.dominationTimer.toFixed(1)}s</span>
            </div>
            <div className="dom-sub">
              {domFaction.id === localId
                ? 'Hold 80% of all Nests until the timer ends!'
                : 'Capture their Nests now to break the domination!'}
            </div>
          </div>
        )}

        {mode && (
          <div className="mode-hint">
            {mode === 'attack_move' && 'Attack-Move: left-click a target location (Esc to cancel)'}
            {mode === 'rally' && 'Set Rally Point: left-click on the map (Esc to cancel)'}
            {mode.startsWith('build:') &&
              `Place ${BUILDING_TYPES[mode.slice(6)].name}: left-click on valid ground (Esc to cancel)`}
          </div>
        )}
      </main>

      {/* ZONE 3: FIXED 188px BOTTOM COMMAND HUD (ZERO CLIPPING) */}
      {hud && !hud.matchOver && me && (
        <footer className="bottom-hud" aria-label="Field command deck">
          <section className="minimap-frame" aria-label="Territory map">
            <header className="hud-heading"><h2>Valley map</h2><span className="map-north" aria-hidden="true">N</span></header>
            <div className="minimap-well">
              <canvas
                ref={miniRef}
                width={MINI_W}
                height={MINI_H}
                className="minimap-canvas"
                aria-label="Territory map. Click or drag to move the camera. Right-click to issue an order."
                title="Left-click to look · Right-click to command"
                onMouseDown={moveCameraFromMini}
                onMouseMove={(e) => e.buttons & 1 && moveCameraFromMini(e)}
                onContextMenu={(e) => e.preventDefault()}
              />
            </div>
          </section>

          <section className="inspector" aria-label="Selection inspector">
            <header className={`hud-heading${inspectSpecies ? ' has-model' : ''}`}>
              <h2>Field notes</h2>
              {inspectSpecies
                ? <ModelSwitch species={inspectSpecies} looks={modelLooks} onChange={onModelLook} status={modelStatus[inspectSpecies]} />
                : <span>{selBuilding ? 'Structure' : selUnits.length ? 'Herd' : 'Great Nest'}</span>}
            </header>
            {selBuilding ? (
              <div className="insp-main">
                <div className="insp-portrait">
                  <DinoIcon type={selBuilding.type} color={me.color} size={54} />
                </div>
                <div className="insp-body">
                  <div className="insp-name">{BUILDING_TYPES[selBuilding.type].name}</div>
                  <div className="insp-hp">
                    <div style={{ width: `${(selBuilding.hp / selBuilding.maxHp) * 100}%` }} />
                  </div>
                  <div className="insp-stats">
                    {selBuilding.completed
                      ? `HP ${selBuilding.hp}/${selBuilding.maxHp} • ${BUILDING_TYPES[selBuilding.type].description}`
                      : `Under construction ${Math.round(selBuilding.progress * 100)}% — right-click with Foragers to help build`}
                  </div>
                </div>
              </div>
            ) : selUnits.length === 1 ? (
              <div className="insp-main">
                <div className="insp-portrait">
                  <DinoIcon type={selUnits[0].type} color={me.color} size={54} />
                </div>
                <div className="insp-body">
                  <div className="insp-name">
                    {UNIT_TYPES[selUnits[0].type].name}{' '}
                    <span className="role-pill">{UNIT_TYPES[selUnits[0].type].roleTag}</span>
                  </div>
                  <div className="insp-hp">
                    <div style={{ width: `${(selUnits[0].hp / selUnits[0].maxHp) * 100}%` }} />
                  </div>
                  <div className="insp-stats">
                    HP {Math.round(selUnits[0].hp)}/{selUnits[0].maxHp} • Attack {UNIT_TYPES[selUnits[0].type].damage} •
                    Armor {UNIT_TYPES[selUnits[0].type].armor}
                    {selUnits[0].type === 'forager' && selUnits[0].carryAmount > 0
                      ? ` • Carrying ${Math.round(selUnits[0].carryAmount)}/${UNIT_TYPES.forager.carryCapacity} ${selUnits[0].carryType}`
                      : ''}
                  </div>
                  <div className="insp-role">
                    {UNIT_TYPES[selUnits[0].type].role} — {UNIT_TYPES[selUnits[0].type].strengths}
                  </div>
                </div>
              </div>
            ) : selUnits.length > 1 ? (
              <div className="insp-main">
                <div className="insp-body">
                  <div className="insp-name">{selUnits.length} units selected</div>
                  <div className="insp-group">
                    {Object.entries(typeCounts).map(([t, n]) => (
                      <div key={t} className="group-chip" title={UNIT_TYPES[t].name}>
                        <DinoIcon type={t} color={me.color} size={30} />
                        <span>{n} × {UNIT_TYPES[t].shortName}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="insp-main">
                <div className="insp-portrait">
                  <DinoIcon type="nest" color={me.color} size={54} />
                </div>
                <div className="insp-body">
                  <div className="insp-name">{(selCamp || prodCamp)?.name || 'No Great Nest'}</div>
                  {(selCamp || prodCamp) && (
                    <>
                      <div className="insp-hp">
                        <div
                          style={{
                            width: `${((selCamp || prodCamp).hp / (selCamp || prodCamp).maxHp) * 100}%`,
                          }}
                        />
                      </div>
                      <div className="insp-stats">HP {Math.round((selCamp || prodCamp).hp)} / {(selCamp || prodCamp).maxHp}</div>
                      <div className="insp-role">Active hatchery. Select an owned nest to change it.</div>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="queue-strip">
              <span className="queue-label" title={prodCamp?.name}>Hatchery</span>
              {prodCamp?.queue.length ? (
                prodCamp.queue.map((q, i) => (
                  <button key={q.id} type="button" className="queue-icon"
                    title={`${UNIT_TYPES[q.type].name}: ${i ? 'Queued' : `${Math.ceil(q.remaining)}s remaining`} · Click to cancel and refund`}
                    aria-label={`Cancel ${UNIT_TYPES[q.type].name} and refund resources`}
                    onClick={() => dispatch({ k: 'cancel', f: localId, camp: prodCamp.id, egg: q.id })}>
                    <DinoIcon type={q.type} color={me.color} size={26} />
                    {i === 0 && (
                      <div className="queue-progress" style={{ width: `${(1 - q.remaining / q.total) * 100}%` }} />
                    )}
                  </button>
                ))
              ) : (
                <span className="queue-empty">No eggs queued</span>
              )}
              <span className="group-hint" title="Ctrl+1/2/3 assigns a group; 1/2/3 recalls it.">Groups · Ctrl + 1–3</span>
            </div>
          </section>

          <CommandPanel
            me={me}
            nest={prodCamp}
            hasForager={hasForager}
            mode={mode}
            allowedUnits={matchConfig.scenario?.allowedUnits || null}
            allowedBuildings={matchConfig.scenario?.allowedBuildings || null}
            onTrain={handleQueue}
            onBuild={startBuild}
            onMode={startMode}
            onStop={handleStop}
            onHold={handleHold}
            onArmy={handleSelectAllArmy}
          />
        </footer>
      )}

      {failure ? (
        <MatchDialog title="Match interrupted">
          <p role="alert">{failure}</p>
          <button type="button" className="primary-btn" onClick={leaveMatch}>Leave match</button>
        </MatchDialog>
      ) : menu && !hud?.matchOver ? (
        <MatchDialog title={menu === 'leave' ? 'Leave match?' : menu === 'restart' ? 'Restart match?' :
          menu === 'save' ? 'Save match?' : multiplayer ? 'Match menu' : 'Game paused'}
          onDismiss={() => openMenu(null)}>
          {menu === 'pause' ? (
            <>
              <p>{multiplayer ? 'The match is still running.' : 'The valley is paused.'} {formatTime(hud?.time || 0)}</p>
              <button type="button" className="primary-btn" onClick={() => openMenu(null)}>Resume</button>
              {!multiplayer && !guided && (
                <button type="button" className="secondary-btn" onClick={() => openMenu('save')}>Save game</button>
              )}
              {saveStatus && <p role="status">{saveStatus}</p>}
              {!multiplayer && (
                <button type="button" className="secondary-btn" onClick={() => openMenu('restart')}>
                  {isCampaign ? 'Restart mission' : guided ? 'Restart tutorial' : 'Restart match'}
                </button>
              )}
              <GraphicsSelect quality={quality} onChange={onQualityChange} />
              <button type="button" className="secondary-btn" onClick={handleToggleMute}>{muted ? 'Enable sound' : 'Mute sound'}</button>
              <button type="button" className="secondary-btn" onClick={() => openMenu('leave')}>Leave match</button>
            </>
          ) : (
            <>
              <p>{menu === 'save' ? 'This replaces the previous match saved on this device.' :
                multiplayer ? (isAuthority ? 'Leaving ends this match for all players.' : 'An AI clan will take your place.') :
                  'Unsaved progress in this match will be lost.'}</p>
              <div className="summary-actions">
                <button type="button" className="secondary-btn" onClick={() => openMenu(menu === 'leave' ? null : 'pause')}>Cancel</button>
                <button type="button" className="primary-btn" onClick={menu === 'save' ? () => { openMenu('pause'); handleSave() } :
                  menu === 'restart' ? onRestart : leaveMatch}>
                  {menu === 'save' ? 'Save now' : menu === 'restart' ? 'Restart' : 'Leave match'}
                </button>
              </div>
            </>
          )}
        </MatchDialog>
      ) : !netConnected && !hud?.matchOver && (
        <div className="network-wait" role="status">Waiting for the host and room connection…</div>
      )}

      {hud?.matchOver && winner && (
        <div className="summary-backdrop">
          <div className="summary-modal" style={{ borderColor: winner.color }}>
            <div className="summary-kicker">
              {isCampaign
                ? winner.id === localId
                  ? !getNextMission(matchConfig.scenario.id) ? 'CAMPAIGN COMPLETE' : `STAGE ${matchConfig.scenario.stage} CLEARED`
                  : `STAGE ${matchConfig.scenario.stage} FAILED`
                : winner.id === localId
                  ? 'APEX VICTORY'
                  : 'EXTINCTION — DEFEAT'}
            </div>
            <h2 style={{ color: winner.color }}>
              {isCampaign
                ? winner.id === localId
                  ? matchConfig.scenario.title
                  : `${winner.name} Prevailed`
                : winner.id === localId
                  ? 'You Dominated the Valley!'
                  : `${winner.name} Wins!`}
            </h2>
            <p className="summary-reason">
              Outcome: <strong>{hud.winReason}</strong> • Duration: <strong>{formatTime(hud.time)}</strong>
            </p>
            {isCampaign && winner.id === localId && campaignResult && (
              <div className="summary-stars">
                {!campaignResult.saved && <p role="alert">Progress could not be saved. Check browser storage.</p>}
                {!getNextMission(matchConfig.scenario.id) && (
                  <p>All six regions are yours. Valley medals: {Object.values(campaignResult.progress).reduce((n, record) => n + record.stars, 0)}/18</p>
                )}
                <div className="summary-star-icons" aria-label={`${campaignResult.stars} of 3 stars earned`}>
                  {[1, 2, 3].map((i) => (
                    <span key={i} className={i <= campaignResult.stars ? 'star on' : 'star'}>★</span>
                  ))}
                </div>
                <div className="summary-star-breakdown">
                  <span className="met">✓ Mission Cleared</span>
                  <span className={campaignResult.bonusMet ? 'met' : ''}>
                    {campaignResult.bonusMet ? '✓' : '○'} Bonus Objective
                  </span>
                  <span className={campaignResult.parMet ? 'met' : ''}>
                    {campaignResult.parMet ? '✓' : '○'} Par Time ({formatTime(matchConfig.scenario.parTime)})
                  </span>
                </div>
              </div>
            )}
            <div className="summary-scores">
            <table className="summary-table">
              <thead>
                <tr>
                  <th>Clan</th>
                  <th>Final Nests</th>
                  <th>Nests Captured</th>
                  <th>Dinos Spawned</th>
                  <th>Kills</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {[...hud.factions]
                  .sort((a, b) => b.score - a.score)
                  .map((f) => (
                    <tr key={f.id} className={f.id === localId ? 'highlight-row' : ''}>
                      <td>
                        <span className="pill-dot" style={{ backgroundColor: f.color }} />
                        {f.name}
                        {f.id === localId ? ' (You)' : ''}
                      </td>
                      <td>
                        {f.campsOwned}/{hud.totalCamps || 10} ({f.campPercent}%)
                      </td>
                      <td>{f.campsCaptured}</td>
                      <td>{f.dinosSpawned}</td>
                      <td>{f.kills}</td>
                      <td>{f.score}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            </div>
            <div className="summary-actions">
              {isCampaign && winner.id === localId && onNextMission && getNextMission(matchConfig.scenario.id) && (
                <button type="button" className="primary-btn" onClick={onNextMission}>
                  Next Mission →
                </button>
              )}
              {!multiplayer && (
                <button type="button" className={isCampaign && winner.id === localId ? 'secondary-btn' : 'primary-btn'} onClick={onPlayAgain}>
                  {isCampaign ? 'Replay Stage' : 'Play Again'}
                </button>
              )}
              <button type="button" className="secondary-btn" onClick={onExitToLobby}>
                {isCampaign ? 'Campaign Map' : multiplayer ? 'Return to room' : 'Back to Lobby'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
