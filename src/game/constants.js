export const WORLD_WIDTH = 2800
export const WORLD_HEIGHT = 2000

export const CAMP_CAPTURE_RADIUS = 115
export const CAMP_BASE_RADIUS = 46
export const CAMP_VISION_RADIUS = 430
export const CAMP_MAX_HP = 500
export const CAMP_CAPTURE_TIME = 4.0
export const DOMINATION_THRESHOLD = 0.8
export const DOMINATION_COUNTDOWN_SECONDS = 15.0

export const STARTING_FOOD = 150
export const STARTING_WOOD = 120
export const STARTING_STONE = 80
export const STARTING_AMBER = 80

export const AMBER_PER_CAMP_PER_SEC = 5.0
export const BASE_AMBER_TRICKLE = 1.2
export const BASE_SUPPLY_CAP = 12
export const SUPPLY_PER_CAMP = 4
export const SUPPLY_PER_BUILDING = 2
export const MAX_UNITS_PER_FACTION = 40
export const MAX_QUEUE_LENGTH = 5

export const WILD_FACTION_ID = 'wild'
export const WILD_COLOR = '#8a6b44'

// Classic Age of Empires II heraldic banner colors
export const NEON_COLORS = [
  { id: 'cobalt', name: 'Royal Blue', hex: '#2563eb', light: '#60a5fa' },
  { id: 'crimson', name: 'Crimson Banner', hex: '#dc2626', light: '#f87171' },
  { id: 'gold', name: 'Imperial Gold', hex: '#d97706', light: '#fbbf24' },
  { id: 'teal', name: 'Jade Clan', hex: '#0d9488', light: '#2dd4bf' },
  { id: 'purple', name: 'Tyrant Purple', hex: '#7c3aed', light: '#a78bfa' },
  { id: 'ochre', name: 'Sunburst Orange', hex: '#ea580c', light: '#fb923c' },
]

export const BOT_NAMES = ['Rex-Chief', 'Talon Clan', 'Ironhorn AI', 'Apex Brood']

export function assignBannerColors(factions) {
  const used = new Set()
  return factions.map((faction) => {
    const color = faction.color && !used.has(faction.color)
      ? faction.color : NEON_COLORS.find(({ hex }) => !used.has(hex)).hex
    used.add(color)
    return { ...faction, color }
  })
}

export const EPOCHS = [
  { minCamps: 0, name: 'Triassic Dawn' },
  { minCamps: 3, name: 'Jurassic Age' },
  { minCamps: 5, name: 'Cretaceous Rise' },
  { minCamps: 8, name: 'Apex Dominion' },
]

export function getEpochForCamps(campCount) {
  let current = EPOCHS[0].name
  for (const e of EPOCHS) {
    if (campCount >= e.minCamps) current = e.name
  }
  return current
}

// Water ponds shared between terrain rendering and ground-unit obstacle collision (Pteranodon flies over!)
export const WATER_PONDS = [
  { x: 1400, y: 1000, rx: 135, ry: 70 },
  { x: 960, y: 470, rx: 95, ry: 52 },
  { x: 1840, y: 1520, rx: 100, ry: 54 },
  { x: 930, y: 1510, rx: 90, ry: 48 },
  { x: 1860, y: 485, rx: 84, ry: 46 },
  { x: 255, y: 1000, rx: 78, ry: 108 },
  { x: 2545, y: 1000, rx: 78, ry: 108 },
]

export const BUILDING_TYPES = {
  enclosure: {
    id: 'enclosure',
    name: 'Herbivore Enclosure',
    shortName: 'Enclosure',
    hotkey: 'Z',
    woodCost: 100,
    stoneCost: 50,
    amberCost: 0,
    buildTime: 6.0,
    maxHp: 420,
    radius: 40,
    visionRadius: 340,
    unlocksUnit: 'triceratops',
    description: 'Unlocks Triceratops (Armored Tank)',
  },
  roost: {
    id: 'roost',
    name: 'Sky Roost',
    shortName: 'Sky Roost',
    hotkey: 'X',
    woodCost: 120,
    stoneCost: 80,
    amberCost: 0,
    buildTime: 7.0,
    maxHp: 380,
    radius: 38,
    visionRadius: 420,
    unlocksUnit: 'pteranodon',
    description: 'Unlocks Pteranodon (Flying Scout & Raider)',
  },
  arena: {
    id: 'arena',
    name: 'Apex Arena',
    shortName: 'Apex Arena',
    hotkey: 'C',
    woodCost: 180,
    stoneCost: 150,
    amberCost: 50,
    buildTime: 9.0,
    maxHp: 600,
    radius: 46,
    visionRadius: 380,
    unlocksUnit: 'trex',
    description: 'Unlocks T-Rex (Apex Predator)',
  },
}

