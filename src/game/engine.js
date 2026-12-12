import {
  AMBER_PER_CAMP_PER_SEC,
  BASE_AMBER_TRICKLE,
  BASE_SUPPLY_CAP,
  BUILDING_TYPES,
  CAMP_BASE_RADIUS,
  CAMP_CAPTURE_RADIUS,
  CAMP_CAPTURE_TIME,
  CAMP_LAYOUT,
  CAMP_MAX_HP,
  DOMINATION_COUNTDOWN_SECONDS,
  DOMINATION_THRESHOLD,
  MAX_QUEUE_LENGTH,
  MAX_UNITS_PER_FACTION,
  STARTING_AMBER,
  STARTING_FOOD,
  STARTING_STONE,
  STARTING_WOOD,
  SUPPLY_PER_BUILDING,
  SUPPLY_PER_CAMP,
  UNIT_TYPES,
  WATER_PONDS,
  WILD_COLOR,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  generateResourceNodes,
  getEpochForCamps,
} from './constants.js'
import { BotController } from './ai.js'
import { buildMissionResources } from './campaign.js'

const TICKS_PER_SECOND = 30

export class GameEngine {
  constructor({ factions, localFactionId, isAuthority = true, callbacks = {}, scenario = null, difficulty = 'standard' }) {
    this.localFactionId = localFactionId
    this.isAuthority = isAuthority
    this.callbacks = callbacks
    this.scenario = scenario
    this.difficulty = difficulty
    this.waterPonds = scenario?.waterPonds || WATER_PONDS
    this.allowedUnits = scenario?.allowedUnits ? new Set(scenario.allowedUnits) : null
    this.allowedBuildings = scenario?.allowedBuildings ? new Set(scenario.allowedBuildings) : null
    this.minimapPings = []
    this.scenarioState = {
      unitsTrained: {},
      unitsLost: {},
      structuresBuilt: {},
      firedEvents: new Set(),
      launchedWaves: new Set(),
      announcedWaves: new Set(),
      firstContact: false,
      minHomeHpRatio: 1,
      earlyCaptures: 0,
      canClaimVictory: false,
      nextWave: null,
      objectives: [],
      bonusObjective: null,
    }
    this.botController = new BotController()

    this.time = 0
    this.pendingTicks = 0
    this.nextUnitId = 1
    this.nextBuildingId = 1
    this.nextEggId = 1
    this.matchOver = false
    this.winnerFactionId = null
    this.winReason = null

    this.dominationFactionId = null
    this.dominationTimer = DOMINATION_COUNTDOWN_SECONDS
    this.lastAlarmWholeSecond = null

    const startRes = scenario?.startingResources || {
      food: STARTING_FOOD,
      wood: STARTING_WOOD,
      stone: STARTING_STONE,
      amber: STARTING_AMBER,
    }
    const botResources = this.difficulty === 'hard' ? 1.3 : this.difficulty === 'easy' ? 0.8 : 1

    this.factions = factions.map((f, index) => {
      const m = f.isBot ? botResources : 1
      return {
        id: f.id,
        slot: index,
        name: f.name,
        color: f.color,
        isBot: Boolean(f.isBot),
        clientId: f.clientId || null,
        food: Math.round(startRes.food * m),
        wood: Math.round(startRes.wood * m),
        stone: Math.round(startRes.stone * m),
        amber: Math.round(startRes.amber * m),
        campsCaptured: 0,
        dinosSpawned: 0,
        kills: 0,
      }
    })

    const layoutSource = scenario?.camps || CAMP_LAYOUT
    this.camps = layoutSource.map((c) => {
      const slot = scenario ? c.ownerSlot : c.cornerSlot
      const ownerFaction = slot !== null && slot !== undefined ? this.factions[slot] : null
      return {
        id: c.id,
        name: c.name,
        x: c.x,
        y: c.y,
        hp: CAMP_MAX_HP,
        maxHp: CAMP_MAX_HP,
        ownerId: ownerFaction ? ownerFaction.id : null,
        capturingFactionId: null,
        captureProgress: 0,
        contested: false,
        pulse: 0,
        queue: [],
        rallyX: null,
        rallyY: null,
      }
    })

    this.resources = scenario
      ? buildMissionResources(scenario.camps, this.waterPonds, scenario.extraResources || [])
      : generateResourceNodes()
    this.buildings = [] // { id, factionId, type, x, y, hp, maxHp, progress (0..1), completed }
    this.units = []
    this.effects = []

    // Spawn starting units per faction
    for (const faction of this.factions) {
      const startCamp = this.camps.find((c) => c.ownerId === faction.id)
      if (!startCamp) continue
      const dirX = startCamp.x < WORLD_WIDTH / 2 ? 1 : -1
      const dirY = startCamp.y < WORLD_HEIGHT / 2 ? 1 : -1
      const unitList = scenario?.startingUnits?.[faction.id] || ['forager', 'forager', 'raptor']
      let firstForager = null
      unitList.forEach((uType, idx) => {
        const ang = (idx / Math.max(1, unitList.length)) * Math.PI * 1.4 - 0.5
        const r = 64 + (idx % 2) * 18
        const ux = Math.max(40, Math.min(WORLD_WIDTH - 40, startCamp.x + Math.cos(ang) * r * dirX))
        const uy = Math.max(40, Math.min(WORLD_HEIGHT - 40, startCamp.y + Math.sin(ang) * r * dirY))
        const u = this._createUnit(faction.id, uType, ux, uy, false)
        if (u && uType === 'forager' && !firstForager) firstForager = u
      })
      if (firstForager) {
        const nearestFood = this.resources
          .filter((r) => r.type === 'food' && r.amount > 0)
          .sort((a, b) => Math.hypot(a.x - startCamp.x, a.y - startCamp.y) - Math.hypot(b.x - startCamp.x, b.y - startCamp.y))[0]
        if (nearestFood) this.commandGather(faction.id, [firstForager.id], nearestFood.id)
      }
    }

    // Optional pre-built starting buildings for campaign scenarios (e.g. Stage 4 & 5)
    if (scenario?.startingBuildings?.length) {
      for (const sb of scenario.startingBuildings) {
        const home = this.camps.find((c) => c.ownerId === sb.factionId)
        const spec = BUILDING_TYPES[sb.type]
        if (!home || !spec) continue
        this.buildings.push({
          id: `b_${this.nextBuildingId++}`,
          factionId: sb.factionId,
          type: sb.type,
          x: Math.round(home.x + (sb.dx || 120)),
          y: Math.round(home.y + (sb.dy || -100)),
          hp: spec.maxHp,
          maxHp: spec.maxHp,
          progress: 1,
          completed: true,
        })
      }
    }

    // Spawn roaming feral dinosaur guards at neutral camps
    for (const layout of layoutSource) {
      const slot = scenario ? layout.ownerSlot : layout.cornerSlot
      if (slot !== null && slot !== undefined) continue
      if (!layout.feralGuards?.length) continue
      layout.feralGuards.forEach((type, idx) => {
        const ang = (idx / layout.feralGuards.length) * Math.PI * 2 + 0.6
        const gx = layout.x + Math.cos(ang) * 74
        const gy = layout.y + Math.sin(ang) * 74
        const guard = this._createUnit(WILD_FACTION_ID, type, gx, gy, false)
        if (guard) {
          guard.homeCampId = layout.id
          guard.homeX = layout.x
          guard.homeY = layout.y
          guard.patrolTimer = 1 + idx * 1.4
        }
      })
    }

    if (this.scenario) {
      this._evaluateScenarioObjectives()
    }
  }

  getFaction(factionId) {
    if (factionId === WILD_FACTION_ID) {
      return { id: WILD_FACTION_ID, name: 'Feral Wildlife', color: WILD_COLOR, isBot: true }
    }
    return this.factions.find((f) => f.id === factionId) || null
  }

  getOwnedCamps(factionId) {
    return this.camps.filter((c) => c.ownerId === factionId)
  }

  getFactionAmberIncome(factionId) {
    const campCount = this.getOwnedCamps(factionId).length
    return campCount > 0 ? campCount * AMBER_PER_CAMP_PER_SEC : BASE_AMBER_TRICKLE
  }

  getFactionSupplyCap(factionId) {
    const campCount = this.getOwnedCamps(factionId).length
    const buildingCount = this.buildings.filter((b) => b.factionId === factionId && b.completed).length
    return Math.min(
      MAX_UNITS_PER_FACTION,
      BASE_SUPPLY_CAP + campCount * SUPPLY_PER_CAMP + buildingCount * SUPPLY_PER_BUILDING,
    )
  }

  getFactionSupplyUsed(factionId) {
    const alive = this.units.filter((u) => u.factionId === factionId).length
    const queued = this.camps
      .filter((c) => c.ownerId === factionId)
      .reduce((sum, c) => sum + c.queue.length, 0)
    return alive + queued
  }

