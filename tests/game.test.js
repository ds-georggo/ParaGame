import assert from 'node:assert/strict'
import test from 'node:test'
import { CAMPAIGN_MISSIONS, loadCampaignProgress, saveMissionResult } from '../src/game/campaign.js'
import { assignBannerColors, BUILDING_TYPES } from '../src/game/constants.js'
import { GameEngine } from '../src/game/engine.js'
import { FogOfWar } from '../src/game/fog.js'
import { readSavedGame, restoreGame, saveGame } from '../src/game/savedGame.js'

function mission(stage) {
  const scenario = CAMPAIGN_MISSIONS[stage - 1]
  return new GameEngine({ scenario, factions: scenario.factions, localFactionId: 'p0' })
}

test('low and high frame rates advance the same clock, economy and hatchery', () => {
  for (const rate of [5, 10, 30, 60, 144]) {
    const game = mission(1)
    game.queueUnit('p0', 'raptor', 'home_p0')
    for (let i = 0; i < rate * 5; i++) game.step(1 / rate, false)
    assert.equal(game.time, 5)
    assert.equal(game.getFaction('p0').dinosSpawned, 1)
    assert.ok(Math.abs(game.getFaction('p0').amber - 130) < 1e-6)
  }
})

test('training counts only new units, and a win freezes time even inside a long frame', () => {
  const game = mission(1)
  for (const camp of game.camps) camp.ownerId = 'p0'
  game.step(0.1, false)
  assert.equal(game.scenarioState.objectives[0].progressText, '0/3')
  assert.equal(game.matchOver, false)
  for (let i = 0; i < 3; i++) game.queueUnit('p0', 'raptor', 'home_p0')
  game.step(10, false)
  assert.equal(game.winnerFactionId, 'p0')
  const finish = game.time
  assert.ok(finish < 8)
  game.step(5)
  assert.equal(game.time, finish)
})

test('Lagoon requires flight technology and allows a choice between five and seven nests', () => {
  for (const continuePlaying of [false, true]) {
    const game = mission(3)
    for (const camp of game.camps) camp.ownerId = 'p0'
    game.step(0.1, false)
    game.claimVictory()
    assert.equal(game.matchOver, false)
    game.camps[5].ownerId = null
    game.camps[6].ownerId = 'bot_1'
    game.scenarioState.structuresBuilt.roost = 1
    game.scenarioState.unitsTrained.pteranodon = 2
    game.step(0.1, false)
    assert.equal(game.getHudState().scenario.canClaimVictory, true)
    assert.equal(game.matchOver, false)
    if (continuePlaying) {
      for (const camp of game.camps) camp.ownerId = 'p0'
      game.step(0.1, false)
    } else {
      game.claimVictory()
    }
    assert.equal(game.winnerFactionId, 'p0')
    assert.equal(game.scenarioState.bonusObjective.done, continuePlaying)
  }
})

test('captured outposts cannot spawn hostile waves inside a friendly nest', () => {
  const game = mission(4)
  game.camps.find((camp) => camp.id === 'enemy_nw').ownerId = 'p0'
  game.time = 54.9
  const before = game.nextUnitId
  game.step(0.2, false)
  assert.equal(game.nextUnitId, before)
})

test('starting structures clear the same resources as newly placed buildings', () => {
  for (const stage of [4, 5, 6]) {
    const game = mission(stage)
    for (const building of game.buildings) {
      for (const node of game.resources) {
        const d = Math.hypot(building.x - node.x, building.y - node.y)
        assert.ok(d >= BUILDING_TYPES[building.type].radius + node.radius + 10, `Stage ${stage}: ${node.id}`)
      }
    }
  }
})

test('medals are remembered independently across replays, including older records', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let data = JSON.stringify({ 'stage-3': { completed: true, stars: 2, bestTime: 81 } })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: () => data, setItem: (_, value) => { data = value } },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  const previous = loadCampaignProgress()['stage-3']
  assert.equal(previous.parMet, true)
  assert.equal(previous.bonusMet, false)
  saveMissionResult('stage-3', { time: 430, bonusMet: true, parTime: 390, difficulty: 'hard' })
  const record = loadCampaignProgress()['stage-3']
  assert.equal(record.stars, 3)
  assert.equal(record.bestTime, 81)
  assert.equal(record.hardCleared, true)
})

test('selecting the rival banner preserves the player color and keeps all clans distinct', () => {
  const { factions } = CAMPAIGN_MISSIONS[5]
  const assigned = assignBannerColors(factions.map((f) => f.isBot ? f : { ...f, color: factions[1].color }))
  assert.equal(assigned[0].color, factions[1].color)
  assert.equal(new Set(assigned.map((f) => f.color)).size, factions.length)
})

test('cancelling an egg refunds once and never cancels a different egg after a queue shift', () => {
  const game = mission(1)
  const food = game.getFaction('p0').food
  game.queueUnit('p0', 'raptor', 'home_p0')
  game.queueUnit('p0', 'forager', 'home_p0')
  const [egg, next] = game.camps[0].queue
  assert.equal(game.cancelEgg('bot_1', 'home_p0', egg.id), false)
  assert.equal(game.cancelEgg('p0', 'home_p0', egg.id), true)
  assert.equal(game.cancelEgg('p0', 'home_p0', egg.id), false)
  assert.deepEqual(game.camps[0].queue, [next])
  assert.equal(game.getFaction('p0').food, food - 35)
})

test('resume preserves construction, progress, fog and queues without replaying mission events', (t) => {
  const values = new Map()
  globalThis.window = { localStorage: { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) } }
  t.after(() => { delete globalThis.window })
  const game = mission(2)
  const fog = new FogOfWar()
  game.placeBuilding('p0', 'enclosure', 360, 1730)
  game.step(3, false)
  game.queueUnit('p0', 'raptor', 'home_p0')
  fog.update(game, 'p0')
  const camera = { x: 350, y: 1550, zoom: 1.05 }
  assert.equal(saveGame(game, 2207, fog, camera, { 1: ['u_1'], 2: [], 3: [] }, 'home_p0'), true)
  const saved = readSavedGame()
  const resumed = mission(2)
  const restoredFog = new FogOfWar()
  restoreGame(resumed, restoredFog, saved.checkpoint)
  assert.equal(restoredFog.isExplored(360, 1580), true)
  assert.equal(restoredFog.isExplored(2400, 420), false)
  assert.deepEqual(resumed.scenarioState.firedEvents, game.scenarioState.firedEvents)
  assert.deepEqual(resumed.exportSnapshot(), game.exportSnapshot())
  resumed.step(6, false)
  assert.equal(resumed.hasCompletedBuilding('p0', 'enclosure'), true)
  assert.equal(resumed.getFaction('p0').dinosSpawned, 1)
  assert.equal(readSavedGame().checkpoint.state.time, 3)
})

test('domination requires an uninterrupted fifteen seconds and resets on losing a nest', () => {
  const game = mission(6)
  game.units = []
  for (const camp of game.camps.slice(0, 8)) camp.ownerId = 'p0'
  game.camps[8].ownerId = 'bot_1'
  game.step(12, false)
  game.camps[7].ownerId = 'bot_1'
  game.step(0.1, false)
  game.camps[7].ownerId = 'p0'
  game.step(15, false)
  assert.equal(game.matchOver, false)
  game.step(0.1, false)
  assert.equal(game.winReason, '80% Nest Domination')
})