export const BUILDING_LIST = [
  BUILDING_TYPES.enclosure,
  BUILDING_TYPES.roost,
  BUILDING_TYPES.arena,
]

export const UNIT_TYPES = {
  forager: {
    id: 'forager',
    name: 'Forager (Compy)',
    shortName: 'Forager',
    hotkey: 'Q',
    foodCost: 35,
    woodCost: 0,
    stoneCost: 0,
    amberCost: 0,
    hatchTime: 2.0,
    maxHp: 55,
    armor: 0,
    speed: 148,
    damage: 5,
    attackCooldown: 0.9,
    attackRange: 24,
    aggroRange: 90,
    visionRadius: 280,
    radius: 12,
    isWorker: true,
    isFlying: false,
    carryCapacity: 15,
    gatherRate: 7.5,
    requiresBuilding: null,
    roleTag: 'Worker',
    role: 'Gathers Food, Wood & Stone & Builds',
    strengths: 'Auto-harvests resources & constructs tech buildings',
  },
  raptor: {
    id: 'raptor',
    name: 'Velociraptor',
    shortName: 'Raptor',
    hotkey: 'E',
    foodCost: 45,
    woodCost: 10,
    stoneCost: 0,
    amberCost: 15,
    hatchTime: 2.4,
    maxHp: 95,
    armor: 1,
    speed: 185,
    damage: 15,
    attackCooldown: 0.55,
    attackRange: 30,
    aggroRange: 215,
    visionRadius: 320,
    radius: 15,
    isWorker: false,
    isFlying: false,
    requiresBuilding: null,
    roleTag: 'Fast Raider',
    role: 'High Speed, Low Cost, Pack Hunter',
    strengths: 'Ideal for early camp rushes & flanking; shielded by Trikes',
  },
  triceratops: {
    id: 'triceratops',
    name: 'Triceratops',
    shortName: 'Trike',
    hotkey: 'R',
    foodCost: 75,
    woodCost: 25,
    stoneCost: 15,
    amberCost: 30,
    hatchTime: 3.8,
    maxHp: 290,
    armor: 4,
    speed: 108,
    damage: 22,
    attackCooldown: 0.95,
    attackRange: 35,
    aggroRange: 195,
    visionRadius: 295,
    radius: 21,
    isWorker: false,
    isFlying: false,
    shieldRadius: 96,
    raptorDamageReduction: 0.3,
    requiresBuilding: 'enclosure',
    roleTag: 'Armored Tank',
    role: 'High HP & Frontal Shield Aura',
    strengths: 'Absorbs heavy hits & reduces nearby Raptor damage by 30%',
  },
  pteranodon: {
    id: 'pteranodon',
    name: 'Pteranodon',
    shortName: 'Ptera',
    hotkey: 'F',
    foodCost: 65,
    woodCost: 45,
    stoneCost: 0,
    amberCost: 35,
    hatchTime: 3.4,
    maxHp: 135,
    armor: 1,
    speed: 228,
    damage: 19,
    attackCooldown: 0.72,
    attackRange: 52,
    aggroRange: 270,
    visionRadius: 520,
    radius: 18,
    isWorker: false,
    isFlying: true,
    requiresBuilding: 'roost',
    roleTag: 'Flying Scout & Striker',
    role: 'Ignores Terrain & Huge Vision',
    strengths: 'Glides over water & trees to reveal Fog of War & raid',
  },
  trex: {
    id: 'trex',
    name: 'T-Rex',
    shortName: 'T-Rex',
    hotkey: 'T',
    foodCost: 140,
    woodCost: 40,
    stoneCost: 40,
    amberCost: 90,
    hatchTime: 5.4,
    maxHp: 500,
    armor: 3,
    speed: 94,
    damage: 48,
    attackCooldown: 1.25,
    attackRange: 44,
    aggroRange: 235,
    visionRadius: 350,
    radius: 28,
    isWorker: false,
    isFlying: false,
    stompRadius: 92,
    stompDamageRatio: 0.5,
    requiresBuilding: 'arena',
    roleTag: 'Apex Siege Beast',
    role: 'Heavy Damage & Area Stomp',
    strengths: 'Shockwave AoE stomp crushes enemy packs & defends camps',
  },
}

