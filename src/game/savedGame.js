import { CAMPAIGN_MISSIONS } from './campaign.js'
import { BUILDING_TYPES, UNIT_TYPES } from './constants.js'
import { readSetting, writeSetting } from '../lib/storage.js'

const SAVE_KEY = 'paragame-match-v1'

// Unlike a network snapshot, a save must retain orders, AI timers and one-shot mission events.
export function saveGame(engine, seed, fog, camera, groups, hatchery) {
  const { time, difficulty, localFactionId, factions, camps, units, buildings, resources,
    nextUnitId, nextBuildingId, nextEggId, dominationFactionId, dominationTimer, lastAlarmWholeSecond,
    scenarioState, pendingTicks } = engine
  const data = {
    seed, difficulty, localFactionId, missionId: engine.scenario?.id, camera, groups, hatchery,
    explored: fog.grid.join(''),
    timers: [...engine.botController.timers],
    state: { time, factions, camps, units, buildings, resources, nextUnitId, nextBuildingId,
      nextEggId, dominationFactionId, dominationTimer, lastAlarmWholeSecond, pendingTicks },
    mission: {
      ...scenarioState,
      firedEvents: [...scenarioState.firedEvents],
      launchedWaves: [...scenarioState.launchedWaves],
      announcedWaves: [...scenarioState.announcedWaves],
    },
  }
  return writeSetting(SAVE_KEY, JSON.stringify(data))
}

export function readSavedGame() {
  const raw = readSetting(SAVE_KEY)
  if (!raw) return null
  try {
    const data = JSON.parse(raw)
    const { state, mission, missionId, seed, difficulty, localFactionId, camera, explored } = data ?? {}
    const scenario = CAMPAIGN_MISSIONS.find((m) => m.id === missionId)
    if (!state || !mission || (missionId && !scenario) ||
        ![seed, state.time, state.pendingTicks, camera?.x, camera?.y, camera?.zoom].every(Number.isFinite) ||
        ![state.factions, state.units, state.camps, state.buildings, state.resources, data.timers,
          mission.firedEvents, mission.launchedWaves, mission.announcedWaves].every(Array.isArray) ||
        !state.factions.some((f) => f?.id === localFactionId && !f.isBot) ||
        !state.camps.length || state.camps.some((c) => !Array.isArray(c?.queue) || c.queue.some((q) => !UNIT_TYPES[q?.type])) ||
        state.units.some((u) => !UNIT_TYPES[u?.type]) || state.buildings.some((b) => !BUILDING_TYPES[b?.type]) ||
        typeof explored !== 'string' || !/^[012]+$/.test(explored)) {
      throw new SyntaxError('Invalid or incompatible save')
    }
    return {
      mode: scenario ? 'campaign' : 'singleplayer', seed, difficulty, localFactionId,
      factions: state.factions, scenario, checkpoint: data,
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    console.error('Cannot load saved game:', error)
    return { error: 'This save is damaged or incompatible. Start a new match to replace it.' }
  }
}

export function restoreGame(engine, fog, data) {
  const { state, mission } = data
  for (const key of ['time', 'pendingTicks', 'factions', 'camps', 'units', 'buildings', 'resources', 'nextUnitId',
    'nextBuildingId', 'nextEggId', 'dominationFactionId', 'dominationTimer', 'lastAlarmWholeSecond']) {
    engine[key] = state[key]
  }
  engine.botController.timers = new Map(data.timers)
  engine.scenarioState = {
    ...mission,
    firedEvents: new Set(mission.firedEvents),
    launchedWaves: new Set(mission.launchedWaves),
    announcedWaves: new Set(mission.announcedWaves),
  }
  fog.restoreExploration(data.explored)
}
