import { CAMP_CAPTURE_RADIUS, DOMINATION_THRESHOLD, MAX_UNITS_PER_FACTION, UNIT_TYPES } from './constants.js'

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
      const prev = this.timers.get(faction.id) ?? (0.4 + Math.random() * 0.6)
      const next = prev - dt
      if (next > 0) {
        this.timers.set(faction.id, next)
        continue
      }
      this.timers.set(faction.id, 0.75 + Math.random() * 0.45)
      this.thinkForFaction(engine, faction)
    }
  }

  thinkForFaction(engine, faction) {
    const ownedCamps = engine.camps.filter((c) => c.ownerId === faction.id)
    const myUnits = engine.units.filter((u) => u.factionId === faction.id)
    const enemyUnits = engine.units.filter((u) => u.factionId !== faction.id)

    // 1. Identify any leading rival approaching >= 60% or in >= 80% domination
    const leader = this.findThreatLeader(engine, faction.id)
    const urgentDominationThreat =
      leader &&
      (leader.campCount >= Math.ceil(engine.camps.length * DOMINATION_THRESHOLD) ||
        leader.campCount >= 6)

    // 2. Spawn balanced dinosaur squads from owned camps
    if (ownedCamps.length > 0 && myUnits.length < Math.min(26, MAX_UNITS_PER_FACTION)) {
      this.trySpawnUnit(engine, faction, ownedCamps, myUnits, urgentDominationThreat)
    }

    if (myUnits.length === 0) return

    // 3. Check if any owned camp is currently threatened by enemies
    const threatenedCamp = ownedCamps.find((camp) =>
      enemyUnits.some(
        (eu) => Math.hypot(eu.x - camp.x, eu.y - camp.y) < CAMP_CAPTURE_RADIUS + 65,
      ),
    )

    // Partition units: idle units or units with completed orders
    const availableUnits = myUnits.filter(
      (u) => !u.hasOrder || (u.orderType === 'camp' && this.isCampAlreadyOwned(engine, u.targetCampId, faction.id)),
    )

    // Urgent defense: peel nearby or idle units to defend threatened camp
    if (threatenedCamp && !urgentDominationThreat) {
      const defenders = myUnits
        .filter((u) => Math.hypot(u.x - threatenedCamp.x, u.y - threatenedCamp.y) < 520)
        .slice(0, Math.max(4, Math.ceil(myUnits.length * 0.55)))
      if (defenders.length > 0) {
        engine.commandMoveOrAttack(
          faction.id,
          defenders.map((u) => u.id),
          threatenedCamp.x,
          threatenedCamp.y,
          null,
          threatenedCamp.id,
        )
      }
    }

    // Anti-domination coalition: rally majority of army against the leading player!
    if (urgentDominationThreat && leader) {
      const leaderCamps = engine.camps.filter((c) => c.ownerId === leader.factionId)
      if (leaderCamps.length > 0 && myUnits.length >= 2) {
        const rallyUnits = availableUnits.length >= 2 ? availableUnits : myUnits
        const avgPos = this.averagePos(rallyUnits)
        // Pick closest camp owned by the leader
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
        )
        return
      }
    }

    if (availableUnits.length === 0) return

    // 4. Expand to neutral camps first, then attack weakest enemy camps
    const neutralCamps = engine.camps.filter((c) => c.ownerId === null)
    const enemyCamps = engine.camps.filter(
      (c) => c.ownerId !== null && c.ownerId !== faction.id,
    )

    const avgPos = this.averagePos(availableUnits)

    if (neutralCamps.length > 0) {
      // Split into fast expansion packs if enough units
      const sortedNeutral = [...neutralCamps].sort(
        (a, b) => Math.hypot(a.x - avgPos.x, a.y - avgPos.y) - Math.hypot(b.x - avgPos.x, b.y - avgPos.y),
      )

      if (availableUnits.length >= 5 && sortedNeutral.length >= 2) {
        const half = Math.ceil(availableUnits.length / 2)
        const packA = availableUnits.slice(0, half)
        const packB = availableUnits.slice(half)
        engine.commandMoveOrAttack(
          faction.id,
          packA.map((u) => u.id),
          sortedNeutral[0].x,
          sortedNeutral[0].y,
          null,
          sortedNeutral[0].id,
        )
        engine.commandMoveOrAttack(
          faction.id,
          packB.map((u) => u.id),
          sortedNeutral[1].x,
          sortedNeutral[1].y,
          null,
          sortedNeutral[1].id,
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
        )
      }
      return
    }

    // All neutral camps taken: attack enemy camps when we have a decent squad
    if (enemyCamps.length > 0 && (availableUnits.length >= 3 || ownedCamps.length === 0)) {
      const scored = enemyCamps
        .map((camp) => {
          const dist = Math.hypot(camp.x - avgPos.x, camp.y - avgPos.y)
          const defenders = enemyUnits.filter(
            (eu) => Math.hypot(eu.x - camp.x, eu.y - camp.y) < 160,
          ).length
          const isLeaderCamp = leader && camp.ownerId === leader.factionId ? -240 : 0
          return { camp, score: dist + defenders * 130 + isLeaderCamp }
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
      )
    }
  }

  trySpawnUnit(engine, faction, ownedCamps, myUnits, urgentThreat) {
    const raptors = myUnits.filter((u) => u.type === 'raptor').length
    const trikes = myUnits.filter((u) => u.type === 'trike').length
    const rexes = myUnits.filter((u) => u.type === 'trex').length

    // Pick desired unit type for balanced army composition
    let desired = 'raptor'
    if (ownedCamps.length >= 3 && rexes < Math.max(1, Math.floor(myUnits.length / 6)) && faction.amber >= UNIT_TYPES.trex.cost * 0.72) {
      desired = 'trex'
    } else if (raptors >= 2 && trikes < Math.ceil(raptors / 2.2)) {
      desired = 'trike'
    } else if (urgentThreat && faction.amber >= UNIT_TYPES.trex.cost) {
      desired = 'trex'
    }

    // If saving for a T-Rex or Trike, wait briefly unless urgent
    const spec = UNIT_TYPES[desired]
    if (faction.amber < spec.cost) {
      if (urgentThreat && faction.amber >= UNIT_TYPES.raptor.cost && myUnits.length < 4) {
        desired = 'raptor'
      } else {
        return
      }
    }

    // Pick frontline camp closest to center or nearest enemy camp
    const spawnCamp = ownedCamps[Math.floor(Math.random() * ownedCamps.length)]
    engine.spawnUnit(faction.id, desired, spawnCamp.id)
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
