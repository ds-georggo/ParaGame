import { CAMP_LAYOUT, WORLD_HEIGHT, WORLD_WIDTH } from './constants'

function mulberry32(seed) {
  let a = seed >>> 0
  return function rand() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Procedural prehistoric dark jungle & volcanic terrain baked once onto an offscreen canvas
export function createTerrainCanvas(seed = 1337) {
  const canvas = document.createElement('canvas')
  canvas.width = WORLD_WIDTH
  canvas.height = WORLD_HEIGHT
  const ctx = canvas.getContext('2d')
  const rand = mulberry32(seed)

  // Base prehistoric obsidian-jungle floor gradient
  const bg = ctx.createRadialGradient(
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    120,
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    WORLD_WIDTH * 0.72,
  )
  bg.addColorStop(0, '#18241d')
  bg.addColorStop(0.55, '#111a16')
  bg.addColorStop(1, '#0b0e11')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  // Biome patches: mossy jungle clearings & dark basalt plates
  for (let i = 0; i < 48; i++) {
    const x = rand() * WORLD_WIDTH
    const y = rand() * WORLD_HEIGHT
    const r = 70 + rand() * 170
    const isVolcanic = rand() < 0.36
    const grad = ctx.createRadialGradient(x, y, 8, x, y, r)
    if (isVolcanic) {
      grad.addColorStop(0, 'rgba(38, 22, 24, 0.42)')
      grad.addColorStop(1, 'rgba(38, 22, 24, 0)')
    } else {
      grad.addColorStop(0, 'rgba(22, 54, 38, 0.36)')
      grad.addColorStop(1, 'rgba(22, 54, 38, 0)')
    }
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Subtle tactical prehistoric grid / contour lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)'
  ctx.lineWidth = 1
  for (let x = 80; x < WORLD_WIDTH; x += 80) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, WORLD_HEIGHT)
    ctx.stroke()
  }
  for (let y = 80; y < WORLD_HEIGHT; y += 80) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(WORLD_WIDTH, y)
    ctx.stroke()
  }

  // Ancient dirt/ash trails connecting neighboring camps
  const trails = [
    [0, 4], [4, 1], [0, 6], [6, 2], [2, 5], [5, 3], [3, 7], [7, 1],
    [6, 8], [8, 4], [8, 9], [9, 5], [9, 7], [6, 9], [8, 7],
  ]
  ctx.save()
  ctx.lineCap = 'round'
  for (const [aIdx, bIdx] of trails) {
    const a = CAMP_LAYOUT[aIdx]
    const b = CAMP_LAYOUT[bIdx]
    const mx = (a.x + b.x) / 2 + (rand() - 0.5) * 44
    const my = (a.y + b.y) / 2 + (rand() - 0.5) * 44

    ctx.strokeStyle = 'rgba(92, 74, 52, 0.22)'
    ctx.lineWidth = 22
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(mx, my, b.x, b.y)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255, 180, 90, 0.05)'
    ctx.setLineDash([8, 14])
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(mx, my, b.x, b.y)
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.restore()

  // Volcanic lava fissures near edges & central caldera
  const fissures = [
    [{ x: 760, y: 480 }, { x: 800, y: 505 }, { x: 845, y: 515 }],
    [{ x: 520, y: 80 }, { x: 560, y: 112 }, { x: 605, y: 95 }],
    [{ x: 1020, y: 905 }, { x: 1065, y: 880 }, { x: 1110, y: 915 }],
    [{ x: 85, y: 440 }, { x: 120, y: 490 }, { x: 96, y: 550 }],
    [{ x: 1510, y: 455 }, { x: 1475, y: 510 }, { x: 1515, y: 565 }],
    [{ x: 560, y: 740 }, { x: 590, y: 770 }, { x: 635, y: 760 }],
    [{ x: 995, y: 265 }, { x: 1035, y: 295 }, { x: 1070, y: 270 }],
  ]
  for (const pts of fissures) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.shadowColor = '#ff4d00'
    ctx.shadowBlur = 18
    ctx.strokeStyle = 'rgba(255, 72, 0, 0.45)'
    ctx.lineWidth = 9
    ctx.beginPath()
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.stroke()

    ctx.shadowBlur = 0
    ctx.strokeStyle = 'rgba(255, 195, 70, 0.75)'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()
  }

  const isNearCamp = (x, y, margin = 108) =>
    CAMP_LAYOUT.some((c) => Math.hypot(c.x - x, c.y - y) < margin)

  // Basalt rock clusters
  for (let i = 0; i < 65; i++) {
    const x = 35 + rand() * (WORLD_WIDTH - 70)
    const y = 35 + rand() * (WORLD_HEIGHT - 70)
    if (isNearCamp(x, y, 115)) continue
    const size = 8 + rand() * 14
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rand() * Math.PI * 2)
    ctx.fillStyle = rand() > 0.4 ? '#20262b' : '#2a2224'
    ctx.beginPath()
    ctx.moveTo(-size, -size * 0.4)
    ctx.lineTo(-size * 0.2, -size * 0.9)
    ctx.lineTo(size * 0.9, -size * 0.3)
    ctx.lineTo(size * 0.6, size * 0.8)
    ctx.lineTo(-size * 0.7, size * 0.6)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }

  // Stylized prehistoric jungle ferns & palms (kept clear of camp rings)
  for (let i = 0; i < 95; i++) {
    const x = 28 + rand() * (WORLD_WIDTH - 56)
    const y = 28 + rand() * (WORLD_HEIGHT - 56)
    if (isNearCamp(x, y, 108)) continue
    const fronds = 5 + Math.floor(rand() * 4)
    const radius = 12 + rand() * 16
    const hueShift = rand() * 18
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)'
    ctx.beginPath()
    ctx.arc(3, 4, radius * 0.7, 0, Math.PI * 2)
    ctx.fill()
    for (let f = 0; f < fronds; f++) {
      const ang = (f / fronds) * Math.PI * 2 + rand() * 0.35
      ctx.save()
      ctx.rotate(ang)
      ctx.fillStyle = `hsl(${136 + hueShift}, 38%, ${16 + rand() * 8}%)`
      ctx.beginPath()
      ctx.ellipse(radius * 0.55, 0, radius * 0.55, radius * 0.19, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = '#2d5c3b'
    ctx.beginPath()
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Subtle ancient ribcage fossils for prehistoric flavor
  const fossils = [
    { x: 560, y: 295, rot: 0.4 },
    { x: 1055, y: 715, rot: -0.5 },
    { x: 315, y: 690, rot: 1.1 },
    { x: 1290, y: 310, rot: -1.2 },
  ]
  for (const f of fossils) {
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(f.rot)
    ctx.strokeStyle = 'rgba(210, 200, 175, 0.14)'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(-26, 0)
    ctx.lineTo(26, 0)
    ctx.stroke()
    for (let rx = -18; rx <= 18; rx += 9) {
      ctx.beginPath()
      ctx.moveTo(rx, -11)
      ctx.quadraticCurveTo(rx + 4, 0, rx, 11)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Soft vignette around world border
  const border = ctx.createRadialGradient(
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    WORLD_HEIGHT * 0.42,
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    WORLD_WIDTH * 0.62,
  )
  border.addColorStop(0, 'rgba(0,0,0,0)')
  border.addColorStop(1, 'rgba(0,0,0,0.48)')
  ctx.fillStyle = border
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  return canvas
}
