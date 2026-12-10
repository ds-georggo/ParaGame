import {
  AMBER_PER_CAMP_PER_SEC,
  BASE_AMBER_TRICKLE,
  BASE_MEAT_TRICKLE,
  BASE_SUPPLY_CAP,
  CAMP_CAPTURE_RADIUS,
  CAMP_CAPTURE_TIME,
  CAMP_LAYOUT,
  CAMP_MAX_HP,
  DOMINATION_COUNTDOWN_SECONDS,
  DOMINATION_THRESHOLD,
  MAX_QUEUE_LENGTH,
  MAX_UNITS_PER_FACTION,
  MEAT_PER_CAMP_PER_SEC,
  STARTING_AMBER,
  STARTING_MEAT,
  SUPPLY_PER_CAMP,
  UNIT_TYPES,
  WILD_COLOR,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getEpochForCamps,
} from './constants.js'
import { BotController } from './ai.js'

export class GameEngine {
  constructor({ factions, localFactionId, isAuthority = true, callbacks = {} }) {
    this.localFactionId = localFactionId
    this.isAuthority = isAuthority
    this.callbacks = callbacks
    this.botController = new BotController()

    this.time = 0
    this.nextUnitId = 1
    this.matchOver = false
    this.winnerFactionId = null
    this.winReason = null

    this.dominationFactionId = null
    this.dominationTimer = DOMINATION_COUNTDOWN_SECONDS
    this.lastAlarmWholeSecond = null

    this.factions = factions.map((f, index) => ({
      id: f.id,
      slot: index,
      name: f.name,
      color: f.color,
      isBot: Boolean(f.isBot),
      clientId: f.clientId || null,
      amber: STARTING_AMBER,
      meat: STARTING_MEAT,
      campsCaptured: 0,
      dinosSpawned: 0,
      kills: 0,
    }))

    this.camps = CAMP_LAYOUT.map((c) => {
      const ownerFaction = c.cornerSlot !== null ? this.factions[c.cornerSlot] : null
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
        queue: [], // [{ type, remaining, total }]
        rallyX: null,
        rallyY: null,
      }
    })

    this.units = []
    this.effects = []

    // Spawn 2 initial Velociraptors at each faction's starting corner camp
    for (const faction of this.factions) {
      const startCamp = this.camps[faction.slot]
      if (startCamp) {
        const dirX = startCamp.x < WORLD_WIDTH / 2 ? 1 : -1
        const dirY = startCamp.y < WORLD_HEIGHT / 2 ? 1 : -1
        this._createUnit(faction.id, 'raptor', startCamp.x + dirX * 62, startCamp.y + dirY * 22, false)
        this._createUnit(faction.id, 'raptor', startCamp.x + dirX * 22, startCamp.y + dirY * 62, false)
      }
    }

    // Spawn roaming feral dinosaur guards at neutral camps
    for (const layout of CAMP_LAYOUT) {
      if (layout.cornerSlot !== null || !layout.feralGuards?.length) continue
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

  getFactionIncome(factionId) {
    const campCount = this.getOwnedCamps(factionId).length
    return {
      amber: campCount > 0 ? campCount * AMBER_PER_CAMP_PER_SEC : BASE_AMBER_TRICKLE,
      meat: campCount > 0 ? campCount * MEAT_PER_CAMP_PER_SEC : BASE_MEAT_TRICKLE,
    }
  }

  getFactionSupplyCap(factionId) {
    const campCount = this.getOwnedCamps(factionId).length
    return Math.min(MAX_UNITS_PER_FACTION, BASE_SUPPLY_CAP + campCount * SUPPLY_PER_CAMP)
  }

  getFactionSupplyUsed(factionId) {
    const alive = this.units.filter((u) => u.factionId === factionId).length
    const queued = this.camps
      .filter((c) => c.ownerId === factionId)
      .reduce((sum, c) => sum + c.queue.length, 0)
    return alive + queued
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
      orderType: null, // 'move' | 'attack' | 'attack_move' | 'camp' | 'hold'
      holdPosition: false,
      targetX: x,
      targetY: y,
      targetUnitId: null,
      targetCampId: null,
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
    }
    return unit
  }

  // Queue a dinosaur for hatching at an owned nest (deducts Amber + Meat immediately)
  queueUnit(factionId, unitType, campId) {
    if (this.matchOver) return false
    const faction = this.getFaction(factionId)
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec || factionId === WILD_FACTION_ID) return false

    if (this.getFactionSupplyUsed(factionId) >= this.getFactionSupplyCap(factionId)) return false
    if (faction.amber < spec.cost || faction.meat < spec.meatCost) return false

