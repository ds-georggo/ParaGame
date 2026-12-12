import { UNIT_TYPES, WORLD_HEIGHT, WORLD_WIDTH } from './constants.js'

const STORAGE_KEY = 'paragame-campaign-v1'

export const BIOMES = {
  meadow: {
    id: 'meadow',
    name: 'Sunlit Meadow',
    skyTop: '#5f9fd6',
    skyHorizon: '#d6e6d8',
    fogColor: '#c6d8c2',
    groundCenter: '#7d9850',
    groundMid: '#688342',
    groundEdge: '#536c35',
    patchLight: 'rgba(164, 186, 98, 0.36)',
    patchDark: 'rgba(56, 86, 38, 0.32)',
    patchDirt: 'rgba(154, 128, 82, 0.30)',
    trailOuter: 'rgba(128, 104, 66, 0.56)',
    trailInner: 'rgba(176, 150, 102, 0.72)',
    hillGrass: '#5b7934',
    hillDry: '#7f7a4c',
    hillRock: '#8c8677',
    waterSurface: '#3b8a88',
    waterDeep: '#24625f',
    sunColor: '#fff2d6',
    sunIntensity: 2.55,
    hemiSky: '#e4f2ff',
    hemiGround: '#546832',
  },
  canyon: {
    id: 'canyon',
    name: 'Amber Canyon',
    skyTop: '#5a8cc4',
    skyHorizon: '#ebd1a8',
    fogColor: '#d9c49e',
    groundCenter: '#b88f54',
    groundMid: '#9e7744',
    groundEdge: '#805c34',
    patchLight: 'rgba(216, 178, 112, 0.38)',
    patchDark: 'rgba(124, 82, 42, 0.32)',
    patchDirt: 'rgba(166, 110, 62, 0.34)',
    trailOuter: 'rgba(116, 76, 42, 0.54)',
    trailInner: 'rgba(196, 156, 104, 0.74)',
    hillGrass: '#9a7242',
    hillDry: '#b88852',
    hillRock: '#8f5d3e',
    waterSurface: '#3e8c82',
    waterDeep: '#225e5c',
    sunColor: '#ffe4b5',
    sunIntensity: 2.7,
    hemiSky: '#fff0d6',
    hemiGround: '#7a5832',
  },
  lagoon: {
    id: 'lagoon',
    name: 'Sunken Lagoon',
    skyTop: '#4e8ea8',
    skyHorizon: '#c4dfd8',
    fogColor: '#b5cfc8',
    groundCenter: '#5c8456',
    groundMid: '#4c7249',
    groundEdge: '#3a5c3d',
    patchLight: 'rgba(128, 168, 104, 0.36)',
    patchDark: 'rgba(42, 74, 52, 0.36)',
    patchDirt: 'rgba(118, 114, 84, 0.30)',
    trailOuter: 'rgba(98, 92, 66, 0.54)',
    trailInner: 'rgba(156, 146, 108, 0.68)',
    hillGrass: '#456b46',
    hillDry: '#5d7458',
    hillRock: '#6e7b74',
    waterSurface: '#2d8c94',
    waterDeep: '#185460',
    sunColor: '#eef8e6',
    sunIntensity: 2.4,
    hemiSky: '#d6f2f5',
    hemiGround: '#3d5e48',
  },
  highlands: {
    id: 'highlands',
    name: 'Volcanic Highlands',
    skyTop: '#566478',
    skyHorizon: '#d1a784',
    fogColor: '#b59a84',
    groundCenter: '#7d684f',
    groundMid: '#685542',
    groundEdge: '#4f4034',
    patchLight: 'rgba(152, 120, 82, 0.34)',
    patchDark: 'rgba(66, 52, 42, 0.38)',
    patchDirt: 'rgba(138, 86, 54, 0.34)',
    trailOuter: 'rgba(84, 62, 46, 0.58)',
    trailInner: 'rgba(148, 116, 86, 0.72)',
    hillGrass: '#6b5642',
    hillDry: '#805940',
    hillRock: '#594b45',
    waterSurface: '#4a6b70',
    waterDeep: '#2b4248',
    sunColor: '#ffdcb8',
    sunIntensity: 2.55,
    hemiSky: '#e8d8cc',
    hemiGround: '#4a3a2e',
  },
  caldera: {
    id: 'caldera',
    name: 'Obsidian Caldera',
    skyTop: '#3e4252',
    skyHorizon: '#c48966',
    fogColor: '#9c7c6a',
    groundCenter: '#5c524b',
    groundMid: '#4c433e',
    groundEdge: '#3a3230',
    patchLight: 'rgba(132, 102, 74, 0.32)',
    patchDark: 'rgba(42, 36, 36, 0.44)',
    patchDirt: 'rgba(148, 88, 52, 0.32)',
    trailOuter: 'rgba(68, 52, 44, 0.62)',
    trailInner: 'rgba(136, 104, 78, 0.70)',
    hillGrass: '#544a42',
    hillDry: '#6e4e3c',
    hillRock: '#3d3738',
    waterSurface: '#b85a2a',
    waterDeep: '#7a2f14',
    sunColor: '#ffd2a6',
    sunIntensity: 2.6,
    hemiSky: '#dcc5b8',
    hemiGround: '#3d2f28',
  },
  pangea: {
    id: 'pangea',
    name: 'Grand Pangea',
    skyTop: '#5898d4',
    skyHorizon: '#dbe6cf',
    fogColor: '#c4d6bf',
    groundCenter: '#78944f',
    groundMid: '#647f42',
    groundEdge: '#4f6835',
    patchLight: 'rgba(164, 186, 98, 0.36)',
    patchDark: 'rgba(56, 86, 38, 0.32)',
    patchDirt: 'rgba(154, 128, 82, 0.30)',
    trailOuter: 'rgba(128, 104, 66, 0.56)',
    trailInner: 'rgba(176, 150, 102, 0.72)',
    hillGrass: '#5b7934',
    hillDry: '#7f7a4c',
    hillRock: '#8c8677',
    waterSurface: '#3b8a88',
    waterDeep: '#24625f',
    sunColor: '#fff2d6',
    sunIntensity: 2.55,
    hemiSky: '#e4f2ff',
    hemiGround: '#546832',
  },
}