export const UNIT_LIST = [
  UNIT_TYPES.forager,
  UNIT_TYPES.raptor,
  UNIT_TYPES.triceratops,
  UNIT_TYPES.pteranodon,
  UNIT_TYPES.trex,
]

// 10 Dinosaur Camps (Great Nests): 4 corner starting camps (0..3) + 6 neutral camps with feral guards (4..9)
export const CAMP_LAYOUT = [
  { id: 0, name: 'Sunlit Great Nest', x: 340, y: 310, cornerSlot: 0, feralGuards: [] },
  { id: 1, name: 'Highland Great Nest', x: 2460, y: 310, cornerSlot: 1, feralGuards: [] },
  { id: 2, name: 'Fernwood Great Nest', x: 340, y: 1690, cornerSlot: 2, feralGuards: [] },
  { id: 3, name: 'Stonewall Great Nest', x: 2460, y: 1690, cornerSlot: 3, feralGuards: [] },
  { id: 4, name: 'Amber Meadow Nest', x: 1400, y: 320, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 5, name: 'Sunken Marsh Nest', x: 1400, y: 1680, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 6, name: 'Raptor Glen Nest', x: 670, y: 1000, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 7, name: 'Redrock Canyon Nest', x: 2130, y: 1000, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 8, name: 'Tyrant Ridge Nest', x: 1210, y: 860, cornerSlot: null, feralGuards: ['triceratops', 'raptor'] },
  { id: 9, name: 'Primordial Basin Nest', x: 1590, y: 1140, cornerSlot: null, feralGuards: ['triceratops', 'raptor'] },
]

// Balanced starter + map resource nodes (Food: Berry Bushes/Carcasses, Wood: Prehistoric Trees, Stone: Rock Outcrops)
export function generateResourceNodes() {
  const nodes = []
  let id = 1
  const add = (type, x, y, amount) => {
    nodes.push({ id: `res_${id++}`, type, x, y, amount, maxAmount: amount, radius: type === 'wood' ? 24 : 22 })
  }

  // Starter cluster near each of the 4 corner Great Nests so every player can immediately gather Food, Wood & Stone
  const cornerOffsets = [
    { type: 'food', dx: 155, dy: -65, amt: 350 },
    { type: 'food', dx: 190, dy: -15, amt: 350 },
    { type: 'wood', dx: -45, dy: 165, amt: 450 },
    { type: 'wood', dx: 15, dy: 195, amt: 450 },
    { type: 'stone', dx: 165, dy: 140, amt: 400 },
  ]
  for (let s = 0; s < 4; s++) {
    const camp = CAMP_LAYOUT[s]
    const sx = camp.x < WORLD_WIDTH / 2 ? 1 : -1
    const sy = camp.y < WORLD_HEIGHT / 2 ? 1 : -1
    for (const o of cornerOffsets) {
      add(o.type, camp.x + o.dx * sx, camp.y + o.dy * sy, o.amt)
    }
  }

  // Mid-map contested rich resource clusters
  const midClusters = [
    ['food', 1120, 320, 400],
    ['food', 1680, 320, 400],
    ['food', 1120, 1680, 400],
    ['food', 1680, 1680, 400],
    ['wood', 640, 680, 500],
    ['wood', 2160, 680, 500],
    ['wood', 640, 1320, 500],
    ['wood', 2160, 1320, 500],
    ['wood', 1400, 620, 500],
    ['wood', 1400, 1380, 500],
    ['stone', 920, 990, 500],
    ['stone', 1880, 990, 500],
    ['stone', 1400, 175, 450],
    ['stone', 1400, 1825, 450],
  ]
  for (const [type, x, y, amt] of midClusters) {
    add(type, x, y, amt)
  }

  return nodes
}