    let camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!camp) camp = this.camps.find((c) => c.ownerId === factionId && c.queue.length < MAX_QUEUE_LENGTH)
    if (!camp || camp.queue.length >= MAX_QUEUE_LENGTH) return false

    faction.amber -= spec.cost
    faction.meat -= spec.meatCost
    camp.queue.push({
      type: unitType,
      remaining: spec.hatchTime,
      total: spec.hatchTime,
    })
    return true
  }

  // Direct spawn helper (used when hatch finishes or tests)
  spawnUnit(factionId, unitType, campId, free = false) {
    if (this.matchOver) return null
    const faction = this.getFaction(factionId)
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec) return null

    let camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!camp) camp = this.camps.find((c) => c.ownerId === factionId)
    if (!camp) return null

    if (!free) {
      if (this.units.filter((u) => u.factionId === factionId).length >= this.getFactionSupplyCap(factionId)) {
        return null
      }
      if (faction.amber < spec.cost || faction.meat < spec.meatCost) return null
      faction.amber -= spec.cost
      faction.meat -= spec.meatCost
    }

    const baseAngle =
      camp.rallyX !== null && camp.rallyY !== null
        ? Math.atan2(camp.rallyY - camp.y, camp.rallyX - camp.x)
        : Math.atan2(WORLD_HEIGHT / 2 - camp.y, WORLD_WIDTH / 2 - camp.x)
    const spread = (Math.random() - 0.5) * 1.1
    const dist = 56 + Math.random() * 14
    const sx = camp.x + Math.cos(baseAngle + spread) * dist
    const sy = camp.y + Math.sin(baseAngle + spread) * dist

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
      if (camp.rallyX !== null && camp.rallyY !== null) {
        this.commandMoveOrAttack(factionId, [unit.id], camp.rallyX, camp.rallyY, null, null, 'attack_move')
      }
      if (factionId === this.localFactionId || unitType === 'trex') {
        this.callbacks.onSpawn?.(unitType, factionId)
      }
    }
    return unit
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

  step(rawDt) {
    const dt = Math.min(rawDt, 0.05)
    this.time += dt

    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].age += dt
      if (this.effects[i].age >= this.effects[i].duration) {
        this.effects.splice(i, 1)
      }
    }

    if (this.matchOver) return

    // 1. Dual-resource economy (Amber + Meat/Eggs)
    for (const faction of this.factions) {
      const inc = this.getFactionIncome(faction.id)
      faction.amber += inc.amber * dt
      faction.meat += inc.meat * dt
    }

    // 2. Process nest production queues (hatch eggs into dinosaurs)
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
    if (this.isAuthority) {
      this.botController.update(this, dt)
    }

    // 4. Triceratops armor shield aura for nearby allied raptors
    const trikes = this.units.filter((u) => u.type === 'trike')
    for (const u of this.units) {
      if (u.type === 'raptor') {
        u.shielded = trikes.some(
          (t) =>
            t.factionId === u.factionId &&
            Math.hypot(t.x - u.x, t.y - u.y) <= UNIT_TYPES.trike.shieldRadius,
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

    // 6. Unit steering, separation, hold position, attack-move, and combat
    const unitById = new Map(this.units.map((u) => [u.id, u]))
    const deadIds = new Set()

    for (const unit of this.units) {
      if (deadIds.has(unit.id)) continue
      const spec = UNIT_TYPES[unit.type]
      unit.cooldown = Math.max(0, unit.cooldown - dt)
      unit.attackAnim = Math.max(0, unit.attackAnim - dt * 3.6)
      unit.hitFlash = Math.max(0, unit.hitFlash - dt * 4.5)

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

      if (!enemy) {
        const searchRange = unit.holdPosition
          ? spec.attackRange + 34
          : unit.factionId === WILD_FACTION_ID
            ? 155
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

      // Follow move / attack_move / camp orders when not locked in melee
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

      // Soft unit-to-unit separation
      let sepX = 0
      let sepY = 0
      for (const other of this.units) {
        if (other.id === unit.id || deadIds.has(other.id)) continue
        const otherSpec = UNIT_TYPES[other.type]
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

      unit.vx = moveX + (unit.holdPosition ? sepX * 0.25 : sepX)
      unit.vy = moveY + (unit.holdPosition ? sepY * 0.25 : sepY)
      unit.x = Math.max(26, Math.min(WORLD_WIDTH - 26, unit.x + unit.vx * dt))
      unit.y = Math.max(26, Math.min(WORLD_HEIGHT - 26, unit.y + unit.vy * dt))

      if (moving) {
        unit.animPhase += dt * (unit.type === 'raptor' ? 14 : 9)
      }
    }

    if (deadIds.size > 0) {
      this.units = this.units.filter((u) => !deadIds.has(u.id))
    }

    // 7. Camp Capture Mechanic (4 seconds uncontested — feral guards also block capture!)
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
            camp.capturingFactionId = fId
            camp.captureProgress = Math.min(1, camp.captureProgress + dt / CAMP_CAPTURE_TIME)
            // Reflect capture siege visually in camp HP bar
            camp.hp = Math.max(20, Math.round(camp.maxHp * (1 - camp.captureProgress * 0.85)))
            if (camp.captureProgress >= 1) {
              this._completeCampCapture(camp, fId)
            }
          }
        }
      }
    }

    // 8. 80% Camp Domination Win Condition (15-second countdown)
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
        if (this.dominationTimer <= 0 && this.isAuthority) {
          this._endMatch(leaderId, '80% Territory Domination')
        }
      }
    } else {
      this.dominationFactionId = null
      this.dominationTimer = DOMINATION_COUNTDOWN_SECONDS
      this.lastAlarmWholeSecond = null
    }

    // Elimination fallback
    if (this.isAuthority && !this.matchOver) {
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

  _performAttack(attacker, target, deadIds) {
    const spec = UNIT_TYPES[attacker.type]
    const targetSpec = UNIT_TYPES[target.type]
    const attackerFaction = this.getFaction(attacker.factionId)
    let dmg = Math.max(4, spec.damage - (targetSpec?.armor || 0))
    if (target.shielded) {
      dmg *= 1 - UNIT_TYPES.trike.raptorDamageReduction
    }

    this._applyDamage(attacker, target, dmg, deadIds)

    this.effects.push({
      type: 'bite',
      x: (attacker.x + target.x) * 0.5,
      y: (attacker.y + target.y) * 0.5,
      angle: attacker.angle,
      color: attackerFaction?.color || '#dc2626',
      scale: attacker.type === 'trex' ? 1.65 : attacker.type === 'trike' ? 1.15 : 0.85,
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
          if (other.shielded) splash *= 1 - UNIT_TYPES.trike.raptorDamageReduction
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
        // Hunting bonus meat when defeating feral guards or enemy dinos
        atkFaction.meat += target.factionId === WILD_FACTION_ID ? 15 : 8
      }
      const targetFaction = this.getFaction(target.factionId)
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
    const units = this.units.filter((u) => u.factionId === faction.id).length
    return (
      owned * 250 +
      faction.campsCaptured * 120 +
      faction.kills * 45 +
      units * 35 +
      Math.floor((faction.amber + faction.meat) * 0.35)
    )
  }

  exportSnapshot() {
    return {
      t: Number(this.time.toFixed(2)),
      nextUnitId: this.nextUnitId,
      matchOver: this.matchOver,
      winnerFactionId: this.winnerFactionId,
      winReason: this.winReason,
      domId: this.dominationFactionId,
      domT: Number(this.dominationTimer.toFixed(2)),
      factions: this.factions.map((f) => ({
        id: f.id,
        a: Math.round(f.amber * 10) / 10,
        m: Math.round(f.meat * 10) / 10,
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
        q: c.queue.map((item) => [item.type, Math.round(item.remaining * 10) / 10, item.total]),
        rx: c.rallyX !== null ? Math.round(c.rallyX) : null,
        ry: c.rallyY !== null ? Math.round(c.rallyY) : null,
      })),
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
      ]),
    }
  }

  applySnapshot(snap) {
    if (!snap) return
    this.time = snap.t
    this.nextUnitId = snap.nextUnitId

    if (snap.matchOver && !this.matchOver) {
      this._endMatch(snap.winnerFactionId, snap.winReason)
    }

    this.dominationFactionId = snap.domId
    this.dominationTimer = snap.domT

    for (const sf of snap.factions) {
      const f = this.getFaction(sf.id)
      if (f) {
        f.amber = sf.a
        f.meat = sf.m ?? f.meat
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
        c.queue = (sc.q || []).map(([type, remaining, total]) => ({ type, remaining, total }))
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

    const existing = new Map(this.units.map((u) => [u.id, u]))
    const nextUnits = []
    for (const row of snap.units) {
      const [id, factionId, type, x, y, angle, hp, hasOrder, orderType, hold, tx, ty, tuid, tcid] = row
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
      const inc = this.getFactionIncome(f.id)
      return {
        id: f.id,
        name: f.name,
        color: f.color,
        isBot: f.isBot,
        amber: Math.floor(f.amber),
        meat: Math.floor(f.meat),
        amberIncome: inc.amber,
        meatIncome: inc.meat,
        supplyUsed: this.getFactionSupplyUsed(f.id),
        supplyCap: this.getFactionSupplyCap(f.id),
        epoch: getEpochForCamps(campsOwned),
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
      factions: factionStats,
      dominationFactionId: this.dominationFactionId,
      dominationTimer: this.dominationTimer,
      matchOver: this.matchOver,
      winnerFactionId: this.winnerFactionId,
      winReason: this.winReason,
    }
  }
}
