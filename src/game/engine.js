import {
  AMBER_PER_CAMP_PER_SEC,
  BASE_AMBER_TRICKLE,
  CAMP_CAPTURE_RADIUS,
  CAMP_CAPTURE_TIME,
  CAMP_LAYOUT,
  DOMINATION_COUNTDOWN_SECONDS,
  DOMINATION_THRESHOLD,
  MAX_UNITS_PER_FACTION,
  STARTING_AMBER,
  UNIT_TYPES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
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
        ownerId: ownerFaction ? ownerFaction.id : null,
        capturingFactionId: null,
        captureProgress: 0, // 0..1
        contested: false,
        pulse: 0,
      }
    })

    this.units = []
    this.effects = [] // visual effects: bites, stomps, capture rings, move markers, deaths

    // Spawn 2 initial Velociraptors at each faction's starting corner camp
    for (const faction of this.factions) {
      const startCamp = this.camps[faction.slot]
      if (startCamp) {
        this._createUnit(faction.id, 'raptor', startCamp.x - 24, startCamp.y + 34, false)
        this._createUnit(faction.id, 'raptor', startCamp.x + 24, startCamp.y + 34, false)
      }
    }
  }

  getFaction(factionId) {
    return this.factions.find((f) => f.id === factionId) || null
  }

  getOwnedCamps(factionId) {
    return this.camps.filter((c) => c.ownerId === factionId)
  }

  getFactionIncome(factionId) {
    const campCount = this.getOwnedCamps(factionId).length
    return campCount > 0 ? campCount * AMBER_PER_CAMP_PER_SEC : BASE_AMBER_TRICKLE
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
      x: Math.max(24, Math.min(WORLD_WIDTH - 24, x)),
      y: Math.max(24, Math.min(WORLD_HEIGHT - 24, y)),
      vx: 0,
      vy: 0,
      angle,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      cooldown: 0,
      hasOrder: false,
      orderType: null, // 'move' | 'attack' | 'camp'
      targetX: x,
      targetY: y,
      targetUnitId: null,
      targetCampId: null,
      attackAnim: 0,
      hitFlash: 0,
      shielded: false,
      animPhase: Math.random() * Math.PI * 2,
    }
    this.units.push(unit)
    if (countAsSpawned) {
      const faction = this.getFaction(factionId)
      if (faction) faction.dinosSpawned += 1
    }
    return unit
  }

  spawnUnit(factionId, unitType, campId) {
    if (this.matchOver) return null
    const faction = this.getFaction(factionId)
    const spec = UNIT_TYPES[unitType]
    if (!faction || !spec) return null

    const currentCount = this.units.filter((u) => u.factionId === factionId).length
    if (currentCount >= MAX_UNITS_PER_FACTION) return null
    if (faction.amber < spec.cost) return null

    let camp = this.camps.find((c) => c.id === campId && c.ownerId === factionId)
    if (!camp) {
      camp = this.camps.find((c) => c.ownerId === factionId)
    }
    if (!camp) return null

    faction.amber -= spec.cost

    // Spawn around camp perimeter facing center
    const baseAngle = Math.atan2(WORLD_HEIGHT / 2 - camp.y, WORLD_WIDTH / 2 - camp.x)
    const spread = (Math.random() - 0.5) * 1.4
    const dist = 42 + Math.random() * 14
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
      if (factionId === this.localFactionId || unitType === 'trex') {
        this.callbacks.onSpawn?.(unitType, factionId)
      }
    }
    return unit
  }

  commandMoveOrAttack(factionId, unitIds, targetX, targetY, targetUnitId = null, targetCampId = null) {
    if (this.matchOver || !unitIds || unitIds.length === 0) return
    const idSet = new Set(unitIds)
    const selected = this.units.filter((u) => u.factionId === factionId && idSet.has(u.id))
    if (selected.length === 0) return

    const clampX = Math.max(24, Math.min(WORLD_WIDTH - 24, targetX))
    const clampY = Math.max(24, Math.min(WORLD_HEIGHT - 24, targetY))

    const count = selected.length
    selected.forEach((unit, idx) => {
      // Spread formation around target point so units don't collide onto one pixel
      let ox = 0
      let oy = 0
      if (count > 1) {
        const ring = idx === 0 ? 0 : Math.floor((idx - 1) / 6) + 1
        const ringCount = ring === 0 ? 1 : 6 * ring
        const angle = ((idx - 1) / ringCount) * Math.PI * 2 + ring * 0.45
        const spacing = targetCampId !== null ? 24 : 28
        ox = ring === 0 ? 0 : Math.cos(angle) * ring * spacing
        oy = ring === 0 ? 0 : Math.sin(angle) * ring * spacing
      }

      unit.hasOrder = true
      unit.targetX = Math.max(24, Math.min(WORLD_WIDTH - 24, clampX + ox))
      unit.targetY = Math.max(24, Math.min(WORLD_HEIGHT - 24, clampY + oy))
      unit.targetUnitId = targetUnitId
      unit.targetCampId = targetCampId
      unit.orderType = targetUnitId ? 'attack' : targetCampId !== null ? 'camp' : 'move'
    })

    if (factionId === this.localFactionId) {
      const faction = this.getFaction(factionId)
      this.effects.push({
        type: targetUnitId ? 'attack_marker' : 'move_marker',
        x: clampX,
        y: clampY,
        color: targetUnitId ? '#ff4d6d' : faction?.color || '#00f5ff',
        age: 0,
        duration: 0.55,
      })
    }
  }

  step(rawDt) {
    const dt = Math.min(rawDt, 0.05)
    this.time += dt

    // Update visual effects even if match ended
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].age += dt
      if (this.effects[i].age >= this.effects[i].duration) {
        this.effects.splice(i, 1)
      }
    }

    if (this.matchOver) return

    // 1. Amber economy
    for (const faction of this.factions) {
      faction.amber += this.getFactionIncome(faction.id) * dt
    }

    // 2. Smart AI Bots (only authoritative host runs AI decisions)
    if (this.isAuthority) {
      this.botController.update(this, dt)
    }

    // 3. Compute Triceratops shield aura for allied Velociraptors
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

    // 4. Unit AI, steering, separation, and combat
    const unitById = new Map(this.units.map((u) => [u.id, u]))
    const deadIds = new Set()

    for (const unit of this.units) {
      if (deadIds.has(unit.id)) continue
      const spec = UNIT_TYPES[unit.type]
      unit.cooldown = Math.max(0, unit.cooldown - dt)
      unit.attackAnim = Math.max(0, unit.attackAnim - dt * 3.5)
      unit.hitFlash = Math.max(0, unit.hitFlash - dt * 4.5)

      // Determine combat target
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

      // Auto-acquire nearby enemy if none locked (opportunistic RTS combat)
      if (!enemy) {
        let bestDist = spec.aggroRange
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
          // Attack!
          if (unit.cooldown <= 0) {
            unit.cooldown = spec.attackCooldown
            unit.attackAnim = 1.0
            this._performAttack(unit, enemy, deadIds)
          }
        } else {
          // Chase enemy unless we have a far direct move/camp order and enemy is outside close engagement
          const shouldChase =
            unit.orderType === 'attack' ||
            !unit.hasOrder ||
            dist < spec.aggroRange * 0.82
          if (shouldChase) {
            moveX = (dx / dist) * spec.speed
            moveY = (dy / dist) * spec.speed
            moving = true
          }
        }
      }

      // If not actively fighting or chasing, follow move/camp order
      if (!moving && (!enemy || unit.orderType === 'move' || unit.orderType === 'camp')) {
        if (unit.hasOrder && (!enemy || Math.hypot(enemy.x - unit.x, enemy.y - unit.y) > spec.attackRange + 32)) {
          const dx = unit.targetX - unit.x
          const dy = unit.targetY - unit.y
          const dist = Math.hypot(dx, dy)
          if (dist > 10) {
            moveX = (dx / dist) * spec.speed
            moveY = (dy / dist) * spec.speed
            unit.angle = Math.atan2(dy, dx)
            moving = true
          } else {
            unit.hasOrder = false
            unit.orderType = null
          }
        }
      }

      // Soft separation so packs fan out organically
      let sepX = 0
      let sepY = 0
      for (const other of this.units) {
        if (other.id === unit.id || deadIds.has(other.id)) continue
        const otherSpec = UNIT_TYPES[other.type]
        const minDist = spec.radius + otherSpec.radius + 5
        const dx = unit.x - other.x
        const dy = unit.y - other.y
        const d = Math.hypot(dx, dy)
        if (d > 0.001 && d < minDist) {
          const push = ((minDist - d) / minDist) * 125
          sepX += (dx / d) * push
          sepY += (dy / d) * push
        }
      }

      unit.vx = moveX + sepX
      unit.vy = moveY + sepY
      unit.x = Math.max(20, Math.min(WORLD_WIDTH - 20, unit.x + unit.vx * dt))
      unit.y = Math.max(20, Math.min(WORLD_HEIGHT - 20, unit.y + unit.vy * dt))

      if (moving) {
        unit.animPhase += dt * (unit.type === 'raptor' ? 14 : 9)
      }
    }

    if (deadIds.size > 0) {
      this.units = this.units.filter((u) => !deadIds.has(u.id))
    }

    // 5. Camp Capture Mechanic (4 seconds uncontested)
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
      } else if (presentFactions.size > 1) {
        // Enemy units inside -> contested, capture pauses
        camp.contested = true
      } else {
        camp.contested = false
        const [fId] = presentFactions
        if (camp.ownerId === fId) {
          // Owner inside clears any residual enemy capture progress
          if (camp.captureProgress > 0) {
            camp.captureProgress = Math.max(0, camp.captureProgress - dt * 0.65)
            if (camp.captureProgress === 0) camp.capturingFactionId = null
          }
        } else {
          if (camp.capturingFactionId && camp.capturingFactionId !== fId && camp.captureProgress > 0) {
            // Drain previous rival's partial progress first
            camp.captureProgress = Math.max(0, camp.captureProgress - dt / (CAMP_CAPTURE_TIME * 0.5))
            if (camp.captureProgress === 0) {
              camp.capturingFactionId = fId
            }
          } else {
            camp.capturingFactionId = fId
            camp.captureProgress = Math.min(1, camp.captureProgress + dt / CAMP_CAPTURE_TIME)
            if (camp.captureProgress >= 1) {
              this._completeCampCapture(camp, fId)
            }
          }
        }
      }
    }

    // 6. Check 80% Camp Domination Win Condition (15-second countdown)
    const requiredCamps = Math.ceil(this.camps.length * DOMINATION_THRESHOLD) // 8 of 10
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

    // Fallback: if only 1 faction has any camps or units remaining, declare victory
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
    const attackerFaction = this.getFaction(attacker.factionId)
    let dmg = spec.damage
    if (target.shielded) {
      dmg *= 1 - UNIT_TYPES.trike.raptorDamageReduction
    }

    this._applyDamage(attacker, target, dmg, deadIds)

    // Bite visual effect
    this.effects.push({
      type: 'bite',
      x: (attacker.x + target.x) * 0.5,
      y: (attacker.y + target.y) * 0.5,
      angle: attacker.angle,
      color: attackerFaction?.color || '#ffffff',
      scale: attacker.type === 'trex' ? 1.55 : attacker.type === 'trike' ? 1.1 : 0.8,
      age: 0,
      duration: 0.28,
    })

    // T-Rex Area Stomp splash damage
    if (attacker.type === 'trex') {
      this.effects.push({
        type: 'stomp',
        x: attacker.x,
        y: attacker.y,
        color: attackerFaction?.color || '#ffb703',
        maxRadius: spec.stompRadius,
        age: 0,
        duration: 0.42,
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
      if (atkFaction) atkFaction.kills += 1
      const targetFaction = this.getFaction(target.factionId)
      this.effects.push({
        type: 'death',
        x: target.x,
        y: target.y,
        color: targetFaction?.color || '#ffffff',
        radius: UNIT_TYPES[target.type].radius * 1.8,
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
    camp.pulse = 1.0

    const faction = this.getFaction(newOwnerId)
    if (faction) faction.campsCaptured += 1

    this.effects.push({
      type: 'capture',
      x: camp.x,
      y: camp.y,
      color: faction?.color || '#00f5ff',
      maxRadius: CAMP_CAPTURE_RADIUS * 1.35,
      age: 0,
      duration: 0.75,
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

  // Export compact authoritative state snapshot for Supabase Realtime Broadcast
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
        cc: f.campsCaptured,
        ds: f.dinosSpawned,
        k: f.kills,
      })),
      camps: this.camps.map((c) => ({
        id: c.id,
        o: c.ownerId,
        cf: c.capturingFactionId,
        cp: Math.round(c.captureProgress * 1000) / 1000,
        ct: c.contested ? 1 : 0,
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
        Math.round(u.targetX),
        Math.round(u.targetY),
        u.targetUnitId,
        u.targetCampId,
      ]),
    }
  }

  // Apply authoritative state snapshot on guest multiplayer clients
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
        c.capturingFactionId = sc.cf
        c.captureProgress = sc.cp
        c.contested = Boolean(sc.ct)
        if (prevOwner !== sc.o && sc.o) {
          c.pulse = 1.0
          const f = this.getFaction(sc.o)
          this.effects.push({
            type: 'capture',
            x: c.x,
            y: c.y,
            color: f?.color || '#00f5ff',
            maxRadius: CAMP_CAPTURE_RADIUS * 1.35,
            age: 0,
            duration: 0.75,
          })
          this.callbacks.onCampCaptured?.(c.id, sc.o)
        }
      }
    }

    const existing = new Map(this.units.map((u) => [u.id, u]))
    const nextUnits = []
    for (const row of snap.units) {
      const [id, factionId, type, x, y, angle, hp, hasOrder, orderType, tx, ty, tuid, tcid] = row
      const spec = UNIT_TYPES[type]
      if (!spec) continue
      const prev = existing.get(id)
      if (prev) {
        // Smooth blend on small drift, snap on large delta
        const drift = Math.hypot(x - prev.x, y - prev.y)
        if (drift > 65) {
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
          targetX: tx,
          targetY: ty,
          targetUnitId: tuid,
          targetCampId: tcid,
          attackAnim: 0,
          hitFlash: 0,
          shielded: false,
          animPhase: Math.random() * Math.PI * 2,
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
      return {
        id: f.id,
        name: f.name,
        color: f.color,
        isBot: f.isBot,
        amber: Math.floor(f.amber),
        income: this.getFactionIncome(f.id),
        campsOwned,
        campPercent: Math.round((campsOwned / totalCamps) * 100),
        unitCount,
        campsCaptured: f.campsCaptured,
        dinosSpawned: f.dinosSpawned,
        kills: f.kills,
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
