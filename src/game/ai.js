import {
  CAMP_CAPTURE_RADIUS,
  DOMINATION_THRESHOLD,
  UNIT_TYPES,
  WILD_FACTION_ID,
} from './constants.js'

export class BotController {
  constructor() {
    this.timers = new Map()
  }

  reset() {
    this.timers.clear()
  }

  update(engine, dt) {
    for (const faction of engine.factions) {
      if (!faction.isBot) continue
      const prev = this.timers.get(faction.id) ?? (0.5 + Math.random() * 0.6)
      const next = prev - dt
      if (next > 0) {
        this.timers.set(faction.id, next)
        continue
      }
      this.timers.set(faction.id, 0.8 + Math.random() * 0.45)
      this.thinkForFaction(engine, faction)
    }
  }

  thinkForFaction(engine, faction) {
    const ownedCamps = engine.camps.filter((c) => c.ownerId === faction.id)
    const myUnits = engine.units.filter((u) => u.factionId === faction.id)
    const enemyUnits = engine.units.filter(
      (u) => u.factionId !== faction.id && u.factionId !== WILD_FACTION_ID,
    )

    const leader = this.findThreatLeader(engine, faction.id)
    const urgentDominationThreat =
      leader &&
      (leader.campCount >= Math.ceil(engine.camps.length * DOMINATION_THRESHOLD) ||
        leader.campCount >= 6)

    // 1. Queue balanced dinosaur squads at owned camps
    const supplyCap = engine.getFactionSupplyCap(faction.id)
    const pendingInQueues = ownedCamps.reduce((sum, c) => sum + c.queue.length, 0)
    if (ownedCamps.length > 0 && myUnits.length + pendingInQueues < Math.min(26, supplyCap)) {
      this.tryQueueUnit(engine, faction, ownedCamps, myUnits, urgentDominationThreat)
    }

    if (myUnits.length === 0) return

    // 2. Defend threatened owned camps
    const threatenedCamp = ownedCamps.find((camp) =>
      enemyUnits.some(
        (eu) => Math.hypot(eu.x - camp.x, eu.y - camp.y) < CAMP_CAPTURE_RADIUS + 110,
      ),
    )

    const availableUnits = myUnits.filter(
      (u) =>
        !u.hasOrder ||
        (u.orderType === 'camp' && this.isCampAlreadyOwned(engine, u.targetCampId, faction.id)),
    )

    if (threatenedCamp && !urgentDominationThreat) {
      const defenders = myUnits
        .filter((u) => Math.hypot(u.x - threatenedCamp.x, u.y - threatenedCamp.y) < 920)
        .slice(0, Math.max(4, Math.ceil(myUnits.length * 0.55)))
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
      }
    }

    // 3. Anti-domination coalition against leading rival
    if (urgentDominationThreat && leader) {
      const leaderCamps = engine.camps.filter((c) => c.ownerId === leader.factionId)
      if (leaderCamps.length > 0 && myUnits.length >= 2) {
        const rallyUnits = availableUnits.length >= 2 ? availableUnits : myUnits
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

    if (availableUnits.length === 0) return

    // 4. Expand to neutral nests (send squads strong enough to clear feral guards)
    const neutralCamps = engine.camps.filter((c) => c.ownerId === null)
    const enemyCamps = engine.camps.filter(
      (c) => c.ownerId !== null && c.ownerId !== faction.id,
    )
    const avgPos = this.averagePos(availableUnits)

    if (neutralCamps.length > 0 && availableUnits.length >= 2) {
      const sortedNeutral = [...neutralCamps].sort(
        (a, b) => Math.hypot(a.x - avgPos.x, a.y - avgPos.y) - Math.hypot(b.x - avgPos.x, b.y - avgPos.y),
      )
      if (availableUnits.length >= 6 && sortedNeutral.length >= 2) {
        const half = Math.ceil(availableUnits.length / 2)
        engine.commandMoveOrAttack(
          faction.id,
          availableUnits.slice(0, half).map((u) => u.id),
          sortedNeutral[0].x,
          sortedNeutral[0].y,
          null,
          sortedNeutral[0].id,
          'attack_move',
        )
        engine.commandMoveOrAttack(
          faction.id,
          availableUnits.slice(half).map((u) => u.id),
          sortedNeutral[1].x,
          sortedNeutral[1].y,
          null,
          sortedNeutral[1].id,
          'attack_move',
        )
      } else {
        const target = sortedNeutral[0]
        engine.commandMoveOrAttack(
          faction.id,
          availableUnits.map((u) => u.id),
          target.x,
          target.y,
          null,
          target.id,
          'attack_move',
        )
      }
      return
    }

    if (enemyCamps.length > 0 && (availableUnits.length >= 3 || ownedCamps.length === 0)) {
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
        availableUnits.map((u) => u.id),
        target.x,
        target.y,
        null,
        target.id,
        'attack_move',
      )
    }
  }

  tryQueueUnit(engine, faction, ownedCamps, myUnits, urgentThreat) {
    const raptors = myUnits.filter((u) => u.type === 'raptor').length
    const trikes = myUnits.filter((u) => u.type === 'trike').length
    const rexes = myUnits.filter((u) => u.type === 'trex').length

    let desired = 'raptor'
    if (
      ownedCamps.length >= 3 &&
      rexes < Math.max(1, Math.floor(myUnits.length / 6)) &&
      faction.amber >= UNIT_TYPES.trex.cost * 0.72 &&
      faction.meat >= UNIT_TYPES.trex.meatCost * 0.72
    ) {
      desired = 'trex'
    } else if (raptors >= 2 && trikes < Math.ceil(raptors / 2.2)) {
      desired = 'trike'
    } else if (
      urgentThreat &&
      faction.amber >= UNIT_TYPES.trex.cost &&
      faction.meat >= UNIT_TYPES.trex.meatCost
    ) {
      desired = 'trex'
    }

    const spec = UNIT_TYPES[desired]
    if (faction.amber < spec.cost || faction.meat < spec.meatCost) {
      if (
        urgentThreat &&
        faction.amber >= UNIT_TYPES.raptor.cost &&
        faction.meat >= UNIT_TYPES.raptor.meatCost &&
        myUnits.length < 4
      ) {
        desired = 'raptor'
      } else {
        return
      }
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
