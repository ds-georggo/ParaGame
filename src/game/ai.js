import {
  BUILDING_TYPES,
  CAMP_CAPTURE_RADIUS,
  DOMINATION_THRESHOLD,
  UNIT_TYPES,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants.js'

export class BotController {
  constructor() {
    this.timers = new Map()
  }

  reset() {
    this.timers.clear()
  }

  update(engine, dt) {
    const profile = engine.scenario?.aiProfile
    const isHard = engine.difficulty === 'hard'
    const baseInterval = profile?.thinkInterval ?? 0.95
    const interval = isHard ? Math.max(0.6, baseInterval * 0.78) : engine.difficulty === 'easy' ? 1.8 : baseInterval

    // Apply subtle economy boost on Hard or tuned pace for early campaign missions
    if (profile) {
      const mult = (profile.econMult ?? 1) * (isHard ? 1.28 : 1)
      if (mult !== 1) {
        const bonus = (mult - 1) * 4.5 * dt
        for (const f of engine.factions) {
          if (!f.isBot) continue
          f.food = Math.max(0, f.food + bonus)
          f.wood = Math.max(0, f.wood + bonus * 0.8)
          f.amber = Math.max(0, f.amber + bonus * 0.7)
        }
      }
    }

    for (const faction of engine.factions) {
      if (!faction.isBot) continue
      const prev = this.timers.get(faction.id) ?? (0.5 + Math.random() * 0.6)
      const next = prev - dt
      if (next > 0) {
        this.timers.set(faction.id, next)
        continue
      }
      this.timers.set(faction.id, interval + Math.random() * 0.35)
      this.thinkForFaction(engine, faction)
    }
  }

  thinkForFaction(engine, faction) {
    const profile = engine.scenario?.aiProfile
    const isHard = engine.difficulty === 'hard'
    const isEasy = engine.difficulty === 'easy'
    const maxArmyCap = profile?.maxArmy ? Math.round(profile.maxArmy * (isHard ? 1.45 : 1)) : isEasy ? 12 : 30
    const attackDelay = isEasy ? 90 : (profile?.attackDelay ?? 0) * (isHard ? 0.65 : 1)
    const canAttackPlayer = engine.time >= attackDelay
    const maxBotCamps = profile?.maxBotCamps ? (isHard ? profile.maxBotCamps + 1 : profile.maxBotCamps) : 99
    const guardHomeTypes = profile?.guardHomeTypes || []

    const ownedCamps = engine.camps.filter((c) => c.ownerId === faction.id)
    const myUnits = engine.units.filter((u) => u.factionId === faction.id)
    const myWorkers = myUnits.filter((u) => u.type === 'forager')
    const myArmy = myUnits.filter((u) => u.type !== 'forager')
    const fieldArmy = guardHomeTypes.length
      ? myArmy.filter((u) => !guardHomeTypes.includes(u.type))
      : myArmy
    const enemyUnits = engine.units.filter(
      (u) => u.factionId !== faction.id && u.factionId !== WILD_FACTION_ID,
    )

    // 1. Assign idle Foragers to gather Food, Wood, or Stone
    if (ownedCamps.length > 0) {
      this.manageWorkers(engine, faction, ownedCamps[0], myWorkers)
      if (!profile || profile.allowBuildings !== false) {
        this.tryConstructTechBuildings(engine, faction, ownedCamps[0], myWorkers, profile)
      }
    }

    const leader = this.findThreatLeader(engine, faction.id)
    const urgentDominationThreat =
      canAttackPlayer &&
      leader &&
      (leader.campCount >= Math.ceil(engine.camps.length * DOMINATION_THRESHOLD) ||
        leader.campCount >= Math.max(5, Math.floor(engine.camps.length * 0.6)))

    // 2. Train Foragers & combat dinosaurs (respecting tech tree unlocks!)
    const supplyCap = engine.getFactionSupplyCap(faction.id)
    const supplyUsed = engine.getFactionSupplyUsed(faction.id)
    if (ownedCamps.length > 0 && supplyUsed < Math.min(30, supplyCap) && myArmy.length < maxArmyCap) {
      this.tryQueueUnit(engine, faction, ownedCamps, myWorkers, myArmy, urgentDominationThreat, profile)
    }

    if (myArmy.length === 0) return

    // 3. Defend threatened owned camps (includes guardHomeTypes like Stage 5's Boss T-Rex!)
    const threatenedCamp = ownedCamps.find((camp) => camp.captureProgress > 0 && camp.capturingFactionId) ||
      ownedCamps.find((camp) => enemyUnits.some(
        (eu) => Math.hypot(eu.x - camp.x, eu.y - camp.y) < CAMP_CAPTURE_RADIUS + 180,
      ))

    const availableArmy = fieldArmy.filter(
      (u) =>
        !u.hasOrder ||
        (u.orderType === 'camp' && this.isCampAlreadyOwned(engine, u.targetCampId, faction.id)),
    )

    if (threatenedCamp && (!urgentDominationThreat || ownedCamps.length === 1)) {
      const distance = (u) => Math.hypot(u.x - threatenedCamp.x, u.y - threatenedCamp.y)
      const defenders = myArmy
        .filter((u) => distance(u) < 960 || ownedCamps.length === 1)
        .sort((a, b) => distance(a) - distance(b))
        .slice(0, Math.max(4, Math.ceil(myArmy.length * 0.6)))
      if (defenders.length > 0) {
        engine.commandMoveOrAttack(
          faction.id,
          defenders.map((u) => u.id),
          threatenedCamp.x,
          threatenedCamp.y,
          null,
          threatenedCamp.id,
          'attack_move',
        )
        // Don't immediately overwrite the defence order with an expansion order.
        return
      }
    }

    // 4. Anti-domination coalition against leading player
    if (urgentDominationThreat && leader) {
      const leaderCamps = engine.camps.filter((c) => c.ownerId === leader.factionId)
      if (leaderCamps.length > 0 && fieldArmy.length >= 2) {
        const rallyUnits = availableArmy.length >= 2 ? availableArmy : fieldArmy
        const avgPos = this.averagePos(rallyUnits)
        let bestCamp = leaderCamps[0]
        let bestDist = Infinity
        for (const c of leaderCamps) {
          const d = Math.hypot(c.x - avgPos.x, c.y - avgPos.y)
          if (d < bestDist) {
            bestDist = d
            bestCamp = c
          }
        }
        engine.commandMoveOrAttack(
          faction.id,
          rallyUnits.map((u) => u.id),
          bestCamp.x,
          bestCamp.y,
          null,
          bestCamp.id,
          'attack_move',
        )
        return
      }
    }

    if (availableArmy.length === 0) return

    // 5. Expand to neutral nests (respecting campaign maxBotCamps pacing)
    const neutralCamps = engine.camps.filter((c) => c.ownerId === null)
    const enemyCamps = engine.camps.filter((c) => {
      if (c.ownerId === null || c.ownerId === faction.id) return false
      if (!canAttackPlayer && c.ownerId === engine.localFactionId) return false
      return true
    })
    const avgPos = this.averagePos(availableArmy)

    if (neutralCamps.length > 0 && ownedCamps.length < maxBotCamps && availableArmy.length >= 2) {
      const sortedNeutral = [...neutralCamps].sort(
        (a, b) => Math.hypot(a.x - avgPos.x, a.y - avgPos.y) - Math.hypot(b.x - avgPos.x, b.y - avgPos.y),
      )
      const target = sortedNeutral[0]
      engine.commandMoveOrAttack(
        faction.id,
        availableArmy.map((u) => u.id),
        target.x,
        target.y,
        null,
        target.id,
        'attack_move',
      )
      return
    }

    const minAttackSquad = profile ? (isHard ? 3 : 4) : 3
    if (enemyCamps.length > 0 && (availableArmy.length >= minAttackSquad || ownedCamps.length === 0)) {
      const scored = enemyCamps
        .map((camp) => {
          const dist = Math.hypot(camp.x - avgPos.x, camp.y - avgPos.y)
          const defenders = enemyUnits.filter(
            (eu) => Math.hypot(eu.x - camp.x, eu.y - camp.y) < 240,
          ).length
          const isLeaderCamp = leader && camp.ownerId === leader.factionId ? -380 : 0
          return { camp, score: dist + defenders * 180 + isLeaderCamp }
        })
        .sort((a, b) => a.score - b.score)

      const target = scored[0].camp
      engine.commandMoveOrAttack(
        faction.id,
        availableArmy.map((u) => u.id),
        target.x,
        target.y,
        null,
        target.id,
        'attack_move',
      )
    }
  }

  manageWorkers(engine, faction, homeCamp, workers) {
    // Balance workers across Food, Wood, and Stone based on current need
    const counts = { food: 0, wood: 0, stone: 0 }
    for (const w of workers) {
      if (w.gatherNodeId) {
        const n = engine.resources.find((r) => r.id === w.gatherNodeId && r.amount > 0)
        if (n) counts[n.type] += 1
      }
    }

    for (const w of workers) {
      if (w.orderType === 'gather' || w.orderType === 'return' || w.orderType === 'build') continue
      // Pick scarcest resource type
      let wantType = 'food'
      if (counts.wood <= counts.food && faction.wood < 180) wantType = 'wood'
      else if (counts.stone < counts.wood && faction.stone < 160) wantType = 'stone'
      else if (faction.food > 220 && counts.wood < 2) wantType = 'wood'

      const candidates = engine.resources
        .filter((r) => r.amount > 0 && r.type === wantType)
        .sort((a, b) => Math.hypot(a.x - homeCamp.x, a.y - homeCamp.y) - Math.hypot(b.x - homeCamp.x, b.y - homeCamp.y))

      const fallback = candidates[0] || engine.resources.find((r) => r.amount > 0)
      if (fallback) {
        engine.commandGather(faction.id, [w.id], fallback.id)
        counts[fallback.type] += 1
      }
    }
  }

  tryConstructTechBuildings(engine, faction, homeCamp, workers, profile = null) {
    if (workers.length === 0) return
    const buildOrder = profile?.allowedBuildings || engine.scenario?.allowedBuildings || ['enclosure', 'roost', 'arena']
    for (const bType of buildOrder) {
      const exists = engine.buildings.some((b) => b.factionId === faction.id && b.type === bType)
      if (exists) continue
      const spec = BUILDING_TYPES[bType]
      if (
        faction.wood >= spec.woodCost &&
        faction.stone >= spec.stoneCost &&
        faction.amber >= spec.amberCost
      ) {
        // Find a valid build spot near home nest
        const dirX = homeCamp.x < WORLD_WIDTH / 2 ? 1 : -1
        const dirY = homeCamp.y < WORLD_HEIGHT / 2 ? 1 : -1
        const offsets = [
          [110 * dirX, 20 * dirY],
          [20 * dirX, 120 * dirY],
          [135 * dirX, 115 * dirY],
          [175 * dirX, 45 * dirY],
          [60 * dirX, 175 * dirY],
        ]
        for (const [ox, oy] of offsets) {
          const bx = homeCamp.x + ox
          const by = homeCamp.y + oy
          if (engine.canPlaceBuilding(faction.id, bType, bx, by)) {
            engine.placeBuilding(faction.id, bType, bx, by, workers[0].id)
            return
          }
        }
      }
      // Build one at a time in tech progression order
      break
    }
  }

  tryQueueUnit(engine, faction, ownedCamps, myWorkers, myArmy, urgentThreat, profile = null) {
    const maxWorkers = profile?.maxWorkers ?? 3
    if (myWorkers.length < maxWorkers && engine.canAffordUnit(faction, 'forager')) {
      engine.queueUnit(faction.id, 'forager', ownedCamps[0].id)
      return
    }

    const hasEnclosure = engine.hasCompletedBuilding(faction.id, 'enclosure')
    const hasRoost = engine.hasCompletedBuilding(faction.id, 'roost')
    const hasArena = engine.hasCompletedBuilding(faction.id, 'arena')

    const raptors = myArmy.filter((u) => u.type === 'raptor').length
    const trikes = myArmy.filter((u) => u.type === 'triceratops').length
    const pteras = myArmy.filter((u) => u.type === 'pteranodon').length
    const rexes = myArmy.filter((u) => u.type === 'trex').length

    let desired = 'raptor'
    if (hasArena && rexes < Math.max(1, Math.floor(myArmy.length / 5)) && engine.canAffordUnit(faction, 'trex')) {
      desired = 'trex'
    } else if (hasRoost && pteras < Math.max(2, Math.floor(myArmy.length / 3)) && engine.canAffordUnit(faction, 'pteranodon')) {
      desired = 'pteranodon'
    } else if (hasEnclosure && trikes < Math.ceil((raptors + 1) / 2) && engine.canAffordUnit(faction, 'triceratops')) {
      desired = 'triceratops'
    } else if (!engine.canAffordUnit(faction, 'raptor')) {
      return
    }

    if (urgentThreat && hasArena && engine.canAffordUnit(faction, 'trex')) {
      desired = 'trex'
    }

    const readyCamps = ownedCamps.filter((c) => c.queue.length < 2)
    if (readyCamps.length === 0) return
    const spawnCamp = readyCamps[Math.floor(Math.random() * readyCamps.length)]
    engine.queueUnit(faction.id, desired, spawnCamp.id)
  }

  findThreatLeader(engine, selfFactionId) {
    let best = null
    for (const f of engine.factions) {
      if (f.id === selfFactionId) continue
      const campCount = engine.camps.filter((c) => c.ownerId === f.id).length
      if (!best || campCount > best.campCount) {
        best = { factionId: f.id, campCount }
      }
    }
    return best
  }

  isCampAlreadyOwned(engine, campId, factionId) {
    if (campId === null || campId === undefined) return false
    const camp = engine.camps.find((c) => c.id === campId)
    return Boolean(camp && camp.ownerId === factionId)
  }

  averagePos(units) {
    let sx = 0
    let sy = 0
    for (const u of units) {
      sx += u.x
      sy += u.y
    }
    return { x: sx / units.length, y: sy / units.length }
  }
}