// Helper: generate balanced resource nodes around a mission's nests, keeping clear of ponds
export function buildMissionResources(camps, ponds = [], extraClusters = []) {
  const nodes = []
  let id = 1
  const nearWater = (x, y) =>
    ponds.some((p) => {
      const nx = (x - p.x) / (p.rx + 46)
      const ny = (y - p.y) / (p.ry + 46)
      return nx * nx + ny * ny < 1
    })

  const pushNode = (type, x, y, amount) => {
    const cx = Math.max(85, Math.min(WORLD_WIDTH - 85, Math.round(x)))
    const cy = Math.max(85, Math.min(WORLD_HEIGHT - 85, Math.round(y)))
    if (nearWater(cx, cy)) return
    nodes.push({ id: `res_${id++}`, type, x: cx, y: cy, amount, maxAmount: amount, radius: type === 'wood' ? 24 : 22 })
  }

  for (const camp of camps) {
    if (camp.ownerSlot === null || camp.ownerSlot === undefined) continue
    const sx = camp.x < WORLD_WIDTH / 2 ? 1 : -1
    const sy = camp.y < WORLD_HEIGHT / 2 ? 1 : -1
    pushNode('food', camp.x + sx * 125, camp.y - sy * 62, 360)
    pushNode('food', camp.x + sx * 172, camp.y - sy * 10, 360)
    pushNode('wood', camp.x - sx * 112, camp.y + sy * 110, 480)
    pushNode('wood', camp.x - sx * 42, camp.y + sy * 145, 480)
    pushNode('stone', camp.x + sx * 140, camp.y + sy * 112, 420)
  }

  for (const c of extraClusters) {
    pushNode(c.type, c.x, c.y, c.amount || 420)
  }
  return nodes
}