  hasCompletedBuilding(factionId, buildingType) {
    return this.buildings.some(
      (b) => b.factionId === factionId && b.type === buildingType && b.completed,
    )
  }

  canAffordUnit(faction, unitType) {
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec) return false
    if (spec.requiresBuilding && !this.hasCompletedBuilding(faction.id, spec.requiresBuilding)) {
      return false
    }
    return (
      faction.food >= spec.foodCost &&
      faction.wood >= spec.woodCost &&
      faction.stone >= spec.stoneCost &&
      faction.amber >= spec.amberCost
    )
  }

  canAffordBuilding(faction, buildingType) {
    const spec = BUILDING_TYPES[buildingType]
    if (!faction || !spec) return false
    return (
      faction.wood >= spec.woodCost &&
      faction.stone >= spec.stoneCost &&
      faction.amber >= spec.amberCost
    )
  }

  isUnitAllowed(unitType) {
    return !this.allowedUnits || this.allowedUnits.has(unitType)
  }

  isBuildingAllowed(buildingType) {
    return !this.allowedBuildings || this.allowedBuildings.has(buildingType)
  }

  isInsideWater(x, y, margin = 8) {
    for (const p of this.waterPonds) {
      const nx = (x - p.x) / (p.rx + margin)
      const ny = (y - p.y) / (p.ry + margin)
      if (nx * nx + ny * ny <= 1) return true
    }
    return false
  }

  canPlaceBuilding(factionId, buildingType, x, y) {
    const spec = BUILDING_TYPES[buildingType]
    const faction = this.getFaction(factionId)
    if (!spec || !faction) return false
    if (x < 65 || x > WORLD_WIDTH - 65 || y < 65 || y > WORLD_HEIGHT - 65) return false
    if (this.isInsideWater(x, y, spec.radius)) return false

    // Cannot overlap camps, buildings, or resource nodes
    for (const c of this.camps) {
      if (Math.hypot(c.x - x, c.y - y) < CAMP_BASE_RADIUS + spec.radius + 18) return false
    }
    for (const b of this.buildings) {
      const bSpec = BUILDING_TYPES[b.type]
      if (Math.hypot(b.x - x, b.y - y) < (bSpec?.radius || 40) + spec.radius + 14) return false
    }
    for (const r of this.resources) {
      if (r.amount > 0 && Math.hypot(r.x - x, r.y - y) < r.radius + spec.radius + 10) return false
    }
    return true
  }

  placeBuilding(factionId, buildingType, x, y, builderUnitId = null) {
    if (this.matchOver) return null
    if (factionId === this.localFactionId && !this.isBuildingAllowed(buildingType)) return null
    const faction = this.getFaction(factionId)
    const spec = BUILDING_TYPES[buildingType]
    if (!faction || !spec) return null
    if (!this.canAffordBuilding(faction, buildingType)) return null
    if (!this.canPlaceBuilding(factionId, buildingType, x, y)) return null

    faction.wood -= spec.woodCost
    faction.stone -= spec.stoneCost
    faction.amber -= spec.amberCost

    const building = {
      id: `b_${this.nextBuildingId++}`,
      factionId,
      type: buildingType,
      x: Math.round(x),
      y: Math.round(y),
      hp: Math.round(spec.maxHp * 0.25),
      maxHp: spec.maxHp,
      progress: 0.05,
      completed: false,
    }
    this.buildings.push(building)

    // Assign specified or nearest Forager worker to construct the building
    let worker = builderUnitId
      ? this.units.find((u) => u.id === builderUnitId && u.factionId === factionId && u.type === 'forager')
      : null
    if (!worker) {
      const workers = this.units
        .filter((u) => u.factionId === factionId && u.type === 'forager')
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
      worker = workers[0] || null
    }
    if (worker) {
      worker.hasOrder = true
      worker.orderType = 'build'
      worker.holdPosition = false
      worker.buildTargetId = building.id
      worker.gatherNodeId = null
      worker.targetX = building.x
      worker.targetY = building.y
      worker.targetUnitId = null
      worker.targetCampId = null
    }

    return building
  }

  _createUnit(factionId, unitType, x, y, countAsSpawned = true) {
    const spec = UNIT_TYPES[unitType]
    if (!spec) return null
    const id = `u_${this.nextUnitId++}`
    const angle = Math.atan2(WORLD_HEIGHT / 2 - y, WORLD_WIDTH / 2 - x)
    const unit = {
      id,
      factionId,
      type: unitType,
      x: Math.max(30, Math.min(WORLD_WIDTH - 30, x)),
      y: Math.max(30, Math.min(WORLD_HEIGHT - 30, y)),
      vx: 0,
      vy: 0,
      angle,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      cooldown: 0,
      hasOrder: false,
      orderType: null, // 'move' | 'attack' | 'attack_move' | 'camp' | 'hold' | 'gather' | 'return' | 'build'
      holdPosition: false,
      targetX: x,
      targetY: y,
      targetUnitId: null,
      targetCampId: null,
      gatherNodeId: null,
      lastGatherType: null,
      buildTargetId: null,
      carryType: null,
      carryAmount: 0,
      attackAnim: 0,
      hitFlash: 0,
      shielded: false,
      animPhase: Math.random() * Math.PI * 2,
      homeCampId: null,
      homeX: x,
      homeY: y,
      patrolTimer: 0,
    }
    this.units.push(unit)
    if (countAsSpawned) {
      const faction = this.getFaction(factionId)
      if (faction && factionId !== WILD_FACTION_ID) faction.dinosSpawned += 1
      if (factionId === this.localFactionId) {
        this.scenarioState.unitsTrained[unitType] = (this.scenarioState.unitsTrained[unitType] || 0) + 1
      }
    }
    return unit
  }

  queueUnit(factionId, unitType, campId) {
    if (this.matchOver) return false
    if (factionId === this.localFactionId && !this.isUnitAllowed(unitType)) return false
    const faction = this.getFaction(factionId)
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec || factionId === WILD_FACTION_ID) return false

    if (this.getFactionSupplyUsed(factionId) >= this.getFactionSupplyCap(factionId)) return false
    if (!this.canAffordUnit(faction, unitType)) return false

    let camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!camp) camp = this.camps.find((c) => c.ownerId === factionId && c.queue.length < MAX_QUEUE_LENGTH)
    if (!camp || camp.queue.length >= MAX_QUEUE_LENGTH) return false

    faction.food -= spec.foodCost
    faction.wood -= spec.woodCost
    faction.stone -= spec.stoneCost
    faction.amber -= spec.amberCost
    camp.queue.push({
      id: this.nextEggId++,
      type: unitType,
      remaining: spec.hatchTime,
      total: spec.hatchTime,
    })
    return true
  }

  cancelEgg(factionId, campId, eggId) {
    if (this.matchOver || !Number.isInteger(eggId)) return false
    const camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    const index = camp?.queue.findIndex((egg) => egg.id === eggId) ?? -1
    if (index < 0) return false
    const [egg] = camp.queue.splice(index, 1)
    const spec = UNIT_TYPES[egg.type]
    const faction = this.getFaction(factionId)
    faction.food += spec.foodCost
    faction.wood += spec.woodCost
    faction.stone += spec.stoneCost
    faction.amber += spec.amberCost
    return true
  }

  spawnUnit(factionId, unitType, campId, free = false) {
    if (this.matchOver) return null
    const faction = this.getFaction(factionId)
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec) return null

    // If unlocked by a completed tech building, prefer spawning near that building or the owned camp
    let origin = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!origin) origin = this.camps.find((c) => c.ownerId === factionId)
    if (!origin) return null

    const techBuilding = spec.requiresBuilding
      ? this.buildings.find(
          (b) => b.factionId === factionId && b.type === spec.requiresBuilding && b.completed,
        )
      : null
    const spawnAnchor = techBuilding || origin

    if (!free) {
      if (this.units.filter((u) => u.factionId === factionId).length >= this.getFactionSupplyCap(factionId)) {
        return null
      }
      if (!this.canAffordUnit(faction, unitType)) return null
      faction.food -= spec.foodCost
      faction.wood -= spec.woodCost
      faction.stone -= spec.stoneCost
      faction.amber -= spec.amberCost
    }

    const baseAngle =
      origin.rallyX !== null && origin.rallyY !== null
        ? Math.atan2(origin.rallyY - spawnAnchor.y, origin.rallyX - spawnAnchor.x)
        : Math.atan2(WORLD_HEIGHT / 2 - spawnAnchor.y, WORLD_WIDTH / 2 - spawnAnchor.x)
    const spread = (Math.random() - 0.5) * 1.1
    const dist = 56 + Math.random() * 14
    const sx = spawnAnchor.x + Math.cos(baseAngle + spread) * dist
    const sy = spawnAnchor.y + Math.sin(baseAngle + spread) * dist

    const unit = this._createUnit(factionId, unitType, sx, sy, true)
    if (unit) {
      this.effects.push({
        type: 'spawn',
        x: sx,
        y: sy,
        color: faction.color,
        radius: spec.radius * 2.1,
        age: 0,
        duration: 0.45,
      })
      if (origin.rallyX !== null && origin.rallyY !== null && unitType !== 'forager') {
        this.commandMoveOrAttack(factionId, [unit.id], origin.rallyX, origin.rallyY, null, null, 'attack_move')
      }
      if (factionId === this.localFactionId || unitType === 'trex') {
        this.callbacks.onSpawn?.(unitType, factionId)
      }
    }
    return unit
  }

  commandGather(factionId, unitIds, nodeId) {
    if (!unitIds?.length) return
    const node = this.resources.find((r) => r.id === nodeId && r.amount > 0)
    if (!node) return
    const idSet = new Set(unitIds)
    for (const u of this.units) {
      if (u.factionId === factionId && idSet.has(u.id) && u.type === 'forager') {
        u.hasOrder = true
        u.orderType = 'gather'
        u.holdPosition = false
        u.gatherNodeId = node.id
        u.lastGatherType = node.type
        u.buildTargetId = null
        u.targetUnitId = null
        u.targetCampId = null
        u.targetX = node.x
        u.targetY = node.y
      }
    }
    if (factionId === this.localFactionId) {
      this.effects.push({
        type: 'move_marker',
        x: node.x,
        y: node.y,
        color: '#22c55e',
        age: 0,
        duration: 0.5,
      })
    }
  }

  commandBuild(factionId, unitIds, buildingId) {
    if (!unitIds?.length) return
    const b = this.buildings.find((x) => x.id === buildingId && x.factionId === factionId && !x.completed)
    if (!b) return
    const idSet = new Set(unitIds)
    for (const u of this.units) {
      if (u.factionId === factionId && idSet.has(u.id) && u.type === 'forager') {
        u.hasOrder = true
        u.orderType = 'build'
        u.holdPosition = false
        u.buildTargetId = b.id
        u.gatherNodeId = null
        u.targetUnitId = null
        u.targetCampId = null
        u.targetX = b.x
        u.targetY = b.y
      }
    }
  }

  setRallyPoint(factionId, campId, x, y) {
    const camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!camp) return false
    camp.rallyX = Math.max(40, Math.min(WORLD_WIDTH - 40, x))
    camp.rallyY = Math.max(40, Math.min(WORLD_HEIGHT - 40, y))
    if (factionId === this.localFactionId) {
      const faction = this.getFaction(factionId)
      this.effects.push({
        type: 'move_marker',
        x: camp.rallyX,
        y: camp.rallyY,
        color: faction?.color || '#d97706',
        age: 0,
        duration: 0.55,
      })
    }
    return true
  }

  commandStop(factionId, unitIds) {
    if (!unitIds?.length) return
    const idSet = new Set(unitIds)
    for (const u of this.units) {
      if (u.factionId === factionId && idSet.has(u.id)) {
        u.hasOrder = false
        u.orderType = null
        u.holdPosition = false
        u.targetUnitId = null
        u.targetCampId = null
        u.gatherNodeId = null
        u.buildTargetId = null
      }
    }
  }

  commandHoldPosition(factionId, unitIds) {
    if (!unitIds?.length) return
    const idSet = new Set(unitIds)
    for (const u of this.units) {
      if (u.factionId === factionId && idSet.has(u.id)) {
        u.hasOrder = false
        u.orderType = 'hold'
        u.holdPosition = true
        u.targetUnitId = null
        u.targetCampId = null
        u.gatherNodeId = null
        u.buildTargetId = null
      }
    }
  }

  commandMoveOrAttack(
    factionId,
    unitIds,
    targetX,
    targetY,
    targetUnitId = null,
    targetCampId = null,
    explicitOrderType = null,
  ) {
    if (this.matchOver || !unitIds || unitIds.length === 0) return
    const idSet = new Set(unitIds)
    const selected = this.units.filter((u) => u.factionId === factionId && idSet.has(u.id))
    if (selected.length === 0) return

    const clampX = Math.max(30, Math.min(WORLD_WIDTH - 30, targetX))
    const clampY = Math.max(30, Math.min(WORLD_HEIGHT - 30, targetY))

    const count = selected.length
    selected.forEach((unit, idx) => {
      let ox = 0
      let oy = 0
      if (count > 1) {
        const ring = idx === 0 ? 0 : Math.floor((idx - 1) / 6) + 1
        const ringCount = ring === 0 ? 1 : 6 * ring
        const angle = ((idx - 1) / ringCount) * Math.PI * 2 + ring * 0.45
        const spacing = targetCampId !== null ? 28 : 34
        ox = ring === 0 ? 0 : Math.cos(angle) * ring * spacing
        oy = ring === 0 ? 0 : Math.sin(angle) * ring * spacing
      }

      unit.hasOrder = true
      unit.holdPosition = false
      unit.gatherNodeId = null
      unit.buildTargetId = null
      unit.targetX = Math.max(30, Math.min(WORLD_WIDTH - 30, clampX + ox))
      unit.targetY = Math.max(30, Math.min(WORLD_HEIGHT - 30, clampY + oy))
      unit.targetUnitId = targetUnitId
      unit.targetCampId = targetCampId
      unit.orderType =
        explicitOrderType || (targetUnitId ? 'attack' : targetCampId !== null ? 'camp' : 'move')
    })

    if (factionId === this.localFactionId) {
      const faction = this.getFaction(factionId)
      const isAggressive = Boolean(targetUnitId || explicitOrderType === 'attack_move')
      this.effects.push({
        type: isAggressive ? 'attack_marker' : 'move_marker',
        x: clampX,
        y: clampY,
        color: isAggressive ? '#dc2626' : faction?.color || '#2563eb',
        age: 0,
        duration: 0.55,
      })
    }
  }

  _findNearestDropoff(factionId, x, y) {
    let best = null
    let bestDist = Infinity
    for (const c of this.camps) {
      if (c.ownerId !== factionId) continue
      const d = Math.hypot(c.x - x, c.y - y)
      if (d < bestDist) {
        bestDist = d
        best = { x: c.x, y: c.y, radius: CAMP_BASE_RADIUS }
      }
    }
    for (const b of this.buildings) {
      if (b.factionId !== factionId || !b.completed) continue
      const d = Math.hypot(b.x - x, b.y - y)
      if (d < bestDist) {
        bestDist = d
        best = { x: b.x, y: b.y, radius: BUILDING_TYPES[b.type]?.radius || 40 }
      }
    }
    return best
  }

  step(elapsed, runBots = true) {
    if (this.matchOver || elapsed <= 0) return
    // Keep the fractional tick: slow frames must not discard simulation time.
    this.pendingTicks += elapsed * TICKS_PER_SECOND
    while (this.pendingTicks >= 1 - 1e-9 && !this.matchOver) {
      this.pendingTicks -= 1
      this._tick(1 / TICKS_PER_SECOND, runBots)
    }
  }

  _tick(dt, runBots) {
    this.time = Math.round((this.time + dt) * TICKS_PER_SECOND) / TICKS_PER_SECOND

    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].age += dt
      if (this.effects[i].age >= this.effects[i].duration) {
        this.effects.splice(i, 1)
      }
    }

    if (this.minimapPings.length) {
      this.minimapPings = this.minimapPings.filter((p) => p.until > this.time)
    }

    // 1. Passive Amber economy from captured territory camps
    for (const faction of this.factions) {
      faction.amber += this.getFactionAmberIncome(faction.id) * dt
    }

    // 2. Process nest production queues
    for (const camp of this.camps) {
      if (camp.ownerId && camp.queue.length > 0) {
        const active = camp.queue[0]
        active.remaining -= dt
        if (active.remaining <= 0) {
          camp.queue.shift()
          if (this.isAuthority) {
            this.spawnUnit(camp.ownerId, active.type, camp.id, true)
          }
        }
      }
    }

    // 3. Smart AI Bots (authoritative host only)
    if (this.isAuthority && runBots) {
      this.botController.update(this, dt)
    }

    // 4. Triceratops shield aura for allied Velociraptors
    const trikes = this.units.filter((u) => u.type === 'triceratops')
    for (const u of this.units) {
      if (u.type === 'raptor') {
        u.shielded = trikes.some(
          (t) =>
            t.factionId === u.factionId &&
            Math.hypot(t.x - u.x, t.y - u.y) <= UNIT_TYPES.triceratops.shieldRadius,
        )
      } else {
        u.shielded = false
      }
    }

    // 5. Feral guard roaming AI near neutral nests
    for (const unit of this.units) {
      if (unit.factionId !== WILD_FACTION_ID) continue
      const distHome = Math.hypot(unit.x - unit.homeX, unit.y - unit.homeY)
      if (distHome > 180) {
        unit.hasOrder = true
        unit.orderType = 'move'
        unit.targetX = unit.homeX
        unit.targetY = unit.homeY
        unit.targetUnitId = null
      } else if (!unit.hasOrder) {
        unit.patrolTimer -= dt
        if (unit.patrolTimer <= 0) {
          unit.patrolTimer = 2.5 + Math.random() * 2.5
          const ang = Math.random() * Math.PI * 2
          const r = 48 + Math.random() * 58
          unit.hasOrder = true
          unit.orderType = 'move'
          unit.targetX = unit.homeX + Math.cos(ang) * r
          unit.targetY = unit.homeY + Math.sin(ang) * r
        }
      }
    }

    // 6. Unit movement, Forager gathering & construction, and combat
    const unitById = new Map(this.units.map((u) => [u.id, u]))
    const deadIds = new Set()

    for (const unit of this.units) {
      if (deadIds.has(unit.id)) continue
      const spec = UNIT_TYPES[unit.type]
      unit.cooldown = Math.max(0, unit.cooldown - dt)
      unit.attackAnim = Math.max(0, unit.attackAnim - dt * 3.6)
      unit.hitFlash = Math.max(0, unit.hitFlash - dt * 4.5)

      // Worker: Construction state
      if (unit.type === 'forager' && unit.orderType === 'build' && unit.buildTargetId) {
        const b = this.buildings.find((x) => x.id === unit.buildTargetId)
        if (!b || b.completed) {
          unit.orderType = null
          unit.hasOrder = false
          unit.buildTargetId = null
        } else {
          const bSpec = BUILDING_TYPES[b.type]
          const dx = b.x - unit.x
          const dy = b.y - unit.y
          const dist = Math.hypot(dx, dy) || 0.001
          unit.angle = Math.atan2(dy, dx)
          if (dist <= (bSpec?.radius || 40) + 24) {
            // Actively constructing building!
            b.progress = Math.min(1, b.progress + dt / (bSpec?.buildTime || 6))
            b.hp = Math.min(b.maxHp, Math.round(b.maxHp * (0.25 + 0.75 * b.progress)))
            unit.animPhase += dt * 10
            if (b.progress >= 1 && !b.completed) {
              b.completed = true
              b.hp = b.maxHp
              if (b.factionId === this.localFactionId) {
                this.scenarioState.structuresBuilt[b.type] = (this.scenarioState.structuresBuilt[b.type] || 0) + 1
              }
              unit.orderType = null
              unit.hasOrder = false
              unit.buildTargetId = null
              this.effects.push({
                type: 'capture',
                x: b.x,
                y: b.y,
                color: this.getFaction(b.factionId)?.color || '#d97706',
                maxRadius: (bSpec?.radius || 40) * 1.9,
                age: 0,
                duration: 0.65,
              })
            }
          } else {
            this._stepUnitPosition(unit, (dx / dist) * spec.speed, (dy / dist) * spec.speed, spec, dt)
          }
          continue
        }
      }

      // Worker: Resource Gathering & Auto-Continue Dropoff loop with soft separation
      if (unit.type === 'forager' && (unit.orderType === 'gather' || unit.orderType === 'return')) {
        const faction = this.getFaction(unit.factionId)
        const computeWorkerSep = () => {
          let sx = 0
          let sy = 0
          for (const other of this.units) {
            if (other.id === unit.id || deadIds.has(other.id) || other.type !== 'forager') continue
            const dx = unit.x - other.x
            const dy = unit.y - other.y
            const d = Math.hypot(dx, dy)
            const minD = spec.radius * 2 + 5
            if (d > 0.001 && d < minD) {
              const push = ((minD - d) / minD) * 115
              sx += (dx / d) * push
              sy += (dy / d) * push
            }
          }
          return { sx, sy }
        }

        if (unit.orderType === 'return') {
          const drop = this._findNearestDropoff(unit.factionId, unit.x, unit.y)
          if (!drop) {
            unit.orderType = null
            unit.hasOrder = false
          } else {
            const dx = drop.x - unit.x
            const dy = drop.y - unit.y
            const dist = Math.hypot(dx, dy) || 0.001
            unit.angle = Math.atan2(dy, dx)
            if (dist <= drop.radius + 26) {
              const depositedType = unit.carryType || unit.lastGatherType
              if (faction && unit.carryType && unit.carryAmount > 0) {
                const deposited = Math.round(unit.carryAmount)
                faction[unit.carryType] += unit.carryAmount
                this.callbacks.onDelivery?.(unit.factionId, unit.carryType)
                if (unit.factionId === this.localFactionId && deposited > 0) {
                  const resColors = { food: '#ff6b6b', wood: '#d9a05b', stone: '#e2e8f0' }
                  const resLabels = { food: 'Food', wood: 'Wood', stone: 'Stone' }
                  this.effects.push({
                    type: 'float_text',
                    x: drop.x + (Math.random() - 0.5) * 24,
                    y: drop.y - 26,
                    text: `+${deposited} ${resLabels[unit.carryType] || ''}`,
                    color: resColors[unit.carryType] || '#fef08a',
                    age: 0,
                    duration: 1.25,
                  })
                }
              }
              unit.carryAmount = 0
              unit.carryType = null
              // Auto-continue to same node, or seamlessly pick nearest remaining node of the same resource type
              let nextNode = this.resources.find((r) => r.id === unit.gatherNodeId && r.amount > 0)
              if (!nextNode && depositedType) {
                nextNode = this.resources
                  .filter((r) => r.amount > 0 && r.type === depositedType)
                  .sort((a, b) => Math.hypot(a.x - unit.x, a.y - unit.y) - Math.hypot(b.x - unit.x, b.y - unit.y))[0]
              }
              if (nextNode) {
                unit.gatherNodeId = nextNode.id
                unit.lastGatherType = nextNode.type
                unit.orderType = 'gather'
                unit.targetX = nextNode.x
                unit.targetY = nextNode.y
              } else {
                unit.orderType = null
                unit.hasOrder = false
                unit.gatherNodeId = null
              }
            } else {
              const { sx, sy } = computeWorkerSep()
              this._stepUnitPosition(
                unit,
                (dx / dist) * spec.speed + sx * 0.45,
                (dy / dist) * spec.speed + sy * 0.45,
                spec,
                dt,
              )
            }
          }
          continue
        }

        if (unit.orderType === 'gather') {
          let node = this.resources.find((r) => r.id === unit.gatherNodeId && r.amount > 0)
          if (!node) {
            const wantedType = unit.lastGatherType || unit.carryType
            node = this.resources
              .filter((r) => r.amount > 0 && (!wantedType || r.type === wantedType))
              .sort((a, b) => Math.hypot(a.x - unit.x, a.y - unit.y) - Math.hypot(b.x - unit.x, b.y - unit.y))[0]
            if (node) {
              unit.gatherNodeId = node.id
              unit.lastGatherType = node.type
            }
          }
          if (!node) {
            if (unit.carryAmount > 0) {
              unit.orderType = 'return'
            } else {
              unit.orderType = null
              unit.hasOrder = false
              unit.gatherNodeId = null
            }
          } else {
            const dx = node.x - unit.x
            const dy = node.y - unit.y
            const dist = Math.hypot(dx, dy) || 0.001
            unit.angle = Math.atan2(dy, dx)
            const { sx, sy } = computeWorkerSep()
            if (dist <= node.radius + 26) {
              // Fan out smoothly around the resource node while harvesting so workers never clump/stick
              if (Math.hypot(sx, sy) > 8) {
                this._stepUnitPosition(unit, sx * 0.35, sy * 0.35, spec, dt, false)
              }
              if (unit.carryType && unit.carryType !== node.type) unit.carryAmount = 0
              unit.carryType = node.type
              unit.lastGatherType = node.type
              const harvested = Math.min(
                node.amount,
                spec.gatherRate * dt,
                spec.carryCapacity - unit.carryAmount,
              )
              node.amount = Math.max(0, node.amount - harvested)
              unit.carryAmount += harvested
              unit.animPhase += dt * 11
              if (unit.carryAmount >= spec.carryCapacity - 0.01 || node.amount <= 0) {
                unit.orderType = 'return'
              }
            } else {
              this._stepUnitPosition(
                unit,
                (dx / dist) * spec.speed + sx * 0.55,
                (dy / dist) * spec.speed + sy * 0.55,
                spec,
                dt,
              )
            }
          }
          continue
        }
      }

      // Combat targeting (Foragers don't auto-aggro unless explicitly ordered to attack)
      let enemy = null
      if (unit.targetUnitId) {
        const direct = unitById.get(unit.targetUnitId)
        if (direct && !deadIds.has(direct.id) && direct.factionId !== unit.factionId) {
          enemy = direct
        } else {
          unit.targetUnitId = null
          if (unit.orderType === 'attack') {
            unit.hasOrder = false
            unit.orderType = null
          }
        }
      }

      if (!enemy && !spec.isWorker) {
        const searchRange = unit.holdPosition
          ? spec.attackRange + 34
          : unit.factionId === WILD_FACTION_ID
            ? 160
            : unit.orderType === 'attack_move'
              ? spec.aggroRange * 1.15
              : spec.aggroRange
        let bestDist = searchRange
        for (const other of this.units) {
          if (other.factionId === unit.factionId || deadIds.has(other.id)) continue
          const d = Math.hypot(other.x - unit.x, other.y - unit.y)
          if (d < bestDist) {
            bestDist = d
            enemy = other
          }
        }
      }

      let moveX = 0
      let moveY = 0
      let moving = false

      if (enemy) {
        const enemySpec = UNIT_TYPES[enemy.type]
        const dx = enemy.x - unit.x
        const dy = enemy.y - unit.y
        const dist = Math.hypot(dx, dy) || 0.001
        const reach = spec.attackRange + enemySpec.radius

        unit.angle = Math.atan2(dy, dx)

        if (dist <= reach) {
          if (unit.cooldown <= 0) {
            unit.cooldown = spec.attackCooldown
            unit.attackAnim = 1.0
            this._performAttack(unit, enemy, deadIds)
          }
        } else if (!unit.holdPosition) {
          const shouldChase =
            unit.orderType === 'attack' ||
            unit.orderType === 'attack_move' ||
            !unit.hasOrder ||
            dist < spec.aggroRange * 0.85
          if (shouldChase) {
            moveX = (dx / dist) * spec.speed
            moveY = (dy / dist) * spec.speed
            moving = true
          }
        }
      }

      if (!moving && !unit.holdPosition && unit.hasOrder) {
        const engagedClose = enemy && Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <= spec.attackRange + 34
        if (!engagedClose) {
          const dx = unit.targetX - unit.x
          const dy = unit.targetY - unit.y
          const dist = Math.hypot(dx, dy)
          if (dist > 12) {
            const speedScale = unit.factionId === WILD_FACTION_ID ? 0.52 : 1.0
            moveX = (dx / dist) * spec.speed * speedScale
            moveY = (dy / dist) * spec.speed * speedScale
            unit.angle = Math.atan2(dy, dx)
            moving = true
          } else {
            unit.hasOrder = false
            unit.orderType = null
          }
        }
      }

      // Soft separation (flying Pteranodons separate only from other flyers!)
      let sepX = 0
      let sepY = 0
      for (const other of this.units) {
        if (other.id === unit.id || deadIds.has(other.id)) continue
        const otherSpec = UNIT_TYPES[other.type]
        if (Boolean(spec.isFlying) !== Boolean(otherSpec.isFlying)) continue
        const minDist = spec.radius + otherSpec.radius + 6
        const dx = unit.x - other.x
        const dy = unit.y - other.y
        const d = Math.hypot(dx, dy)
        if (d > 0.001 && d < minDist) {
          const push = ((minDist - d) / minDist) * 145
          sepX += (dx / d) * push
          sepY += (dy / d) * push
        }
      }

      const vx = moveX + (unit.holdPosition ? sepX * 0.25 : sepX)
      const vy = moveY + (unit.holdPosition ? sepY * 0.25 : sepY)
      this._stepUnitPosition(unit, vx, vy, spec, dt, moving)
    }

    if (deadIds.size > 0) {
      this.units = this.units.filter((u) => !deadIds.has(u.id))
    }

    // 7. Camp Capture Mechanic (4 seconds uncontested)
    for (const camp of this.camps) {
      camp.pulse = Math.max(0, camp.pulse - dt * 1.4)
      const presentFactions = new Set()
      for (const u of this.units) {
        if (Math.hypot(u.x - camp.x, u.y - camp.y) <= CAMP_CAPTURE_RADIUS) {
          presentFactions.add(u.factionId)
        }
      }

      if (presentFactions.size === 0) {
        camp.contested = false
        if (camp.captureProgress > 0) {
          camp.captureProgress = Math.max(0, camp.captureProgress - dt * 0.14)
          if (camp.captureProgress === 0) camp.capturingFactionId = null
        }
        camp.hp = Math.min(camp.maxHp, camp.hp + dt * 25)
      } else if (presentFactions.size > 1) {
        camp.contested = true
      } else {
        camp.contested = false
        const [fId] = presentFactions
        if (fId === WILD_FACTION_ID) {
          camp.hp = Math.min(camp.maxHp, camp.hp + dt * 25)
        } else if (camp.ownerId === fId) {
          if (camp.captureProgress > 0) {
            camp.captureProgress = Math.max(0, camp.captureProgress - dt * 0.65)
            if (camp.captureProgress === 0) camp.capturingFactionId = null
          }
          camp.hp = Math.min(camp.maxHp, camp.hp + dt * 45)
        } else {
          if (camp.capturingFactionId && camp.capturingFactionId !== fId && camp.captureProgress > 0) {
            camp.captureProgress = Math.max(0, camp.captureProgress - dt / (CAMP_CAPTURE_TIME * 0.5))
            if (camp.captureProgress === 0) camp.capturingFactionId = fId
          } else {
            if (!camp.captureProgress && camp.ownerId === this.localFactionId) {
              this.minimapPings.push({
                x: camp.x, y: camp.y, color: '#ef4444', createdAt: this.time, until: this.time + 6,
              })
              this.callbacks.onAdvisor?.(`${camp.name} is under attack! Check the red ping on the Valley Map.`)
            }
            camp.capturingFactionId = fId
            camp.captureProgress = Math.min(1, camp.captureProgress + dt / CAMP_CAPTURE_TIME)
            camp.hp = Math.max(20, Math.round(camp.maxHp * (1 - camp.captureProgress * 0.85)))
            if (camp.captureProgress >= 1 - 1e-9) {
              this._completeCampCapture(camp, fId)
            }
          }
        }
      }
    }

    // 8. 80% Nest Domination Win Condition (standard modes + Stage 6)
    const runDomination = !this.scenario || this.scenario.objectives.some((o) => o.type === 'domination')
    if (runDomination) {
      const requiredCamps = Math.ceil(this.camps.length * DOMINATION_THRESHOLD)
      let leaderId = null
      for (const faction of this.factions) {
        const owned = this.camps.filter((c) => c.ownerId === faction.id).length
        if (owned >= requiredCamps) {
          leaderId = faction.id
          break
        }
      }

      if (leaderId) {
        if (this.dominationFactionId !== leaderId) {
          this.dominationFactionId = leaderId
          this.dominationTimer = DOMINATION_COUNTDOWN_SECONDS
          this.lastAlarmWholeSecond = Math.ceil(this.dominationTimer)
          this.callbacks.onDominationAlarm?.(this.lastAlarmWholeSecond, leaderId)
        } else {
          this.dominationTimer = Math.max(0, this.dominationTimer - dt)
          const whole = Math.ceil(this.dominationTimer)
          if (whole > 0 && whole !== this.lastAlarmWholeSecond) {
            this.lastAlarmWholeSecond = whole
            this.callbacks.onDominationAlarm?.(whole, leaderId)
          }
          if (this.dominationTimer <= 1e-9 && this.isAuthority) {
            this._endMatch(leaderId, '80% Nest Domination')
          }
        }
      } else {
        this.dominationFactionId = null
        this.dominationTimer = DOMINATION_COUNTDOWN_SECONDS
        this.lastAlarmWholeSecond = null
      }
    }

    if (this.scenario) {
      this._stepScenario()
    } else if (this.isAuthority && !this.matchOver) {
      const alive = this.factions.filter((f) => {
        const hasCamp = this.camps.some((c) => c.ownerId === f.id)
        const hasUnit = this.units.some((u) => u.factionId === f.id)
        return hasCamp || hasUnit
      })
      if (alive.length === 1) {
        this._endMatch(alive[0].id, 'Total Extinction of Rivals')
      }
    }
  }

  _stepScenario() {
    const s = this.scenario
    const st = this.scenarioState
    const me = this.localFactionId

    // Track home nest minimum HP ratio (e.g. Stage 4 bonus)
    const homeNest = this.camps.find((c) => c.id === 'home_p0')
    if (homeNest) {
      const ratio = homeNest.ownerId === me ? homeNest.hp / homeNest.maxHp : 0
      if (ratio < st.minHomeHpRatio) st.minHomeHpRatio = ratio
    }

    // Detect first enemy contact for advisor events
    if (!st.firstContact) {
      const myUnits = this.units.filter((u) => u.factionId === me)
      const foeUnits = this.units.filter((u) => u.factionId !== me && u.factionId !== WILD_FACTION_ID)
      for (const u of myUnits) {
        if (foeUnits.some((f) => Math.hypot(f.x - u.x, f.y - u.y) < 340)) {
          st.firstContact = true
          break
        }
      }
    }

    // Process scenario advisor events, gifts, and reinforcements
    const myCampCount = this.camps.filter((c) => c.ownerId === me).length
    for (const ev of s.events || []) {
      if (st.firedEvents.has(ev.id)) continue
      let triggered = false
      if (ev.trigger === 'time' && this.time >= ev.at) triggered = true
      else if (ev.trigger === 'ownCamps' && myCampCount >= ev.count) triggered = true
      else if (ev.trigger === 'firstContact' && st.firstContact) triggered = true
      else if (ev.trigger === 'buildStructure' && (st.structuresBuilt[ev.buildingType] || 0) >= 1) triggered = true
      else if (ev.trigger === 'trainUnit' && (st.unitsTrained[ev.unitType] || 0) >= 1) triggered = true
      if (!triggered) continue

      st.firedEvents.add(ev.id)
      if (ev.reward) {
        const fac = this.getFaction(me)
        if (fac) {
          for (const k of ['food', 'wood', 'stone', 'amber']) {
            if (ev.reward[k]) fac[k] += ev.reward[k]
          }
        }
      }
      if (ev.spawnUnits?.length) {
        const anchor = this.camps.find((c) => c.ownerId === me) || homeNest
        if (anchor) {
          ev.spawnUnits.forEach((uType, idx) => {
            const ang = (idx / ev.spawnUnits.length) * Math.PI * 2
            this._createUnit(me, uType, anchor.x + Math.cos(ang) * 78, anchor.y + Math.sin(ang) * 78, false)
          })
          this.minimapPings.push({ x: anchor.x, y: anchor.y, color: '#22c55e', label: 'Reinforcements', createdAt: this.time, until: this.time + 7 })
        }
      }
      if (ev.text) this.callbacks.onAdvisor?.(ev.text)
    }

    // Process timed attack waves (with pre-warning minimap ping + live HUD countdown)
    let nextWave = null
    for (const wave of s.attackWaves || []) {
      if (st.launchedWaves.has(wave.id)) continue
      const remaining = wave.at - this.time
      const enemyCamps = this.getOwnedCamps(wave.factionId)
      const spawnCamp = enemyCamps.find((c) => c.id === wave.spawnCampId) || enemyCamps[0]
      if (!spawnCamp) {
        if (remaining <= 0) st.launchedWaves.add(wave.id)
        continue
      }
      const targetCamp = this.camps.find((c) => c.id === wave.targetCampId) || this.camps.find((c) => c.ownerId === me)

      if (remaining > 0) {
        if (!nextWave || remaining < nextWave.remaining) {
          nextWave = {
            id: wave.id,
            remaining,
            x: spawnCamp.x,
            y: spawnCamp.y,
          }
        }
        // Ping 8 seconds before launch so player can reposition defenders
        if (remaining <= 8 && !st.announcedWaves.has(wave.id)) {
          st.announcedWaves.add(wave.id)
          this.minimapPings.push({
            x: spawnCamp.x,
            y: spawnCamp.y,
            color: '#ef4444',
            label: 'Incoming Wave',
            createdAt: this.time,
            until: this.time + 9,
          })
          this.callbacks.onAdvisor?.('Scouts report an enemy wave massing — check the red ping on the Valley Map!')
        }
        continue
      }

      // Launch the attack wave
      st.launchedWaves.add(wave.id)
      if (!targetCamp) continue
      const unitList = this.difficulty === 'hard' && wave.hardExtra ? [...wave.units, ...wave.hardExtra] : wave.units
      const spawnedIds = []
      unitList.forEach((uType, idx) => {
        const ang = (idx / Math.max(1, unitList.length)) * Math.PI * 2
        const ux = Math.max(40, Math.min(WORLD_WIDTH - 40, spawnCamp.x + Math.cos(ang) * 72))
        const uy = Math.max(40, Math.min(WORLD_HEIGHT - 40, spawnCamp.y + Math.sin(ang) * 72))
        const u = this._createUnit(wave.factionId, uType, ux, uy, false)
        if (u) spawnedIds.push(u.id)
      })
      if (spawnedIds.length > 0) {
        this.commandMoveOrAttack(wave.factionId, spawnedIds, targetCamp.x, targetCamp.y, null, targetCamp.id, 'attack_move')
      }
      this.minimapPings.push({
        x: spawnCamp.x,
        y: spawnCamp.y,
        color: '#ef4444',
        label: 'Attack Wave',
        createdAt: this.time,
        until: this.time + 8,
      })
      if (spawnCamp.id !== wave.spawnCampId) {
        this.callbacks.onAdvisor?.(`An enemy wave is advancing from ${spawnCamp.name}!`)
      } else if (wave.announce) this.callbacks.onAdvisor?.(wave.announce)
    }
    st.nextWave = nextWave

    this._evaluateScenarioObjectives()

    if (!this.isAuthority || this.matchOver) return

    // Check victory for non-domination scenarios
    const hasDominationObj = s.objectives.some((o) => o.type === 'domination')
    const activeHoldout = st.objectives.some((o) => o.type === 'surviveSeconds' && !o.done)
    const completed = !hasDominationObj && st.objectives.length > 0 && st.objectives.every((o) => o.done)
    st.canClaimVictory = completed && st.bonusObjective?.type === 'ownCamps' && !st.bonusObjective.done
    if (completed && !st.canClaimVictory) {
      this._endMatch(me, 'Mission Accomplished')
      return
    }

    // Check defeat (lost all nests & units, or lost home nest during an active holdout)
    if (activeHoldout && homeNest && homeNest.ownerId !== me) {
      const foe = this.factions.find((f) => f.id !== me)
      this._endMatch(foe?.id || 'bot_1', 'Redrock Bastion Fell')
      return
    }
    const myUnitsAlive = this.units.some((u) => u.factionId === me)
    if (myCampCount === 0 && !myUnitsAlive) {
      const foe = this.factions.find((f) => f.id !== me)
      this._endMatch(foe?.id || 'bot_1', 'Your Clan Was Defeated')
      return
    }
    if (hasDominationObj) {
      const aliveFoes = this.factions.filter(
        (f) => f.id !== me && (this.camps.some((c) => c.ownerId === f.id) || this.units.some((u) => u.factionId === f.id)),
      )
      if (aliveFoes.length === 0) {
        this._endMatch(me, 'Total Extinction of Rivals')
      }
    }
  }

  claimVictory() {
    if (!this.matchOver && this.scenarioState.canClaimVictory) {
      this._endMatch(this.localFactionId, 'Mission Accomplished')
    }
  }

  _evaluateScenarioObjectives() {
    const s = this.scenario
    const st = this.scenarioState
    const me = this.localFactionId
    const myCamps = this.camps.filter((c) => c.ownerId === me).length

    const evalOne = (obj) => {
      if (!obj) return null
      let done = false
      let progressText = ''
      switch (obj.type) {
        case 'trainUnit': {
          const cur = st.unitsTrained[obj.unitType] || 0
          done = cur >= obj.target
          progressText = `${Math.min(cur, obj.target)}/${obj.target}`
          break
        }
        case 'buildStructure': {
          const cur = Math.max(
            st.structuresBuilt[obj.buildingType] || 0,
            this.buildings.filter((b) => b.factionId === me && b.type === obj.buildingType && b.completed).length,
          )
          done = cur >= obj.target
          progressText = `${Math.min(cur, obj.target)}/${obj.target}`
          break
        }
        case 'ownCamps': {
          done = myCamps >= obj.target
          progressText = `${Math.min(myCamps, obj.target)}/${obj.target}`
          break
        }
        case 'captureCamp': {
          const c = this.camps.find((x) => x.id === obj.campId)
          done = Boolean(c && c.ownerId === me)
          progressText = done ? 'Secured' : 'Hostile'
          break
        }
        case 'surviveSeconds': {
          done = this.time >= obj.target
          const rem = Math.max(0, Math.ceil(obj.target - this.time))
          progressText = done ? 'Complete' : `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')} left`
          break
        }
        case 'defeatFaction': {
          const foeCamps = this.camps.filter((c) => c.ownerId === obj.factionId).length
          done = foeCamps === 0
          progressText = done ? 'Defeated' : `${foeCamps} ${foeCamps === 1 ? 'Nest' : 'Nests'} left`
          break
        }
        case 'domination': {
          const req = Math.ceil(this.camps.length * DOMINATION_THRESHOLD)
          done = this.matchOver && this.winnerFactionId === me
          progressText = `${Math.min(myCamps, req)}/${req} Nests`
          break
        }
        case 'noUnitLost': {
          const lost = st.unitsLost[obj.unitType] || 0
          done = lost === 0
          progressText = done ? '0 lost' : `${lost} lost`
          break
        }
        case 'winUnderTime': {
          done = this.time <= obj.seconds
          const rem = Math.max(0, Math.ceil(obj.seconds - this.time))
          progressText = done ? `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')} left` : 'Expired'
          break
        }
        case 'homeNestMinHp': {
          const pct = Math.round(st.minHomeHpRatio * 100)
          done = st.minHomeHpRatio >= obj.ratio
          progressText = `Min ${pct}%`
          break
        }
        case 'captureBefore': {
          done = st.earlyCaptures >= obj.count
          progressText = !done && this.time >= obj.seconds ? 'Expired' : `${Math.min(st.earlyCaptures, obj.count)}/${obj.count}`
          break
        }
        default:
          break
      }
      return { ...obj, done, progressText }
    }

    st.objectives = (s.objectives || []).map(evalOne)
    st.bonusObjective = s.bonusObjective ? evalOne(s.bonusObjective) : null
  }

  _stepUnitPosition(unit, vx, vy, spec, dt, moving = true) {
    let nextX = Math.max(26, Math.min(WORLD_WIDTH - 26, unit.x + vx * dt))
    let nextY = Math.max(26, Math.min(WORLD_HEIGHT - 26, unit.y + vy * dt))

    // Ground units glide tangentially around water ponds (with sticky direction to prevent oscillation);
    // flying Pteranodons soar right over!
    if (!spec.isFlying) {
      let touchedPond = false
      for (const p of this.waterPonds) {
        const rx = p.rx + spec.radius * 0.85
        const ry = p.ry + spec.radius * 0.85
        const dx = nextX - p.x
        const dy = nextY - p.y
        const norm = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
        if (norm < 1 && norm > 0.0001) {
          touchedPond = true
          // Outward ellipse normal
          const nx = dx / (rx * rx)
          const ny = dy / (ry * ry)
          const nLen = Math.hypot(nx, ny) || 1
          const ux = nx / nLen
          const uy = ny / nLen
          // Sticky tangent choice so ground units never oscillate at a lagoon center
          if (!unit._pondDir) {
            const tx1 = -uy
            const ty1 = ux
            const tx2 = uy
            const ty2 = -ux
            const goalX = unit.hasOrder && unit.targetX != null ? unit.targetX - unit.x : vx
            const goalY = unit.hasOrder && unit.targetY != null ? unit.targetY - unit.y : vy
            const dot1 = tx1 * goalX + ty1 * goalY
            const dot2 = tx2 * goalX + ty2 * goalY
            unit._pondDir = dot1 >= dot2 ? 1 : -1
          }
          unit._pondClearTimer = 0.75
          const tx = unit._pondDir > 0 ? -uy : uy
          const ty = unit._pondDir > 0 ? ux : -ux
          const speed = Math.max(Math.hypot(vx, vy), spec.speed * 0.9)
          const slideX = unit.x + tx * speed * dt
          const slideY = unit.y + ty * speed * dt
          const sdx = slideX - p.x
          const sdy = slideY - p.y
          const sNorm = (sdx * sdx) / (rx * rx) + (sdy * sdy) / (ry * ry)
          if (sNorm < 1 && sNorm > 0.0001) {
            const push = 1.02 / Math.sqrt(sNorm)
            nextX = p.x + sdx * push
            nextY = p.y + sdy * push
          } else {
            nextX = slideX
            nextY = slideY
          }
          nextX = Math.max(26, Math.min(WORLD_WIDTH - 26, nextX))
          nextY = Math.max(26, Math.min(WORLD_HEIGHT - 26, nextY))
        }
      }
      if (!touchedPond && unit._pondClearTimer > 0) {
        unit._pondClearTimer -= dt
        if (unit._pondClearTimer <= 0) unit._pondDir = 0
      }
    }

    unit.vx = vx
    unit.vy = vy
    unit.x = nextX
    unit.y = nextY
    if (moving || spec.isFlying) {
      unit.animPhase += dt * (spec.isFlying ? 11 : unit.type === 'raptor' ? 14 : 9)
    }
  }

  _performAttack(attacker, target, deadIds) {
    const spec = UNIT_TYPES[attacker.type]
    const targetSpec = UNIT_TYPES[target.type]
    const attackerFaction = this.getFaction(attacker.factionId)
    let dmg = Math.max(4, spec.damage - (targetSpec?.armor || 0))
    if (target.shielded) {
      dmg *= 1 - UNIT_TYPES.triceratops.raptorDamageReduction
    }

    this._applyDamage(attacker, target, dmg, deadIds)

    this.effects.push({
      type: 'bite',
      x: (attacker.x + target.x) * 0.5,
      y: (attacker.y + target.y) * 0.5,
      angle: attacker.angle,
      color: attackerFaction?.color || '#dc2626',
      scale: attacker.type === 'trex' ? 1.65 : attacker.type === 'triceratops' ? 1.15 : 0.85,
      age: 0,
      duration: 0.28,
    })

    // Crisp combat hit sparks
    this.effects.push({
      type: 'sparks',
      x: target.x,
      y: target.y,
      color: attacker.type === 'trex' ? '#fbbf24' : '#fff7ed',
      seed: Math.random() * Math.PI * 2,
      count: attacker.type === 'trex' ? 8 : 5,
      age: 0,
      duration: 0.28,
    })

    if (attacker.type === 'trex') {
      this.effects.push({
        type: 'stomp',
        x: attacker.x,
        y: attacker.y,
        color: '#a87d43',
        maxRadius: spec.stompRadius,
        age: 0,
        duration: 0.44,
      })
      for (const other of this.units) {
        if (
          other.id === target.id ||
          other.factionId === attacker.factionId ||
          deadIds.has(other.id)
        ) {
          continue
        }
        if (Math.hypot(other.x - attacker.x, other.y - attacker.y) <= spec.stompRadius) {
          let splash = spec.damage * spec.stompDamageRatio
          if (other.shielded) splash *= 1 - UNIT_TYPES.triceratops.raptorDamageReduction
          this._applyDamage(attacker, other, splash, deadIds)
        }
      }
    }

    this.callbacks.onAttack?.(attacker.type === 'trex')
  }

  _applyDamage(attacker, target, amount, deadIds) {
    target.hp -= amount
    target.hitFlash = 1.0
    if (target.hp <= 0 && !deadIds.has(target.id)) {
      deadIds.add(target.id)
      const atkFaction = this.getFaction(attacker.factionId)
      if (atkFaction && attacker.factionId !== WILD_FACTION_ID) {
        atkFaction.kills += 1
        atkFaction.food += target.factionId === WILD_FACTION_ID ? 20 : 10
      }
      const targetFaction = this.getFaction(target.factionId)
      if (target.factionId === this.localFactionId) {
        this.scenarioState.unitsLost[target.type] = (this.scenarioState.unitsLost[target.type] || 0) + 1
      }
      this.effects.push({
        type: 'death',
        x: target.x,
        y: target.y,
        color: targetFaction?.color || '#785e3c',
        radius: UNIT_TYPES[target.type].radius * 1.9,
        age: 0,
        duration: 0.45,
      })
    }
  }

  _completeCampCapture(camp, newOwnerId) {
    camp.ownerId = newOwnerId
    camp.capturingFactionId = null
    camp.captureProgress = 0
    camp.contested = false
    camp.hp = camp.maxHp
    camp.queue = []
    camp.rallyX = null
    camp.rallyY = null
    camp.pulse = 1.0

    const faction = this.getFaction(newOwnerId)
    if (faction && newOwnerId !== WILD_FACTION_ID) faction.campsCaptured += 1
    const bonus = this.scenario?.bonusObjective
    if (newOwnerId === this.localFactionId && bonus?.type === 'captureBefore' && this.time < bonus.seconds) {
      this.scenarioState.earlyCaptures += 1
    }

    this.effects.push({
      type: 'capture',
      x: camp.x,
      y: camp.y,
      color: faction?.color || '#d97706',
      maxRadius: CAMP_CAPTURE_RADIUS * 1.35,
      age: 0,
      duration: 0.78,
    })

    this.callbacks.onCampCaptured?.(camp.id, newOwnerId)
  }

  _endMatch(winnerFactionId, reason) {
    if (this.matchOver) return
    this.matchOver = true
    this.winnerFactionId = winnerFactionId
    this.winReason = reason
    this.callbacks.onMatchEnd?.(winnerFactionId, reason)
  }

  computeScore(faction) {
    const owned = this.camps.filter((c) => c.ownerId === faction.id).length
    const buildings = this.buildings.filter((b) => b.factionId === faction.id && b.completed).length
    const units = this.units.filter((u) => u.factionId === faction.id).length
    return (
      owned * 250 +
      buildings * 160 +
      faction.campsCaptured * 120 +
      faction.kills * 45 +
      units * 35 +
      Math.floor((faction.food + faction.wood + faction.stone + faction.amber) * 0.2)
    )
  }

  exportSnapshot() {
    return {
      t: Number(this.time.toFixed(2)),
      nextUnitId: this.nextUnitId,
      nextBuildingId: this.nextBuildingId,
      matchOver: this.matchOver,
      winnerFactionId: this.winnerFactionId,
      winReason: this.winReason,
      domId: this.dominationFactionId,
      domT: Number(this.dominationTimer.toFixed(2)),
      factions: this.factions.map((f) => ({
        id: f.id,
        isBot: f.isBot,
        fo: Math.round(f.food),
        wo: Math.round(f.wood),
        st: Math.round(f.stone),
        am: Math.round(f.amber * 10) / 10,
        cc: f.campsCaptured,
        ds: f.dinosSpawned,
        k: f.kills,
      })),
      camps: this.camps.map((c) => ({
        id: c.id,
        o: c.ownerId,
        hp: Math.round(c.hp),
        cf: c.capturingFactionId,
        cp: Math.round(c.captureProgress * 1000) / 1000,
        ct: c.contested ? 1 : 0,
        q: c.queue.map((item) => [item.type, Math.round(item.remaining * 10) / 10, item.total, item.id]),
        rx: c.rallyX !== null ? Math.round(c.rallyX) : null,
        ry: c.rallyY !== null ? Math.round(c.rallyY) : null,
      })),
      buildings: this.buildings.map((b) => [
        b.id,
        b.factionId,
        b.type,
        b.x,
        b.y,
        Math.round(b.hp),
        Math.round(b.progress * 100) / 100,
        b.completed ? 1 : 0,
      ]),
      resources: this.resources.map((r) => [r.id, Math.round(r.amount)]),
      units: this.units.map((u) => [
        u.id,
        u.factionId,
        u.type,
        Math.round(u.x),
        Math.round(u.y),
        Math.round(u.angle * 100) / 100,
        Math.round(u.hp),
        u.hasOrder ? 1 : 0,
        u.orderType,
        u.holdPosition ? 1 : 0,
        Math.round(u.targetX),
        Math.round(u.targetY),
        u.targetUnitId,
        u.targetCampId,
        u.carryType,
        Math.round(u.carryAmount),
      ]),
    }
  }

  applySnapshot(snap) {
    if (!snap || this.matchOver) return
    this.time = snap.t
    this.pendingTicks = 0
    this.nextUnitId = snap.nextUnitId
    if (snap.nextBuildingId) this.nextBuildingId = snap.nextBuildingId

    if (snap.matchOver && !this.matchOver) {
      this._endMatch(snap.winnerFactionId, snap.winReason)
    }

    this.dominationFactionId = snap.domId
    this.dominationTimer = snap.domT

    for (const sf of snap.factions) {
      const f = this.getFaction(sf.id)
      if (f) {
        f.isBot = sf.isBot
        f.food = sf.fo ?? f.food
        f.wood = sf.wo ?? f.wood
        f.stone = sf.st ?? f.stone
        f.amber = sf.am ?? f.amber
        f.campsCaptured = sf.cc
        f.dinosSpawned = sf.ds
        f.kills = sf.k
      }
    }

    for (const sc of snap.camps) {
      const c = this.camps.find((x) => x.id === sc.id)
      if (c) {
        const prevOwner = c.ownerId
        c.ownerId = sc.o
        c.hp = sc.hp ?? c.maxHp
        c.capturingFactionId = sc.cf
        c.captureProgress = sc.cp
        c.contested = Boolean(sc.ct)
        c.queue = (sc.q || []).map(([type, remaining, total, id]) => ({ type, remaining, total, id }))
        c.rallyX = sc.rx ?? null
        c.rallyY = sc.ry ?? null
        if (prevOwner !== sc.o && sc.o) {
          c.pulse = 1.0
          const f = this.getFaction(sc.o)
          this.effects.push({
            type: 'capture',
            x: c.x,
            y: c.y,
            color: f?.color || '#d97706',
            maxRadius: CAMP_CAPTURE_RADIUS * 1.35,
            age: 0,
            duration: 0.78,
          })
          this.callbacks.onCampCaptured?.(c.id, sc.o)
        }
      }
    }

    if (snap.buildings) {
      this.buildings = snap.buildings.map(([id, factionId, type, x, y, hp, progress, completed]) => ({
        id,
        factionId,
        type,
        x,
        y,
        hp,
        maxHp: BUILDING_TYPES[type]?.maxHp || 400,
        progress,
        completed: Boolean(completed),
      }))
    }

    if (snap.resources) {
      const amtMap = new Map(snap.resources)
      for (const r of this.resources) {
        if (amtMap.has(r.id)) r.amount = amtMap.get(r.id)
      }
    }

    const existing = new Map(this.units.map((u) => [u.id, u]))
    const nextUnits = []
    for (const row of snap.units) {
      const [
        id, factionId, type, x, y, angle, hp, hasOrder, orderType, hold,
        tx, ty, tuid, tcid, carryType, carryAmount,
      ] = row
      const spec = UNIT_TYPES[type]
      if (!spec) continue
      const prev = existing.get(id)
      if (prev) {
        const drift = Math.hypot(x - prev.x, y - prev.y)
        if (drift > 75) {
          prev.x = x
          prev.y = y
        } else {
          prev.x += (x - prev.x) * 0.45
          prev.y += (y - prev.y) * 0.45
        }
        if (hp < prev.hp) prev.hitFlash = 0.9
        prev.angle = angle
        prev.hp = hp
        prev.hasOrder = Boolean(hasOrder)
        prev.orderType = orderType
        prev.holdPosition = Boolean(hold)
        prev.targetX = tx
        prev.targetY = ty
        prev.targetUnitId = tuid
        prev.targetCampId = tcid
        prev.carryType = carryType || null
        prev.carryAmount = carryAmount || 0
        nextUnits.push(prev)
      } else {
        nextUnits.push({
          id,
          factionId,
          type,
          x,
          y,
          vx: 0,
          vy: 0,
          angle,
          hp,
          maxHp: spec.maxHp,
          cooldown: 0,
          hasOrder: Boolean(hasOrder),
          orderType,
          holdPosition: Boolean(hold),
          targetX: tx,
          targetY: ty,
          targetUnitId: tuid,
          targetCampId: tcid,
          gatherNodeId: null,
          buildTargetId: null,
          carryType: carryType || null,
          carryAmount: carryAmount || 0,
          attackAnim: 0,
          hitFlash: 0,
          shielded: false,
          animPhase: Math.random() * Math.PI * 2,
          homeCampId: null,
          homeX: x,
          homeY: y,
          patrolTimer: 0,
        })
      }
    }
    this.units = nextUnits
  }

  getHudState() {
    const totalCamps = this.camps.length
    const factionStats = this.factions.map((f) => {
      const campsOwned = this.camps.filter((c) => c.ownerId === f.id).length
      const unitCount = this.units.filter((u) => u.factionId === f.id).length
      const completedBuildings = this.buildings
        .filter((b) => b.factionId === f.id && b.completed)
        .map((b) => b.type)
      const idleForagers = this.units.filter(
        (u) =>
          u.factionId === f.id &&
          u.type === 'forager' &&
          !u.hasOrder &&
          u.orderType !== 'gather' &&
          u.orderType !== 'return' &&
          u.orderType !== 'build',
      ).length
      return {
        id: f.id,
        name: f.name,
        color: f.color,
        isBot: f.isBot,
        food: Math.floor(f.food),
        wood: Math.floor(f.wood),
        stone: Math.floor(f.stone),
        amber: Math.floor(f.amber),
        amberIncome: this.getFactionAmberIncome(f.id),
        supplyUsed: this.getFactionSupplyUsed(f.id),
        supplyCap: this.getFactionSupplyCap(f.id),
        idleForagers,
        epoch: getEpochForCamps(campsOwned),
        unlockedBuildings: [...new Set(completedBuildings)],
        campsOwned,
        campPercent: Math.round((campsOwned / totalCamps) * 100),
        unitCount,
        campsCaptured: f.campsCaptured,
        dinosSpawned: f.dinosSpawned,
        kills: f.kills,
        score: this.computeScore(f),
      }
    })

    return {
      time: this.time,
      totalCamps,
      factions: factionStats,
      dominationFactionId: this.dominationFactionId,
      dominationTimer: this.dominationTimer,
      matchOver: this.matchOver,
      winnerFactionId: this.winnerFactionId,
      winReason: this.winReason,
      scenario: this.scenario
        ? {
            id: this.scenario.id,
            stage: this.scenario.stage,
            title: this.scenario.title,
            parTime: this.scenario.parTime,
            difficulty: this.difficulty,
            canClaimVictory: this.scenarioState.canClaimVictory,
            objectives: this.scenarioState.objectives,
            bonusObjective: this.scenarioState.bonusObjective,
            nextWave: this.scenarioState.nextWave,
          }
        : null,
    }
  }
}
