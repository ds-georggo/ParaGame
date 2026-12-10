import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { soundEngine } from '../game/audio'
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
import { clampCamera, renderMinimap } from '../game/renderer'
import { Renderer3D } from '../game/renderer3d'
import { createTerrainCanvas } from '../game/terrain'
import { createRoomChannel, supabase } from '../lib/supabase'
import { DinoIcon } from './DinoIcons'

const MINI_W = 210
const MINI_H = 150

function applyCommand(engine, c) {
  switch (c.k) {
    case 'move':
      engine.commandMoveOrAttack(c.f, c.ids, c.x, c.y, c.tu ?? null, c.tc ?? null, c.ot ?? null)
      return true
    case 'queue':
      return engine.queueUnit(c.f, c.type, c.camp)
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

export function GameView({ matchConfig, clientId, onExitToLobby, onPlayAgain }) {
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

  const localId = matchConfig.localFactionId
  const isAuthority = matchConfig.mode === 'singleplayer' || matchConfig.hostClientId === clientId

  const [hud, setHud] = useState(null)
  const [mode, setMode] = useState(null)
  const [muted, setMuted] = useState(soundEngine.isMuted())
  const [netConnected, setNetConnected] = useState(matchConfig.mode === 'singleplayer')
  const [hoveredTip, setHoveredTip] = useState(null)
  const [, setSelVersion] = useState(0)

  const broadcastEvent = useCallback((event, payload) => {
    if (!channelRef.current) return
    channelRef.current.send({ type: 'broadcast', event, payload })
  }, [])

  const setModeBoth = useCallback((m) => {
    modeRef.current = m
    if (!m || !m.startsWith('build:')) ghostRef.current = null
    setMode(m)
  }, [])

  const dispatch = useCallback(
    (cmd) => {
      const engine = engineRef.current
      if (!engine || engine.matchOver) return false
      const ok = applyCommand(engine, cmd)
      if (ok && matchConfig.mode === 'multiplayer') broadcastEvent('cmd', cmd)
      return ok
    },
    [matchConfig.mode, broadcastEvent],
  )

  const refreshSel = useCallback(() => setSelVersion((v) => v + 1), [])

  const setSelection = useCallback(
    (ids, campId = null, buildingId = null) => {
      selectedIdsRef.current = new Set(ids)
      selectedCampRef.current = campId
      selectedBuildingRef.current = buildingId
      if (campId !== null) prodCampRef.current = campId
      refreshSel()
    },
    [refreshSel],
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

  useEffect(() => {
    const terrainCanvas = createTerrainCanvas(matchConfig.seed || 1337)
    const fog = new FogOfWar()
    fogRef.current = fog

    const engine = new GameEngine({
      factions: matchConfig.factions,
      localFactionId: localId,
      isAuthority,
      callbacks: {
        onSpawn: (unitType, factionId) => {
          if (factionId === localId || unitType === 'trex') soundEngine.playSpawn(unitType)
        },
        onAttack: (isApex) => soundEngine.playChomp(isApex),
        onCampCaptured: (campId, ownerId) => {
          soundEngine.playCampCaptured(ownerId === localId)
          if (isAuthority && matchConfig.mode === 'multiplayer') {
            broadcastEvent('camp_captured', { campId, ownerId })
          }
        },
        onDominationAlarm: (secondsLeft) => soundEngine.playDominationAlarm(secondsLeft),
        onMatchEnd: (winnerId, reason) => {
          soundEngine.playMatchEnd(winnerId === localId)
          if (isAuthority && matchConfig.mode === 'multiplayer') {
            broadcastEvent('match_over', { winnerId, reason, snapshot: engine.exportSnapshot() })
          }
        },
      },
    })
    engineRef.current = engine

    const startCamp = engine.getOwnedCamps(localId)[0]
    prodCampRef.current = startCamp ? startCamp.id : null
    selectedIdsRef.current = new Set()
    selectedCampRef.current = null
    selectedBuildingRef.current = null
    if (startCamp) {
      // Center 3D AoE4 camera directly on the player's starting Great Nest
      cameraRef.current = { x: startCamp.x, y: startCamp.y, zoom: 0.92 }
    }
    fog.update(engine, localId)
    setHud(engine.getHudState())

    // Mount true Three.js 3D WebGL renderer
    const r3d = canvasRef.current
      ? new Renderer3D(canvasRef.current, terrainCanvas, fog, engine)
      : null
    renderer3dRef.current = r3d

    let cancelled = false
    let channel = null
    if (matchConfig.mode === 'multiplayer') {
      channel = createRoomChannel(matchConfig.roomCode, clientId)
      if (channel) {
        channelRef.current = channel
        channel
          .on('broadcast', { event: 'cmd' }, ({ payload }) => {
            if (isAuthority && payload) {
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
          .on('broadcast', { event: 'state_sync' }, ({ payload }) => {
            if (!isAuthority && payload) engine.applySnapshot(payload)
          })
          .on('broadcast', { event: 'match_over' }, ({ payload }) => {
            if (!isAuthority && payload?.snapshot) engine.applySnapshot(payload.snapshot)
          })
          .subscribe((status) => {
            if (cancelled) return
            const ok = status === 'SUBSCRIBED'
            setNetConnected(ok)
            if (ok && !isAuthority) {
              channel.send({ type: 'broadcast', event: 'client_ready', payload: { clientId } }).catch(() => {})
            }
          })
      }
    }

    let rafId = 0
    let lastTs = performance.now()
    let hudAccum = 0
    let syncAccum = 0
    let frameCount = 0

    const frame = (ts) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000)
      lastTs = ts
      frameCount += 1

      engine.step(dt)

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
        clampCamera(cam, cssW, cssH)

        const fogUpdated = frameCount % 2 === 0
        if (fogUpdated) fog.update(engine, localId)

        r3d.syncAndRender({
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
          const mctx = mini.getContext('2d')
          const quad = r3d.getVisibleGroundQuad(cssW, cssH)
          renderMinimap({
            ctx: mctx,
            width: MINI_W,
            height: MINI_H,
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

      hudAccum += dt
      if (hudAccum >= 0.1 || engine.matchOver) {
        hudAccum = 0
        setHud(engine.getHudState())
      }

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
      cancelled = true
      cancelAnimationFrame(rafId)
      r3d?.dispose()
      if (renderer3dRef.current === r3d) renderer3dRef.current = null
      if (supabase && channel) supabase.removeChannel(channel)
      if (channelRef.current === channel) channelRef.current = null
    }
  }, [matchConfig, clientId, isAuthority, broadcastEvent, localId, refreshSel])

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
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      const key = e.key.toLowerCase()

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
      else if (key === 'escape') setModeBoth(null)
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
      const yH = u.type === 'pteranodon' ? 55 : 12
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
    if (!engine || engine.matchOver) return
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
        const yH = u.type === 'pteranodon' ? 55 : 12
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
    cameraRef.current.x = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH
    cameraRef.current.y = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT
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

  const faction = engine?.getFaction(localId)
  const prodCamp = getProdCamp()
  const selUnits = engine ? engine.units.filter((u) => selectedIdsRef.current.has(u.id)) : []
  const selBuilding = engine?.buildings.find((b) => b.id === selectedBuildingRef.current) || null
  const selCamp = engine?.camps.find((c) => c.id === selectedCampRef.current) || null
  const hasForager = engine ? engine.units.some((u) => u.factionId === localId && u.type === 'forager') : false

  const typeCounts = {}
  for (const u of selUnits) typeCounts[u.type] = (typeCounts[u.type] || 0) + 1

  const costText = (s) =>
    [
      s.foodCost ? `${s.foodCost} Food` : null,
      s.woodCost ? `${s.woodCost} Wood` : null,
      s.stoneCost ? `${s.stoneCost} Stone` : null,
      s.amberCost ? `${s.amberCost} Amber` : null,
    ]
      .filter(Boolean)
      .join(', ')

  const requiredCamps = Math.ceil(10 * DOMINATION_THRESHOLD)

  return (
    <div className={`game-viewport ${mode ? 'mode-active' : ''}`}>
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
            <div className="res-chip" title="Amber (passive income from captured camps)">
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
                title="Click or press [.] to select & center on an idle Forager"
              >
                Idle Forager: {me.idleForagers} [.]
              </button>
            )}
          </div>

          <div className="top-right-info">
            <span className="epoch-name">{me.epoch}</span>
            <span className="match-timer">{formatTime(hud.time)}</span>
            <span className="dom-chip">Territory {me.campPercent}%</span>
            <span className="room-chip">
              {matchConfig.mode === 'multiplayer' ? (
                <>
                  <span className={`status-dot ${netConnected ? 'online' : 'offline'}`} />
                  Room {matchConfig.roomCode}
                </>
              ) : (
                'Solo vs 3 AI'
              )}
            </span>
            <button type="button" className="wood-btn" onClick={handleCenterOnNest} title="Center on Great Nest [H]">
              Nest [H]
            </button>
            <button type="button" className="wood-btn" onClick={handleToggleMute} title="Toggle sound (M)">
              {muted ? 'Sound: Off' : 'Sound: On'}
            </button>
            <button type="button" className="wood-btn danger" onClick={onExitToLobby}>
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

        {hud && (
          <aside className="victory-panel">
            <div className="vp-title">PATHS TO VICTORY &amp; SCORE</div>
            <div className="vp-sub">
              Domination: hold {requiredCamps}/10 camps (80%) for 15s
              {me ? ` — you: ${me.campsOwned}/10` : ''}
            </div>
            <div className="vp-bar">
              {hud.factions.map((f) => (
                <div
                  key={f.id}
                  className="vp-seg"
                  style={{ width: `${f.campPercent}%`, backgroundColor: f.color }}
                  title={`${f.name}: ${f.campsOwned}/10 camps`}
                />
              ))}
              <div className="vp-marker" style={{ left: `${DOMINATION_THRESHOLD * 100}%` }} />
            </div>
            {hud.factions.map((f) => (
              <div key={f.id} className={`vp-row ${f.id === localId ? 'is-me' : ''}`}>
                <span className="vp-dot" style={{ backgroundColor: f.color }} />
                <span className="vp-name">{f.name}</span>
                <span className="vp-camps">{f.campsOwned} camps</span>
                <strong>{f.score}</strong>
              </div>
            ))}
          </aside>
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
                ? 'Hold 80% of all camps until the timer ends!'
                : 'Capture their camps now to break the domination!'}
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
        <footer className="bottom-hud">
          <div className="minimap-frame">
            <canvas
              ref={miniRef}
              width={MINI_W}
              height={MINI_H}
              className="minimap-canvas"
              onMouseDown={moveCameraFromMini}
              onMouseMove={(e) => e.buttons & 1 && moveCameraFromMini(e)}
              onContextMenu={(e) => e.preventDefault()}
            />
          </div>

          <div className="inspector">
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
                        <span>{n}</span>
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
                      <div className="insp-stats">
                        Production camp • HP {Math.round((selCamp || prodCamp).hp)}/{(selCamp || prodCamp).maxHp} •
                        Click a Nest to switch
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="queue-strip">
              <span className="queue-label">Hatchery</span>
              {prodCamp?.queue.length ? (
                prodCamp.queue.map((q, i) => (
                  <div key={`${q.type}-${i}`} className="queue-icon" title={UNIT_TYPES[q.type].name}>
                    <DinoIcon type={q.type} color={me.color} size={26} />
                    {i === 0 && (
                      <div className="queue-progress" style={{ width: `${(1 - q.remaining / q.total) * 100}%` }} />
                    )}
                  </div>
                ))
              ) : (
                <span className="queue-empty">idle</span>
              )}
              <span className="group-hint">Ctrl+1/2/3 assign group • 1/2/3 select</span>
            </div>
          </div>

          <div className="cmd-panel" onMouseLeave={() => setHoveredTip(null)}>
            {hoveredTip && (
              <div className="cmd-tooltip" role="tooltip">
                <div className="tip-head">
                  <strong>
                    {hoveredTip.title}
                    {hoveredTip.roleTag && <span className="role-pill">{hoveredTip.roleTag}</span>}
                  </strong>
                  <span className="tip-key">[{hoveredTip.hotkey}]</span>
                </div>
                {hoveredTip.costs && hoveredTip.costs.length > 0 && (
                  <div className="tip-costs">
                    {hoveredTip.costs.map((c) => (
                      <span key={c.label} className={`tip-cost ${c.kind}`}>
                        {c.value} {c.label}
                      </span>
                    ))}
                  </div>
                )}
                {hoveredTip.req && (
                  <div className={`tip-req ${hoveredTip.reqMet ? 'met' : 'missing'}`}>
                    {hoveredTip.reqMet ? '✓ ' : '✗ '}Requires: {hoveredTip.req}
                  </div>
                )}
                <div className="tip-desc">{hoveredTip.desc}</div>
              </div>
            )}
            <div className="cmd-grid">
              {UNIT_LIST.map((u) => {
                const missing = u.requiresBuilding && !engine.hasCompletedBuilding(localId, u.requiresBuilding)
                const ok =
                  !missing &&
                  prodCamp &&
                  engine.canAffordUnit(faction, u.id) &&
                  engine.getFactionSupplyUsed(localId) < engine.getFactionSupplyCap(localId)
                const costs = [
                  u.foodCost ? { kind: 'food', label: 'Food', value: u.foodCost } : null,
                  u.woodCost ? { kind: 'wood', label: 'Wood', value: u.woodCost } : null,
                  u.stoneCost ? { kind: 'stone', label: 'Stone', value: u.stoneCost } : null,
                  u.amberCost ? { kind: 'amber', label: 'Amber', value: u.amberCost } : null,
                ].filter(Boolean)
                const tip = {
                  title: `Train ${u.name}`,
                  roleTag: u.roleTag,
                  hotkey: u.hotkey,
                  costs,
                  req: u.requiresBuilding ? BUILDING_TYPES[u.requiresBuilding].name : null,
                  reqMet: !missing,
                  desc: `${u.role} • ${u.strengths} (${u.maxHp} HP, ${u.damage} Atk, ${u.armor} Armor)`,
                }
                return (
                  <button
                    key={u.id}
                    type="button"
                    className={`cmd-btn ${ok ? '' : 'locked'}`}
                    aria-disabled={!ok}
                    onClick={() => ok && handleQueue(u.id)}
                    onMouseEnter={() => setHoveredTip(tip)}
                  >
                    <span className="hotkey-badge">{u.hotkey}</span>
                    <DinoIcon type={u.id} color={me.color} size={24} />
                    <span className="cmd-label">{u.shortName}</span>
                  </button>
                )
              })}
              {BUILDING_LIST.map((b) => {
                const ok = hasForager && faction && engine.canAffordBuilding(faction, b.id)
                const costs = [
                  b.woodCost ? { kind: 'wood', label: 'Wood', value: b.woodCost } : null,
                  b.stoneCost ? { kind: 'stone', label: 'Stone', value: b.stoneCost } : null,
                  b.amberCost ? { kind: 'amber', label: 'Amber', value: b.amberCost } : null,
                ].filter(Boolean)
                const tip = {
                  title: `Build ${b.name}`,
                  hotkey: b.hotkey,
                  costs,
                  req: 'Forager worker',
                  reqMet: hasForager,
                  desc: b.description,
                }
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={`cmd-btn build ${ok ? '' : 'locked'} ${mode === `build:${b.id}` ? 'active' : ''}`}
                    aria-disabled={!ok}
                    onClick={() => ok && startBuild(b.id)}
                    onMouseEnter={() => setHoveredTip(tip)}
                  >
                    <span className="hotkey-badge">{b.hotkey}</span>
                    <DinoIcon type={b.id} color={me.color} size={24} />
                    <span className="cmd-label">{b.shortName}</span>
                  </button>
                )
              })}
              <button
                type="button"
                className={`cmd-btn ${mode === 'attack_move' ? 'active' : ''}`}
                onClick={() => startMode('attack_move')}
                onMouseEnter={() =>
                  setHoveredTip({
                    title: 'Attack-Move',
                    hotkey: 'V',
                    desc: 'Selected army advances and engages any hostile dinosaurs along the way.',
                  })
                }
              >
                <span className="hotkey-badge">V</span>
                <span className="cmd-glyph">⚔</span>
                <span className="cmd-label">Attack-Move</span>
              </button>
              <button
                type="button"
                className="cmd-btn"
                onClick={handleStop}
                onMouseEnter={() =>
                  setHoveredTip({
                    title: 'Stop',
                    hotkey: 'B',
                    desc: 'Halts all current movement, gathering, or attack orders.',
                  })
                }
              >
                <span className="hotkey-badge">B</span>
                <span className="cmd-glyph">■</span>
                <span className="cmd-label">Stop</span>
              </button>
              <button
                type="button"
                className="cmd-btn"
                onClick={handleHold}
                onMouseEnter={() =>
                  setHoveredTip({
                    title: 'Hold Position',
                    hotkey: 'N',
                    desc: 'Selected dinosaurs stand their ground and only attack enemies within reach.',
                  })
                }
              >
                <span className="hotkey-badge">N</span>
                <span className="cmd-glyph">⛨</span>
                <span className="cmd-label">Hold</span>
              </button>
              <button
                type="button"
                className={`cmd-btn ${mode === 'rally' ? 'active' : ''}`}
                onClick={() => startMode('rally')}
                onMouseEnter={() =>
                  setHoveredTip({
                    title: 'Set Rally Point',
                    hotkey: 'G',
                    desc: 'Plants a faction rally flag so newly hatched combat dinos march there automatically.',
                  })
                }
              >
                <span className="hotkey-badge">G</span>
                <span className="cmd-glyph">⚑</span>
                <span className="cmd-label">Rally Point</span>
              </button>
            </div>
            <button type="button" className="select-all-btn" onClick={handleSelectAllArmy}>
              Select All Army <span>[Space]</span>
            </button>
          </div>
        </footer>
      )}

      {hud?.matchOver && winner && (
        <div className="summary-backdrop">
          <div className="summary-modal" style={{ borderColor: winner.color }}>
            <div className="summary-kicker">
              {winner.id === localId ? 'APEX VICTORY' : 'EXTINCTION — DEFEAT'}
            </div>
            <h2 style={{ color: winner.color }}>
              {winner.id === localId ? 'You Dominated the Island!' : `${winner.name} Wins!`}
            </h2>
            <p className="summary-reason">
              Win Condition: <strong>{hud.winReason}</strong> • Match Duration: <strong>{formatTime(hud.time)}</strong>
            </p>
            <table className="summary-table">
              <thead>
                <tr>
                  <th>Faction</th>
                  <th>Final Camps</th>
                  <th>Camps Captured</th>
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
                        {f.campsOwned}/10 ({f.campPercent}%)
                      </td>
                      <td>{f.campsCaptured}</td>
                      <td>{f.dinosSpawned}</td>
                      <td>{f.kills}</td>
                      <td>{f.score}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <div className="summary-actions">
              <button type="button" className="primary-btn" onClick={onPlayAgain}>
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