export const CAMPAIGN_MISSIONS = [
  {
    id: 'stage-1',
    stage: 1,
    title: 'Dawn of the Foragers',
    subtitle: 'Sunlit Meadow',
    biomeId: 'meadow',
    seed: 1401,
    mapPos: { x: 16, y: 68 },
    parTime: 270,
    unlocksUnits: ['forager', 'raptor'],
    unlocksBuildings: [],
    allowedUnits: ['forager', 'raptor'],
    allowedBuildings: [],
    briefing: {
      epigraph: '“First tracks in the morning mud — before the valley knew a master.”',
      story:
        'Your fledgling clan awakens along the emerald riverbend. Feral raptors prowl the wild thickets, while the Fernback Tribe already claims the northern ridge.',
      tactic:
        'Put idle Foragers [.] on Food & Wood, hatch Velociraptors [E] at your Great Nest, and seize nearby wild Nests.',
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Fernback Tribe', color: '#dc2626', isBot: true },
    ],
    startingResources: { food: 220, wood: 160, stone: 90, amber: 120 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor'],
      bot_1: ['forager', 'raptor'],
    },
    camps: [
      { id: 'home_p0', name: 'Sunlit Great Nest', x: 380, y: 1580, ownerSlot: 0 },
      { id: 'wild_w', name: 'Mossy Hollow', x: 760, y: 1040, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'wild_s', name: 'Fern Clearing', x: 1220, y: 1560, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'wild_c', name: 'Riverbend Nest', x: 1420, y: 980, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'enemy_ne', name: 'Fernback Roost', x: 2320, y: 440, ownerSlot: 1 },
    ],
    waterPonds: [
      { x: 1120, y: 740, rx: 145, ry: 85 },
      { x: 1760, y: 1320, rx: 165, ry: 95 },
    ],
    extraResources: [
      { type: 'food', x: 1040, y: 1280, amount: 380 },
      { type: 'wood', x: 900, y: 1420, amount: 460 },
      { type: 'stone', x: 1420, y: 1240, amount: 400 },
      { type: 'food', x: 1840, y: 840, amount: 380 },
    ],
    aiProfile: {
      aggression: 0.4,
      attackDelay: 170,
      maxBotCamps: 2,
      maxArmy: 4,
      maxWorkers: 2,
      econMult: 0.6,
      allowBuildings: false,
      thinkInterval: 1.5,
    },
    objectives: [
      { id: 'train_raptors', type: 'trainUnit', unitType: 'raptor', target: 3, label: 'Hatch 3 Velociraptors [E]' },
      { id: 'own_nests', type: 'ownCamps', target: 3, label: 'Control 3 Nests across the meadow' },
    ],
    bonusObjective: {
      id: 'no_forager_loss',
      type: 'noUnitLost',
      unitType: 'forager',
      label: 'Bonus: Complete without losing a Forager',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Scout Report: Gather Food & Wood, hatch 3 Raptors, and claim 3 Nests to secure the meadow.',
      },
      {
        id: 'second_nest',
        trigger: 'ownCamps',
        count: 2,
        text: 'Second Nest claimed! Extra Amber (+50) and Food (+60) recovered from the wild cache.',
        reward: { food: 60, amber: 50 },
      },
      {
        id: 'first_contact',
        trigger: 'firstContact',
        text: 'Fernback Tribe spotted! Group your Raptors with Space and focus down stray scouts.',
      },
    ],
    attackWaves: [],
  },
  {
    id: 'stage-2',
    stage: 2,
    title: 'The Horned Bastion',
    subtitle: 'Amber Canyon',
    biomeId: 'canyon',
    seed: 2207,
    mapPos: { x: 33, y: 54 },
    parTime: 360,
    unlocksUnits: ['triceratops'],
    unlocksBuildings: ['enclosure'],
    allowedUnits: ['forager', 'raptor', 'triceratops'],
    allowedBuildings: ['enclosure'],
    briefing: {
      epigraph: '“Speed wins the skirmish; armor breaks the canyon.”',
      story:
        'Beyond the meadow rise the sun-baked cliffs of Amber Canyon, ruled by the ruthless Talon Clan. Unshielded raiders shatter against their relentless ambushes.',
      tactic:
        `Construct a Herbivore Enclosure [Z] and hatch armored Triceratops [R] — their shield aura cuts incoming damage on nearby Raptors by ${UNIT_TYPES.triceratops.raptorDamageReduction * 100}%.`,
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Talon Clan', color: '#ea580c', isBot: true },
    ],
    startingResources: { food: 250, wood: 220, stone: 150, amber: 150 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor', 'raptor'],
      bot_1: ['forager', 'raptor', 'raptor'],
    },
    camps: [
      { id: 'home_p0', name: 'Sandstone Great Nest', x: 360, y: 1580, ownerSlot: 0 },
      { id: 'wild_sw', name: 'Ochre Pass', x: 960, y: 1460, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'wild_c', name: 'Canyon Oasis', x: 1400, y: 1000, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'wild_nw', name: 'Red Mesa', x: 760, y: 540, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'wild_se', name: 'Dusty Crossing', x: 1940, y: 1460, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'enemy_home', name: 'Talon Stronghold', x: 2420, y: 420, ownerSlot: 1 },
    ],
    waterPonds: [
      { x: 1120, y: 1020, rx: 140, ry: 95 },
      { x: 1700, y: 980, rx: 140, ry: 95 },
    ],
    extraResources: [
      { type: 'stone', x: 860, y: 1220, amount: 460 },
      { type: 'wood', x: 1220, y: 1560, amount: 480 },
      { type: 'food', x: 1400, y: 740, amount: 400 },
      { type: 'stone', x: 1740, y: 660, amount: 460 },
    ],
    aiProfile: {
      aggression: 0.6,
      attackDelay: 155,
      maxBotCamps: 3,
      maxArmy: 6,
      maxWorkers: 2,
      econMult: 0.72,
      allowBuildings: false,
      thinkInterval: 1.25,
    },
    objectives: [
      { id: 'build_enc', type: 'buildStructure', buildingType: 'enclosure', target: 1, label: 'Build a Herbivore Enclosure [Z]' },
      { id: 'train_trike', type: 'trainUnit', unitType: 'triceratops', target: 2, label: 'Train 2 Triceratops [R]' },
      { id: 'take_stronghold', type: 'captureCamp', campId: 'enemy_home', label: 'Capture Talon Stronghold' },
    ],
    bonusObjective: {
      id: 'secure_oasis',
      type: 'captureCamp',
      campId: 'wild_c',
      label: 'Bonus: Control Canyon Oasis when you win',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Advisor: Build a Herbivore Enclosure [Z] first, hatch 2 Triceratops [R], then push northeast into Talon Stronghold!',
      },
      {
        id: 'enclosure_done',
        trigger: 'buildStructure',
        buildingType: 'enclosure',
        text: 'Herbivore Enclosure ready! +60 Food delivered — hatch Triceratops [R] to shield your Raptors.',
        reward: { food: 60 },
      },
    ],
    attackWaves: [
      {
        id: 'canyon_raid_1',
        at: 105,
        factionId: 'bot_1',
        spawnCampId: 'enemy_home',
        targetCampId: 'home_p0',
        units: ['raptor', 'raptor'],
        hardExtra: ['raptor'],
        announce: 'Talon Clan raiding party spotted heading for your Great Nest!',
      },
    ],
  },
  {
    id: 'stage-3',
    stage: 3,
    title: 'Wings Over the Marsh',
    subtitle: 'Sunken Lagoon',
    biomeId: 'lagoon',
    seed: 3319,
    mapPos: { x: 49, y: 74 },
    parTime: 390,
    unlocksUnits: ['pteranodon'],
    unlocksBuildings: ['roost'],
    allowedUnits: ['forager', 'raptor', 'triceratops', 'pteranodon'],
    allowedBuildings: ['enclosure', 'roost'],
    briefing: {
      epigraph: '“Where the marsh swallows footsteps, the sky lies open.”',
      story:
        'Flooded lagoons split the eastern basin into narrow causeways shrouded in mist. Ground herds must wind along the shoreline while predators lurk beyond the water.',
      tactic:
        'Build a Sky Roost [X] to unleash flying Pteranodons [F]. Soar across lagoons to clear the Fog of War and flank enemy Nests.',
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Marsh Stalkers', color: '#0d9488', isBot: true },
    ],
    startingResources: { food: 260, wood: 240, stone: 160, amber: 170 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor', 'triceratops'],
      bot_1: ['forager', 'raptor', 'raptor'],
    },
    camps: [
      { id: 'home_p0', name: 'Reedbed Great Nest', x: 350, y: 1580, ownerSlot: 0 },
      { id: 'isle_nw', name: 'Mist Island', x: 520, y: 460, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'isle_w', name: 'Cypress Bridge', x: 1040, y: 1020, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'isle_s', name: 'Tidal Shoal', x: 1480, y: 1620, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'isle_n', name: 'Heron Ridge', x: 1500, y: 420, ownerSlot: null, feralGuards: ['pteranodon'] },
      { id: 'isle_e', name: 'Sunken Arch', x: 2260, y: 1480, ownerSlot: null, feralGuards: ['raptor', 'triceratops'] },
      { id: 'enemy_ne', name: 'Stalker Citadel', x: 2420, y: 440, ownerSlot: 1 },
    ],
    waterPonds: [
      { x: 760, y: 1260, rx: 185, ry: 120 },
      { x: 1020, y: 640, rx: 195, ry: 120 },
      { x: 1840, y: 1040, rx: 210, ry: 135 },
      { x: 1980, y: 540, rx: 140, ry: 90 },
    ],
    extraResources: [
      { type: 'wood', x: 720, y: 1640, amount: 520 },
      { type: 'stone', x: 1120, y: 1380, amount: 460 },
      { type: 'food', x: 1440, y: 1020, amount: 440 },
      { type: 'wood', x: 1920, y: 1580, amount: 500 },
    ],
    aiProfile: {
      aggression: 0.62,
      attackDelay: 160,
      maxBotCamps: 3,
      maxArmy: 7,
      maxWorkers: 2,
      econMult: 0.78,
      allowBuildings: true,
      allowedBuildings: ['enclosure', 'roost'],
      thinkInterval: 1.2,
    },
    objectives: [
      { id: 'build_roost', type: 'buildStructure', buildingType: 'roost', target: 1, label: 'Build a Sky Roost [X]' },
      { id: 'train_ptera', type: 'trainUnit', unitType: 'pteranodon', target: 2, label: 'Train 2 Pteranodons [F]' },
      { id: 'own_nests', type: 'ownCamps', target: 5, label: 'Control 5 of 7 Lagoon Nests' },
    ],
    bonusObjective: {
      id: 'all_lagoon_nests',
      type: 'ownCamps',
      target: 7,
      label: 'Bonus: Continue to control all 7 Nests',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Scout Report: Wide lagoons block ground marches. Build a Sky Roost [X] to fly Pteranodons across the water!',
      },
      {
        id: 'roost_done',
        trigger: 'buildStructure',
        buildingType: 'roost',
        text: 'Sky Roost completed! +80 Amber salvaged from the cliffside nest.',
        reward: { amber: 80 },
      },
      {
        id: 'first_contact',
        trigger: 'firstContact',
        text: 'Marsh Stalkers engaged! Use Pteranodons to harass their flank while ground troops cross the bridges.',
      },
    ],
    attackWaves: [],
  },
  {
    id: 'stage-4',
    stage: 4,
    title: 'Siege of Redrock Pass',
    subtitle: 'Volcanic Highlands',
    biomeId: 'highlands',
    seed: 4412,
    mapPos: { x: 64, y: 42 },
    parTime: 450,
    unlocksUnits: [],
    unlocksBuildings: [],
    allowedUnits: ['forager', 'raptor', 'triceratops', 'pteranodon'],
    allowedBuildings: ['enclosure', 'roost'],
    briefing: {
      epigraph: '“Hold the basalt gates until the horn sounds at dawn.”',
      story:
        'Two highland warbands descend upon your southern stronghold from opposite passes. Survive three escalating siege waves, then drive north and break their camps.',
      tactic:
        'Track the Wave Countdown and red pings on the Valley Map. Anchor both passes with Triceratops on Hold Position [N]!',
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Redrock Raiders', color: '#dc2626', isBot: true },
      { id: 'bot_2', name: 'Ashclaw Pack', color: '#ea580c', isBot: true },
    ],
    startingResources: { food: 300, wood: 260, stone: 190, amber: 200 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor', 'raptor', 'triceratops', 'triceratops'],
      bot_1: ['forager', 'raptor', 'raptor'],
      bot_2: ['forager', 'raptor', 'raptor'],
    },
    startingBuildings: [{ factionId: 'p0', type: 'enclosure', dx: 135, dy: 20 }],
    camps: [
      { id: 'home_p0', name: 'Redrock Bastion', x: 1400, y: 1640, ownerSlot: 0 },
      { id: 'pass_w', name: 'West Choke Nest', x: 760, y: 1120, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'pass_e', name: 'East Choke Nest', x: 2040, y: 1120, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'ridge_c', name: 'Basalt Watch', x: 1400, y: 920, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'enemy_nw', name: 'Redrock Warcamp', x: 460, y: 420, ownerSlot: 1 },
      { id: 'enemy_ne', name: 'Ashclaw Outpost', x: 2340, y: 420, ownerSlot: 2 },
    ],
    waterPonds: [
      { x: 1060, y: 1260, rx: 145, ry: 95 },
      { x: 1740, y: 1260, rx: 145, ry: 95 },
    ],
    extraResources: [
      { type: 'food', x: 1160, y: 1660, amount: 450 },
      { type: 'wood', x: 1660, y: 1660, amount: 520 },
      { type: 'stone', x: 1400, y: 1380, amount: 480 },
      { type: 'food', x: 1400, y: 660, amount: 420 },
    ],
    aiProfile: {
      aggression: 0.7,
      attackDelay: 200,
      maxBotCamps: 2,
      maxArmy: 6,
      maxWorkers: 2,
      econMult: 0.72,
      allowBuildings: true,
      allowedBuildings: ['enclosure', 'roost'],
      thinkInterval: 1.2,
    },
    objectives: [
      { id: 'hold_pass', type: 'surviveSeconds', target: 180, label: 'Defend Redrock Bastion for 3:00' },
      { id: 'take_nw', type: 'captureCamp', campId: 'enemy_nw', label: 'Capture Redrock Warcamp (NW)' },
      { id: 'take_ne', type: 'captureCamp', campId: 'enemy_ne', label: 'Capture Ashclaw Outpost (NE)' },
    ],
    bonusObjective: {
      id: 'nest_hp_75',
      type: 'homeNestMinHp',
      ratio: 0.75,
      label: 'Bonus: Keep Redrock Bastion at 75% HP or higher',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Siege Alert: Hold Redrock Bastion for 3 minutes! Watch the Valley Map for red wave pings.',
      },
      {
        id: 'reinforcements',
        trigger: 'time',
        at: 180,
        text: 'Holdout complete! Allied reinforcements (2 Raptors, 2 Triceratops) have arrived — counterattack now!',
        spawnUnits: ['raptor', 'raptor', 'triceratops', 'triceratops'],
      },
    ],
    attackWaves: [
      {
        id: 'wave_1',
        at: 55,
        factionId: 'bot_1',
        spawnCampId: 'enemy_nw',
        targetCampId: 'home_p0',
        units: ['raptor', 'raptor'],
        hardExtra: ['raptor', 'triceratops'],
        announce: 'Wave 1 incoming from the Northwest! Redrock Raiders are charging!',
      },
      {
        id: 'wave_2',
        at: 115,
        factionId: 'bot_2',
        spawnCampId: 'enemy_ne',
        targetCampId: 'home_p0',
        units: ['raptor', 'raptor', 'triceratops'],
        hardExtra: ['raptor', 'pteranodon'],
        announce: 'Wave 2 incoming from the Northeast! Ashclaw Pack advancing!',
      },
      {
        id: 'wave_3',
        at: 168,
        factionId: 'bot_1',
        spawnCampId: 'enemy_nw',
        targetCampId: 'home_p0',
        units: ['triceratops', 'raptor', 'raptor'],
        hardExtra: ['triceratops', 'raptor', 'pteranodon'],
        announce: 'Final Siege Wave incoming! Hold the line until reinforcements arrive!',
      },
    ],
  },
  {
    id: 'stage-5',
    stage: 5,
    title: 'Awakening the Tyrant',
    subtitle: 'Obsidian Caldera',
    biomeId: 'caldera',
    seed: 5521,
    mapPos: { x: 77, y: 66 },
    parTime: 480,
    unlocksUnits: ['trex'],
    unlocksBuildings: ['arena'],
    allowedUnits: ['forager', 'raptor', 'triceratops', 'pteranodon', 'trex'],
    allowedBuildings: ['enclosure', 'roost', 'arena'],
    briefing: {
      epigraph: '“When the crater trembles, only a tyrant answers.”',
      story:
        'Deep within the smoldering Obsidian Caldera rules the Sovereign Clan and their ancient Alpha T-Rex. Only a rival apex titan can topple their throne.',
      tactic:
        'Mine Stone & Amber around the crater rim, raise an Apex Arena [C], hatch your own T-Rex [T], and crush the Sovereign.',
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Obsidian Sovereign', color: '#9333ea', isBot: true },
    ],
    startingResources: { food: 300, wood: 260, stone: 240, amber: 210 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor', 'raptor', 'triceratops', 'triceratops'],
      bot_1: ['forager', 'raptor', 'triceratops', 'trex'],
    },
    startingBuildings: [{ factionId: 'p0', type: 'enclosure', dx: -135, dy: 20 }],
    camps: [
      { id: 'home_p0', name: 'Basalt Foothold', x: 380, y: 1580, ownerSlot: 0 },
      { id: 'rim_nw', name: 'Ash Ridge', x: 560, y: 560, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'rim_se', name: 'Cinder Flats', x: 2140, y: 1520, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'center_caldera', name: 'Amber Crater', x: 1400, y: 1000, ownerSlot: null, feralGuards: ['triceratops', 'raptor'] },
      { id: 'guard_n', name: 'Obsidian Gate', x: 1740, y: 620, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'enemy_home', name: 'Sovereign Throne', x: 2400, y: 420, ownerSlot: 1 },
    ],
    waterPonds: [
      { x: 1020, y: 920, rx: 135, ry: 90 },
      { x: 1780, y: 1120, rx: 135, ry: 90 },
    ],
    extraResources: [
      { type: 'stone', x: 960, y: 1500, amount: 550 },
      { type: 'stone', x: 1400, y: 1260, amount: 550 },
      { type: 'wood', x: 920, y: 660, amount: 520 },
      { type: 'food', x: 1400, y: 740, amount: 480 },
    ],
    aiProfile: {
      aggression: 0.65,
      attackDelay: 210,
      maxBotCamps: 3,
      maxArmy: 6,
      maxWorkers: 2,
      econMult: 0.72,
      allowBuildings: true,
      allowedBuildings: ['enclosure'],
      guardHomeTypes: ['trex'],
      thinkInterval: 1.25,
    },
    objectives: [
      { id: 'build_apex', type: 'buildStructure', buildingType: 'arena', target: 1, label: 'Build an Apex Arena [C]' },
      { id: 'train_trex', type: 'trainUnit', unitType: 'trex', target: 1, label: 'Hatch a T-Rex [T]' },
      { id: 'defeat_boss', type: 'defeatFaction', factionId: 'bot_1', label: 'Claim all Obsidian Sovereign Nests' },
    ],
    bonusObjective: {
      id: 'no_trex_loss',
      type: 'noUnitLost',
      unitType: 'trex',
      label: 'Bonus: Win with zero T-Rex losses',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Warning: An Alpha T-Rex guards the Sovereign Throne. Build an Apex Arena [C] and hatch your own T-Rex [T] first!',
      },
      {
        id: 'arena_done',
        trigger: 'buildStructure',
        buildingType: 'arena',
        text: 'Apex Arena complete! +100 Food & +90 Amber stockpiled — hatch your T-Rex [T] now!',
        reward: { food: 100, amber: 90 },
      },
      {
        id: 'trex_hatched',
        trigger: 'trainUnit',
        unitType: 'trex',
        text: 'Your T-Rex has hatched! +120 Amber rallied from the clan — lead the final assault!',
        reward: { amber: 120 },
      },
    ],
    attackWaves: [
      {
        id: 'caldera_patrol',
        at: 135,
        factionId: 'bot_1',
        spawnCampId: 'enemy_home',
        targetCampId: 'home_p0',
        units: ['raptor', 'raptor', 'triceratops'],
        hardExtra: ['pteranodon', 'raptor'],
        announce: 'Obsidian Sovereign patrol marching down from the caldera rim!',
      },
    ],
  },
  {
    id: 'stage-6',
    stage: 6,
    title: 'Crown of the Primordial Valley',
    subtitle: 'Grand Pangea',
    biomeId: 'pangea',
    seed: 6601,
    mapPos: { x: 86, y: 28 },
    parTime: 570,
    unlocksUnits: [],
    unlocksBuildings: [],
    allowedUnits: ['forager', 'raptor', 'triceratops', 'pteranodon', 'trex'],
    allowedBuildings: ['enclosure', 'roost', 'arena'],
    briefing: {
      epigraph: '“Four banners enter Grand Pangea. One clan claims the age.”',
      story:
        'Three veteran clans converge on the heart of Grand Pangea for final dominion. Every structure and prehistoric beast is now yours to command.',
      tactic:
        'Expand fast, pair Triceratops shields with Raptors, Pteranodons & T-Rexes, and hold 8 of 10 Nests (80%) for 15 seconds.',
    },
    factions: [
      { id: 'p0', name: 'Your Clan', color: '#2563eb', isBot: false },
      { id: 'bot_1', name: 'Rex-Chief', color: '#dc2626', isBot: true },
      { id: 'bot_2', name: 'Talon Clan', color: '#ea580c', isBot: true },
      { id: 'bot_3', name: 'Ironhorn Clan', color: '#0d9488', isBot: true },
    ],
    startingResources: { food: 300, wood: 260, stone: 200, amber: 200 },
    startingUnits: {
      p0: ['forager', 'forager', 'raptor', 'raptor', 'raptor', 'triceratops'],
      bot_1: ['forager', 'raptor'],
      bot_2: ['forager', 'raptor'],
      bot_3: ['forager', 'raptor'],
    },
    startingBuildings: [{ factionId: 'p0', type: 'enclosure', dx: -135, dy: 20 }],
    camps: [
      { id: 'camp_0', name: 'Sunlit Great Nest', x: 340, y: 310, ownerSlot: 0 },
      { id: 'camp_1', name: 'Redrock Great Nest', x: 2460, y: 310, ownerSlot: 1 },
      { id: 'camp_2', name: 'Amber Great Nest', x: 340, y: 1690, ownerSlot: 2 },
      { id: 'camp_3', name: 'Fern Great Nest', x: 2460, y: 1690, ownerSlot: 3 },
      { id: 'camp_4', name: 'Highland Overlook', x: 1400, y: 290, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'camp_5', name: 'Sunken Clearing', x: 1400, y: 1710, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'camp_6', name: 'Cycad Crossing', x: 640, y: 1000, ownerSlot: null, feralGuards: ['raptor'] },
      { id: 'camp_7', name: 'Boulder Basin', x: 2160, y: 1000, ownerSlot: null, feralGuards: ['raptor', 'raptor'] },
      { id: 'camp_8', name: 'Primordial Heart', x: 1120, y: 1000, ownerSlot: null, feralGuards: ['triceratops', 'raptor'] },
      { id: 'camp_9', name: 'Volcanic Ridge', x: 1680, y: 1000, ownerSlot: null, feralGuards: ['triceratops', 'raptor'] },
    ],
    waterPonds: [
      { x: 1050, y: 560, rx: 145, ry: 85 },
      { x: 1750, y: 1440, rx: 155, ry: 90 },
      { x: 1400, y: 1000, rx: 105, ry: 72 },
    ],
    extraResources: [
      { type: 'food', x: 950, y: 360, amount: 420 },
      { type: 'wood', x: 1850, y: 360, amount: 500 },
      { type: 'stone', x: 960, y: 1580, amount: 480 },
      { type: 'stone', x: 1860, y: 1580, amount: 480 },
      { type: 'food', x: 1400, y: 680, amount: 440 },
      { type: 'wood', x: 1400, y: 1320, amount: 500 },
    ],
    aiProfile: {
      aggression: 0.7,
      attackDelay: 55,
      maxBotCamps: 4,
      maxArmy: 10,
      maxWorkers: 3,
      econMult: 0.9,
      allowBuildings: true,
      allowedBuildings: ['enclosure', 'roost', 'arena'],
      thinkInterval: 1.25,
    },
    objectives: [
      { id: 'domination', type: 'domination', label: 'Hold 8 of 10 Nests (80%) for 15s or eliminate all rivals' },
    ],
    bonusObjective: {
      id: 'early_conquest',
      type: 'captureBefore',
      count: 3,
      seconds: 360,
      label: 'Bonus: Capture 3 Nests before 6:00',
    },
    events: [
      {
        id: 'intro',
        trigger: 'time',
        at: 2,
        text: 'Grand Finale: Three rival clans vie for Grand Pangea. Seize 8 Nests to claim the Primordial Crown!',
      },
      {
        id: 'coalition',
        trigger: 'ownCamps',
        count: 6,
        text: 'You hold 6 Nests! Rival clans are rallying a coalition — fortify your perimeter!',
      },
    ],
    attackWaves: [],
  },
]

