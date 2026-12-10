export const WORLD_WIDTH = 2800
export const WORLD_HEIGHT = 2000

export const CAMP_CAPTURE_RADIUS = 115
export const CAMP_BASE_RADIUS = 46
export const CAMP_VISION_RADIUS = 420
export const CAMP_MAX_HP = 500
export const CAMP_CAPTURE_TIME = 4.0 // seconds to capture an uncontested camp
export const DOMINATION_THRESHOLD = 0.8 // 80% of 10 camps = 8 camps
export const DOMINATION_COUNTDOWN_SECONDS = 15.0

export const STARTING_AMBER = 150
export const STARTING_MEAT = 110
export const AMBER_PER_CAMP_PER_SEC = 6.0
export const MEAT_PER_CAMP_PER_SEC = 4.5
export const BASE_AMBER_TRICKLE = 1.5
export const BASE_MEAT_TRICKLE = 1.2
export const BASE_SUPPLY_CAP = 10
export const SUPPLY_PER_CAMP = 4
export const MAX_UNITS_PER_FACTION = 34
export const MAX_QUEUE_LENGTH = 5

export const WILD_FACTION_ID = 'wild'
export const WILD_COLOR = '#8a6b44'

// Classic Age of Empires II-inspired banner colors that stand out vividly in daylight
export const NEON_COLORS = [
  { id: 'cobalt', name: 'Royal Blue', hex: '#2563eb', light: '#60a5fa' },
  { id: 'crimson', name: 'Crimson Banner', hex: '#dc2626', light: '#f87171' },
  { id: 'gold', name: 'Imperial Gold', hex: '#d97706', light: '#fbbf24' },
  { id: 'teal', name: 'Jade Clan', hex: '#0d9488', light: '#2dd4bf' },
  { id: 'purple', name: 'Tyrant Purple', hex: '#7c3aed', light: '#a78bfa' },
  { id: 'ochre', name: 'Sunburst Orange', hex: '#ea580c', light: '#fb923c' },
]

export const BOT_NAMES = ['Rex-Chief', 'Talon Clan', 'Ironhorn AI', 'Apex Brood']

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

export const UNIT_TYPES = {
  raptor: {
    id: 'raptor',
    name: 'Velociraptor',
    shortName: 'Raptor',
    hotkey: 'Q',
    cost: 35,
    meatCost: 20,
    hatchTime: 2.2,
    maxHp: 90,
    armor: 1,
    speed: 175,
    damage: 14,
    attackCooldown: 0.58,
    attackRange: 30,
    aggroRange: 210,
    visionRadius: 310,
    radius: 15,
    role: 'Swift Pack Hunter',
  },
  trike: {
    id: 'trike',
    name: 'Triceratops',
    shortName: 'Trike',
    hotkey: 'W',
    cost: 70,
    meatCost: 45,
    hatchTime: 3.6,
    maxHp: 280,
    armor: 4,
    speed: 108,
    damage: 21,
    attackCooldown: 0.95,
    attackRange: 34,
    aggroRange: 195,
    visionRadius: 290,
    radius: 21,
    shieldRadius: 96,
    raptorDamageReduction: 0.3,
    role: 'Armored Tank • Shields Raptors',
  },
  trex: {
    id: 'trex',
    name: 'T-Rex',
    shortName: 'T-Rex',
    hotkey: 'E',
    cost: 150,
    meatCost: 95,
    hatchTime: 5.2,
    maxHp: 480,
    armor: 3,
    speed: 92,
    damage: 46,
    attackCooldown: 1.28,
    attackRange: 44,
    aggroRange: 230,
    visionRadius: 345,
    radius: 28,
    stompRadius: 88,
    stompDamageRatio: 0.5,
    role: 'Apex Predator • Area Stomp',
  },
}

export const UNIT_LIST = [UNIT_TYPES.raptor, UNIT_TYPES.trike, UNIT_TYPES.trex]

// 10 Dinosaur Camps (Great Nests): 4 corner starting camps (0..3) + 6 neutral camps with wild guards (4..9)
export const CAMP_LAYOUT = [
  { id: 0, name: 'Sunlit Great Nest', x: 340, y: 310, cornerSlot: 0, feralGuards: [] },
  { id: 1, name: 'Highland Great Nest', x: 2460, y: 310, cornerSlot: 1, feralGuards: [] },
  { id: 2, name: 'Fernwood Great Nest', x: 340, y: 1690, cornerSlot: 2, feralGuards: [] },
  { id: 3, name: 'Stonewall Great Nest', x: 2460, y: 1690, cornerSlot: 3, feralGuards: [] },
  { id: 4, name: 'Amber Meadow Nest', x: 1400, y: 320, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 5, name: 'Sunken Marsh Nest', x: 1400, y: 1680, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 6, name: 'Raptor Glen Nest', x: 670, y: 1000, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 7, name: 'Redrock Canyon Nest', x: 2130, y: 1000, cornerSlot: null, feralGuards: ['raptor', 'raptor'] },
  { id: 8, name: 'Tyrant Ridge Nest', x: 1210, y: 860, cornerSlot: null, feralGuards: ['trike', 'raptor'] },
  { id: 9, name: 'Primordial Basin Nest', x: 1590, y: 1140, cornerSlot: null, feralGuards: ['trike', 'raptor'] },
]

