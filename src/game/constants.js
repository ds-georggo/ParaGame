export const WORLD_WIDTH = 1600
export const WORLD_HEIGHT = 1000

export const CAMP_CAPTURE_RADIUS = 88
export const CAMP_BASE_RADIUS = 32
export const CAMP_CAPTURE_TIME = 4.0 // seconds to capture an uncontested camp
export const DOMINATION_THRESHOLD = 0.8 // 80% of 10 camps = 8 camps
export const DOMINATION_COUNTDOWN_SECONDS = 15.0

export const STARTING_AMBER = 120
export const AMBER_PER_CAMP_PER_SEC = 6.0
export const BASE_AMBER_TRICKLE = 1.5
export const MAX_UNITS_PER_FACTION = 45

export const NEON_COLORS = [
  { id: 'cyan', name: 'Cyber Cyan', hex: '#00f5ff', glow: 'rgba(0, 245, 255, 0.55)' },
  { id: 'magenta', name: 'Volcanic Pink', hex: '#ff2e93', glow: 'rgba(255, 46, 147, 0.55)' },
  { id: 'lime', name: 'Venom Lime', hex: '#7cff00', glow: 'rgba(124, 255, 0, 0.55)' },
  { id: 'amber', name: 'Solar Amber', hex: '#ffb703', glow: 'rgba(255, 183, 3, 0.55)' },
  { id: 'violet', name: 'Nebula Violet', hex: '#b366ff', glow: 'rgba(179, 102, 255, 0.55)' },
  { id: 'orange', name: 'Magma Orange', hex: '#ff6b1a', glow: 'rgba(255, 107, 26, 0.55)' },
]

export const BOT_NAMES = ['Rex-Bot Alpha', 'Raptor-AI', 'Trike-Core', 'Apex-Mind']

export const UNIT_TYPES = {
  raptor: {
    id: 'raptor',
    name: 'Velociraptor',
    shortName: 'Raptor',
    hotkey: '1',
    cost: 35,
    maxHp: 85,
    speed: 155,
    damage: 13,
    attackCooldown: 0.58,
    attackRange: 28,
    aggroRange: 175,
    radius: 13,
    role: 'Fast Pack Hunter',
  },
  trike: {
    id: 'trike',
    name: 'Triceratops',
    shortName: 'Trike',
    hotkey: '2',
    cost: 75,
    maxHp: 270,
    speed: 92,
    damage: 19,
    attackCooldown: 0.95,
    attackRange: 32,
    aggroRange: 165,
    radius: 18,
    shieldRadius: 82,
    raptorDamageReduction: 0.3,
    role: 'Armored Tank • Shields Raptors',
  },
  trex: {
    id: 'trex',
    name: 'T-Rex',
    shortName: 'T-Rex',
    hotkey: '3',
    cost: 160,
    maxHp: 460,
    speed: 78,
    damage: 44,
    attackCooldown: 1.3,
    attackRange: 40,
    aggroRange: 190,
    radius: 24,
    stompRadius: 76,
    stompDamageRatio: 0.5,
    role: 'Apex Predator • Area Stomp',
  },
}

export const UNIT_LIST = [UNIT_TYPES.raptor, UNIT_TYPES.trike, UNIT_TYPES.trex]

// 10 Dinosaur Camps: 4 corner starting camps (0..3) + 6 neutral camps (4..9)
export const CAMP_LAYOUT = [
  { id: 0, name: 'Obsidian Nest', x: 175, y: 165, cornerSlot: 0 },
  { id: 1, name: 'Volcanic Ridge', x: 1425, y: 165, cornerSlot: 1 },
  { id: 2, name: 'Fern Hollow', x: 175, y: 835, cornerSlot: 2 },
  { id: 3, name: 'Basalt Spire', x: 1425, y: 835, cornerSlot: 3 },
  { id: 4, name: 'Amber Crater', x: 800, y: 165, cornerSlot: null },
  { id: 5, name: 'Sunken Caldera', x: 800, y: 835, cornerSlot: null },
  { id: 6, name: 'Raptor Basin', x: 395, y: 500, cornerSlot: null },
  { id: 7, name: 'Cinder Gorge', x: 1205, y: 500, cornerSlot: null },
  { id: 8, name: 'Tyrant Summit', x: 690, y: 425, cornerSlot: null },
  { id: 9, name: 'Primordial Heart', x: 910, y: 575, cornerSlot: null },
]