export function getMissionById(id) {
  return CAMPAIGN_MISSIONS.find((m) => m.id === id) || CAMPAIGN_MISSIONS[0]
}

export function getNextMission(id) {
  const idx = CAMPAIGN_MISSIONS.findIndex((m) => m.id === id)
  return idx >= 0 && idx + 1 < CAMPAIGN_MISSIONS.length ? CAMPAIGN_MISSIONS[idx + 1] : null
}

export function loadCampaignProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new SyntaxError('Invalid campaign record')
    for (const mission of CAMPAIGN_MISSIONS) {
      const record = parsed[mission.id]
      if (!record?.completed) continue
      // Older records stored a star count and fastest time but no individual medals.
      record.parMet ??= record.bestTime != null && record.bestTime <= mission.parTime
      record.bonusMet ??= record.stars === 3 || (record.stars === 2 && !record.parMet)
    }
    return parsed
  } catch (error) {
    console.error('Cannot load campaign progress:', error)
    return {}
  }
}

export function saveMissionResult(missionId, { time, bonusMet, parTime, difficulty = 'standard' }) {
  const progress = loadCampaignProgress()
  const prev = progress[missionId] || {}
  const stars = 1 + (bonusMet ? 1 : 0) + (time <= parTime ? 1 : 0)
  const bestTime = prev.bestTime != null ? Math.min(prev.bestTime, time) : time
  const earnedBonus = Boolean(prev.bonusMet || bonusMet)
  const earnedPar = Boolean(prev.parMet || time <= parTime)
  const bestStars = 1 + Number(earnedBonus) + Number(earnedPar)
  progress[missionId] = {
    completed: true,
    bestTime,
    stars: bestStars,
    bonusMet: earnedBonus,
    parMet: earnedPar,
    hardCleared: Boolean(prev.hardCleared || difficulty === 'hard'),
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch (error) {
    console.error('Cannot save campaign progress:', error)
    return { stars, bestStars, bestTime, progress, saved: false }
  }
  return { stars, bestStars, bestTime, progress, saved: true }
}

export function isMissionUnlocked(mission, progress) {
  if (mission.stage <= 1) return true
  const prevMission = CAMPAIGN_MISSIONS.find((m) => m.stage === mission.stage - 1)
  return prevMission ? Boolean(progress[prevMission.id]?.completed) : true
}

// Returns a Set of unit types unlocked via campaign progression (for Field Guide / Dinosaur Study badges)
export function getCampaignUnlockedUnits(progress = loadCampaignProgress()) {
  const unlocked = new Set()
  for (const m of CAMPAIGN_MISSIONS) {
    if (isMissionUnlocked(m, progress) || progress[m.id]?.completed) {
      for (const u of m.unlocksUnits || []) unlocked.add(u)
    }
  }
  return unlocked
}

// Returns the stage number where a unit or building unlocks in Campaign
export function getUnlockStageForUnit(unitType) {
  const m = CAMPAIGN_MISSIONS.find((s) => (s.allowedUnits || []).includes(unitType))
  return m ? m.stage : 1
}

export function getUnlockStageForBuilding(buildingType) {
  const m = CAMPAIGN_MISSIONS.find((s) => (s.allowedBuildings || []).includes(buildingType))
  return m ? m.stage : 1
}
