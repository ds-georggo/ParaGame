import { CAMP_LAYOUT, WATER_PONDS, WORLD_HEIGHT, WORLD_WIDTH } from './constants.js'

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

// Sunlit Age of Empires II-style prehistoric daylight terrain baked onto an offscreen canvas
export function createTerrainCanvas(seed = 1337, { biome = null, waterPonds = null, camps = null } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = WORLD_WIDTH
  canvas.height = WORLD_HEIGHT
  const ctx = canvas.getContext('2d')
  const rand = mulberry32(seed)

  // 1. Base biome meadow/canyon/lagoon/volcanic gradient
  const bg = ctx.createRadialGradient(
    WORLD_WIDTH * 0.48,
    WORLD_HEIGHT * 0.45,
    180,
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    WORLD_WIDTH * 0.72,
  )
  bg.addColorStop(0, biome?.groundCenter || '#78944f')
  bg.addColorStop(0.55, biome?.groundMid || '#647f42')
  bg.addColorStop(1, biome?.groundEdge || '#4f6835')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  // 2. Layered organic grassland, dry savanna & mossy patches
  for (let i = 0; i < 115; i++) {
    const x = rand() * WORLD_WIDTH
    const y = rand() * WORLD_HEIGHT
    const r = 90 + rand() * 230
    const roll = rand()
    const grad = ctx.createRadialGradient(x, y, 12, x, y, r)
    if (roll < 0.42) {
      // Sun-kissed golden-olive grass
      grad.addColorStop(0, 'rgba(154, 174, 92, 0.42)')
      grad.addColorStop(1, 'rgba(154, 174, 92, 0)')
    } else if (roll < 0.74) {
      // Rich deep forest moss
      grad.addColorStop(0, 'rgba(62, 92, 42, 0.38)')
      grad.addColorStop(1, 'rgba(62, 92, 42, 0)')
    } else {
      // Warm earthy soil clearing
      grad.addColorStop(0, 'rgba(148, 122, 76, 0.34)')
      grad.addColorStop(1, 'rgba(148, 122, 76, 0)')
    }
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 3. Fine grass grain & organic sunlit grass tufts across meadows
  for (let i = 0; i < 850; i++) {
    const x = rand() * WORLD_WIDTH
    const y = rand() * WORLD_HEIGHT
    ctx.fillStyle = rand() > 0.5 ? 'rgba(195, 212, 126, 0.14)' : 'rgba(38, 56, 24, 0.14)'
    ctx.fillRect(x, y, 3 + rand() * 5, 2 + rand() * 3)
  }
  for (let i = 0; i < 420; i++) {
    const x = 40 + rand() * (WORLD_WIDTH - 80)
    const y = 40 + rand() * (WORLD_HEIGHT - 80)
    ctx.save()
    ctx.translate(x, y)
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(168, 192, 96, 0.48)' : 'rgba(54, 78, 34, 0.45)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    for (let b = -1; b <= 1; b++) {
      const h = 5 + rand() * 5
      ctx.beginPath()
      ctx.moveTo(b * 3, 0)
      ctx.quadraticCurveTo(b * 4.5, -h * 0.6, b * 6 + (rand() - 0.5) * 2, -h)
      ctx.stroke()
    }
    ctx.restore()
  }

  // 4. Warm prehistoric watering holes, rivers & mud flats (kept outside nests)
  const ponds = (waterPonds || WATER_PONDS).map((p) => ({ ...p, rot: 0 }))
  for (const p of ponds) {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rot)

    // Muddy bank
    ctx.fillStyle = 'rgba(128, 102, 64, 0.72)'
    ctx.beginPath()
    ctx.ellipse(0, 0, p.rx + 18, p.ry + 16, 0, 0, Math.PI * 2)
    ctx.fill()

    // Warm sandy shore
    ctx.fillStyle = '#bda26e'
    ctx.beginPath()
    ctx.ellipse(0, 0, p.rx + 7, p.ry + 6, 0, 0, Math.PI * 2)
    ctx.fill()

    // Water fill tinted to active biome
    const water = ctx.createRadialGradient(-p.rx * 0.2, -p.ry * 0.2, 8, 0, 0, p.rx)
    water.addColorStop(0, biome?.waterSurface || '#5ea8a2')
    water.addColorStop(0.6, biome?.waterSurface || '#3e807d')
    water.addColorStop(1, biome?.waterDeep || '#2d5f60')
    ctx.fillStyle = water
    ctx.beginPath()
    ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2)
    ctx.fill()

    // Sun glints / water ripples
    ctx.strokeStyle = 'rgba(235, 250, 240, 0.28)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(-p.rx * 0.18, -p.ry * 0.14, p.rx * 0.45, p.ry * 0.34, 0, 0.2, 1.9)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(p.rx * 0.12, p.ry * 0.16, p.rx * 0.32, p.ry * 0.2, 0, 3.4, 5.1)
    ctx.stroke()
    ctx.restore()
  }

  // 5. Natural curved earthy dirt trails with soft feathered edges & scattered pebbles
  const activeCamps = camps && camps.length >= 2 ? camps : CAMP_LAYOUT
  const trails =
    camps && camps.length >= 2
      ? activeCamps.slice(0, -1).map((_, idx) => [idx, idx + 1])
      : [
          [0, 4], [4, 1], [0, 6], [6, 2], [2, 5], [5, 3], [3, 7], [7, 1],
          [6, 8], [8, 4], [8, 9], [9, 5], [9, 7], [6, 9], [8, 7],
        ]
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [aIdx, bIdx] of trails) {
    const a = activeCamps[aIdx]
    const b = activeCamps[bIdx]
    if (!a || !b) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const nx = -dy
    const ny = dx
    const len = Math.hypot(dx, dy) || 1
    const bend = (rand() - 0.5) * 140
    const mx = (a.x + b.x) / 2 + (nx / len) * bend
    const my = (a.y + b.y) / 2 + (ny / len) * bend

    // Multi-pass feathered earth gradient (no hard lines or road dashes)
    const passes = [
      { width: 54, color: 'rgba(110, 92, 56, 0.16)' },
      { width: 38, color: 'rgba(136, 112, 70, 0.28)' },
      { width: 24, color: 'rgba(168, 140, 94, 0.34)' },
      { width: 12, color: 'rgba(192, 166, 118, 0.24)' },
    ]
    for (const pass of passes) {
      ctx.strokeStyle = pass.color
      ctx.lineWidth = pass.width
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.quadraticCurveTo(mx, my, b.x, b.y)
      ctx.stroke()
    }

    // Small organic pebbles & dirt flecks along the curve
    const pebbleCount = Math.floor(len / 48)
    for (let i = 1; i < pebbleCount; i++) {
      const t = i / pebbleCount
      const inv = 1 - t
      const px = inv * inv * a.x + 2 * inv * t * mx + t * t * b.x + (rand() - 0.5) * 26
      const py = inv * inv * a.y + 2 * inv * t * my + t * t * b.y + (rand() - 0.5) * 26
      ctx.fillStyle = rand() > 0.45 ? 'rgba(104, 88, 62, 0.52)' : 'rgba(210, 194, 156, 0.48)'
      ctx.beginPath()
      ctx.ellipse(px, py, 2 + rand() * 3.2, 1.5 + rand() * 2.2, rand() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()

  // Warm cleared earthen circles beneath every camp nest
  for (const camp of CAMP_LAYOUT) {
    const g = ctx.createRadialGradient(camp.x, camp.y, 18, camp.x, camp.y, 128)
    g.addColorStop(0, 'rgba(164, 134, 86, 0.75)')
    g.addColorStop(0.6, 'rgba(138, 114, 72, 0.35)')
    g.addColorStop(1, 'rgba(138, 114, 72, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(camp.x, camp.y, 128, 0, Math.PI * 2)
    ctx.fill()
  }

  const isNearCampOrPond = (x, y, margin = 155) => {
    if (CAMP_LAYOUT.some((c) => Math.hypot(c.x - x, c.y - y) < margin)) return true
    if (ponds.some((p) => Math.hypot(p.x - x, p.y - y) < Math.max(p.rx, p.ry) + 36)) return true
    return false
  }

  // 6. Sunlit limestone & mossy stone outcrops with directional shadows
  for (let i = 0; i < 95; i++) {
    const x = 55 + rand() * (WORLD_WIDTH - 110)
    const y = 55 + rand() * (WORLD_HEIGHT - 110)
    if (isNearCampOrPond(x, y, 165)) continue
    const size = 12 + rand() * 20
    const rot = rand() * Math.PI * 2

    ctx.save()
    ctx.translate(x, y)

    // Cast ground shadow (sun top-left -> shadow bottom-right)
    ctx.fillStyle = 'rgba(26, 36, 18, 0.34)'
    ctx.beginPath()
    ctx.ellipse(6, 7, size * 1.05, size * 0.72, rot, 0, Math.PI * 2)
    ctx.fill()

    ctx.rotate(rot)
    // Stone base
    ctx.fillStyle = rand() > 0.4 ? '#8a8679' : '#7b786c'
    ctx.beginPath()
    ctx.moveTo(-size, -size * 0.35)
    ctx.lineTo(-size * 0.25, -size * 0.92)
    ctx.lineTo(size * 0.88, -size * 0.28)
    ctx.lineTo(size * 0.62, size * 0.78)
    ctx.lineTo(-size * 0.72, size * 0.62)
    ctx.closePath()
    ctx.fill()

    // Sunlit top facet
    ctx.fillStyle = 'rgba(222, 216, 198, 0.42)'
    ctx.beginPath()
    ctx.moveTo(-size * 0.78, -size * 0.28)
    ctx.lineTo(-size * 0.2, -size * 0.75)
    ctx.lineTo(size * 0.45, -size * 0.2)
    ctx.lineTo(-size * 0.2, size * 0.05)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = 'rgba(54, 52, 42, 0.45)'
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.restore()
  }

  // 7. Lush sunlit prehistoric fern & palm clusters (dense groves near borders & scattered copses)
  for (let i = 0; i < 210; i++) {
    const x = 35 + rand() * (WORLD_WIDTH - 70)
    const y = 35 + rand() * (WORLD_HEIGHT - 70)
    if (isNearCampOrPond(x, y, 155)) continue
    const fronds = 6 + Math.floor(rand() * 4)
    const radius = 16 + rand() * 24
    const isPalm = rand() < 0.38

    ctx.save()
    ctx.translate(x, y)

    // Cast shadow
    ctx.fillStyle = 'rgba(24, 36, 16, 0.32)'
    ctx.beginPath()
    ctx.arc(7, 8, radius * 0.82, 0, Math.PI * 2)
    ctx.fill()

    for (let f = 0; f < fronds; f++) {
      const ang = (f / fronds) * Math.PI * 2 + rand() * 0.25
      ctx.save()
      ctx.rotate(ang)
      ctx.fillStyle = isPalm
        ? `hsl(${96 + rand() * 20}, 44%, ${26 + rand() * 11}%)`
        : `hsl(${108 + rand() * 22}, 40%, ${28 + rand() * 10}%)`
      ctx.beginPath()
      ctx.ellipse(radius * 0.56, 0, radius * 0.56, radius * (isPalm ? 0.22 : 0.28), 0, 0, Math.PI * 2)
      ctx.fill()

      // Sunlit leaf midrib highlight
      ctx.strokeStyle = 'rgba(182, 212, 114, 0.42)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(2, 0)
      ctx.lineTo(radius * 0.9, 0)
      ctx.stroke()
      ctx.restore()
    }

    // Center crown
    ctx.fillStyle = isPalm ? '#6b4f2b' : '#4a6b28'
    ctx.beginPath()
    ctx.arc(0, 0, isPalm ? 4.2 : 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 8. Sun-bleached ancient dino bones / fossils in clearings
  const fossils = [
    { x: 1030, y: 1120, rot: 0.4 },
    { x: 1790, y: 820, rot: -0.5 },
    { x: 640, y: 1450, rot: 1.0 },
    { x: 2180, y: 540, rot: -1.1 },
  ]
  for (const f of fossils) {
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(f.rot)
    ctx.strokeStyle = 'rgba(235, 224, 198, 0.55)'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(-34, 0)
    ctx.lineTo(34, 0)
    ctx.stroke()
    for (let rx = -24; rx <= 24; rx += 11) {
      ctx.beginPath()
      ctx.moveTo(rx, -14)
      ctx.quadraticCurveTo(rx + 5, 0, rx, 14)
      ctx.stroke()
    }
    ctx.restore()
  }

  // Warm parchment-edge vignette around world borders
  ctx.strokeStyle = 'rgba(66, 52, 30, 0.55)'
  ctx.lineWidth = 14
  ctx.strokeRect(7, 7, WORLD_WIDTH - 14, WORLD_HEIGHT - 14)

  return canvas
}

