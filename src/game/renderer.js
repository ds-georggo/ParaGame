import {
  CAMP_BASE_RADIUS,
  CAMP_CAPTURE_RADIUS,
  UNIT_TYPES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants'

export function computeViewportTransform(canvasWidth, canvasHeight) {
  // Reserve subtle breathing room for top HUD and bottom command bar
  const padTop = 74
  const padBottom = 104
  const padSide = 16
  const availW = Math.max(320, canvasWidth - padSide * 2)
  const availH = Math.max(220, canvasHeight - padTop - padBottom)

  const scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT)
  const offsetX = (canvasWidth - WORLD_WIDTH * scale) / 2
  const offsetY = padTop + (availH - WORLD_HEIGHT * scale) / 2

  return { scale, offsetX, offsetY }
}

export function screenToWorld(sx, sy, transform) {
  return {
    x: (sx - transform.offsetX) / transform.scale,
    y: (sy - transform.offsetY) / transform.scale,
  }
}

export function renderGame({
  ctx,
  width,
  height,
  terrainCanvas,
  engine,
  selectedUnitIds,
  selectedSpawnCampId,
  dragBox,
  hoverCampId,
}) {
  const transform = computeViewportTransform(width, height)

  // Deep volcanic backdrop outside world frame
  ctx.fillStyle = '#070a0d'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(transform.offsetX, transform.offsetY)
  ctx.scale(transform.scale, transform.scale)

  // World frame & pre-rendered prehistoric terrain
  ctx.drawImage(terrainCanvas, 0, 0)

  // Subtle glowing map border
  ctx.strokeStyle = 'rgba(255, 183, 3, 0.22)'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, WORLD_WIDTH - 2, WORLD_HEIGHT - 2)

  // Animated volcanic embers floating gently across battlefield
  drawAmbientEmbers(ctx, engine.time)

  // 1. Draw Dinosaur Camps & territory rings
  for (const camp of engine.camps) {
    drawCamp(
      ctx,
      camp,
      engine,
      camp.id === selectedSpawnCampId,
      camp.id === hoverCampId,
    )
  }

  // 2. Draw ground effects (move markers, stomp shockwaves, capture rings)
  for (const fx of engine.effects) {
    if (fx.type === 'stomp' || fx.type === 'capture' || fx.type === 'move_marker' || fx.type === 'attack_marker' || fx.type === 'spawn') {
      drawEffect(ctx, fx)
    }
  }

  // 3. Draw Triceratops shield auras beneath units
  for (const u of engine.units) {
    if (u.type === 'trike') {
      const f = engine.getFaction(u.factionId)
      ctx.save()
      ctx.strokeStyle = f?.color || '#ffffff'
      ctx.globalAlpha = 0.14 + Math.sin(engine.time * 4 + u.animPhase) * 0.04
      ctx.lineWidth = 1.8
      ctx.setLineDash([6, 6])
      ctx.beginPath()
      ctx.arc(u.x, u.y, UNIT_TYPES.trike.shieldRadius, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 4. Draw Dinosaurs (sorted by Y for clean overlap depth)
  const sortedUnits = [...engine.units].sort((a, b) => a.y - b.y)
  for (const unit of sortedUnits) {
    const isSelected = selectedUnitIds.has(unit.id)
    drawDinosaur(ctx, unit, engine, isSelected)
  }

  // 5. Draw foreground combat effects (bites & death bursts)
  for (const fx of engine.effects) {
    if (fx.type === 'bite' || fx.type === 'death') {
      drawEffect(ctx, fx)
    }
  }

  ctx.restore()

  // 6. Draw drag-selection box in screen coordinates
  if (dragBox && dragBox.active) {
    const localFaction = engine.getFaction(engine.localFactionId)
    const color = localFaction?.color || '#00f5ff'
    const rx = Math.min(dragBox.startX, dragBox.endX)
    const ry = Math.min(dragBox.startY, dragBox.endY)
    const rw = Math.abs(dragBox.endX - dragBox.startX)
    const rh = Math.abs(dragBox.endY - dragBox.startY)

    ctx.save()
    ctx.fillStyle = color
    ctx.globalAlpha = 0.14
    ctx.fillRect(rx, ry, rw, rh)
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = color
    ctx.lineWidth = 1.6
    ctx.strokeRect(rx, ry, rw, rh)
    ctx.restore()
  }

  return transform
}

function drawAmbientEmbers(ctx, time) {
  ctx.save()
  for (let i = 0; i < 18; i++) {
    const px = ((i * 197 + time * (12 + (i % 5) * 3)) % WORLD_WIDTH)
    const py = ((i * 131 + Math.sin(time * 0.8 + i) * 35 - time * 8) % WORLD_HEIGHT + WORLD_HEIGHT) % WORLD_HEIGHT
    const alpha = 0.18 + Math.sin(time * 2.5 + i * 1.7) * 0.12
    ctx.fillStyle = `rgba(255, 145, 45, ${alpha})`
    ctx.beginPath()
    ctx.arc(px, py, 1.5 + (i % 2), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function drawCamp(ctx, camp, engine, isSpawnCamp, isHovered) {
  const owner = camp.ownerId ? engine.getFaction(camp.ownerId) : null
  const capturer = camp.capturingFactionId ? engine.getFaction(camp.capturingFactionId) : null
  const color = owner ? owner.color : '#8b95a5'

  ctx.save()
  ctx.translate(camp.x, camp.y)

  // Glowing territory zone fill
  const zoneGrad = ctx.createRadialGradient(0, 0, CAMP_BASE_RADIUS * 0.4, 0, 0, CAMP_CAPTURE_RADIUS)
  if (owner) {
    zoneGrad.addColorStop(0, hexToRgba(owner.color, 0.24))
    zoneGrad.addColorStop(0.75, hexToRgba(owner.color, 0.08))
    zoneGrad.addColorStop(1, hexToRgba(owner.color, 0))
  } else {
    zoneGrad.addColorStop(0, 'rgba(255, 196, 82, 0.12)')
    zoneGrad.addColorStop(1, 'rgba(255, 196, 82, 0)')
  }
  ctx.fillStyle = zoneGrad
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_CAPTURE_RADIUS, 0, Math.PI * 2)
  ctx.fill()

  // Outer territory capture boundary ring
  ctx.save()
  ctx.strokeStyle = owner ? hexToRgba(owner.color, 0.65) : 'rgba(200, 210, 225, 0.32)'
  ctx.lineWidth = isHovered ? 3 : 2
  ctx.setLineDash([9, 7])
  ctx.lineDashOffset = -engine.time * 16
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_CAPTURE_RADIUS, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // Circular capture progress bar (fills over 4s in capturing player's color)
  if (camp.captureProgress > 0 && capturer) {
    const startAngle = -Math.PI / 2
    const endAngle = startAngle + Math.PI * 2 * camp.captureProgress

    ctx.save()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_BASE_RADIUS + 14, 0, Math.PI * 2)
    ctx.stroke()

    ctx.shadowColor = capturer.color
    ctx.shadowBlur = 14
    ctx.strokeStyle = capturer.color
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_BASE_RADIUS + 14, startAngle, endAngle)
    ctx.stroke()
    ctx.restore()
  }

  // Active spawn camp indicator ring (clickable owned camp)
  if (isSpawnCamp && owner && owner.id === engine.localFactionId) {
    const pulse = 1 + Math.sin(engine.time * 5) * 0.06
    ctx.save()
    ctx.strokeStyle = '#ffffff'
    ctx.shadowColor = owner.color
    ctx.shadowBlur = 14
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(0, 0, (CAMP_BASE_RADIUS + 7) * pulse, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Stone megalith nest base
  ctx.fillStyle = '#181c22'
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_BASE_RADIUS, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = color
  ctx.lineWidth = owner ? 3 : 2
  ctx.shadowColor = owner ? owner.color : 'transparent'
  ctx.shadowBlur = owner ? 16 : 0
  ctx.stroke()
  ctx.shadowBlur = 0

  // Prehistoric stone pillars around nest perimeter
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const px = Math.cos(a) * (CAMP_BASE_RADIUS - 5)
    const py = Math.sin(a) * (CAMP_BASE_RADIUS - 5)
    ctx.fillStyle = '#2c333d'
    ctx.beginPath()
    ctx.arc(px, py, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Central Amber Crystal / Dino Totem
  ctx.save()
  ctx.shadowColor = owner ? owner.color : '#ffb703'
  ctx.shadowBlur = 14
  ctx.fillStyle = owner ? owner.color : '#ffb703'
  ctx.beginPath()
  ctx.moveTo(0, -14)
  ctx.lineTo(10, -2)
  ctx.lineTo(6, 13)
  ctx.lineTo(-6, 13)
  ctx.lineTo(-10, -2)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.beginPath()
  ctx.moveTo(0, -11)
  ctx.lineTo(4, -2)
  ctx.lineTo(0, 4)
  ctx.lineTo(-4, -2)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Camp Name & Status Badge
  ctx.font = '600 11px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(10, 14, 18, 0.78)'
  const label = camp.contested
    ? 'CONTESTED!'
    : isSpawnCamp && owner?.id === engine.localFactionId
      ? `${camp.name} ★ SPAWN`
      : camp.name
  const textW = ctx.measureText(label).width + 12
  roundRect(ctx, -textW / 2, CAMP_BASE_RADIUS + 18, textW, 18, 6)
  ctx.fill()

  ctx.fillStyle = camp.contested ? '#ff4d6d' : owner ? owner.color : '#cbd5e1'
  ctx.fillText(label, 0, CAMP_BASE_RADIUS + 31)

  ctx.restore()
}

function drawDinosaur(ctx, unit, engine, isSelected) {
  const spec = UNIT_TYPES[unit.type]
  const faction = engine.getFaction(unit.factionId)
  const color = faction?.color || '#ffffff'
  const bob = Math.sin(unit.animPhase) * 1.4
  const lunge = unit.attackAnim * 6

  ctx.save()
  ctx.translate(unit.x, unit.y)

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
  ctx.beginPath()
  ctx.ellipse(0, spec.radius * 0.52, spec.radius * 0.95, spec.radius * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Selection halo
  if (isSelected) {
    ctx.save()
    ctx.strokeStyle = '#ffffff'
    ctx.shadowColor = color
    ctx.shadowBlur = 12
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(0, 0, spec.radius + 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Triceratops shield buff ring on nearby Velociraptors
  if (unit.shielded) {
    ctx.save()
    ctx.strokeStyle = hexToRgba(color, 0.8)
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(0, 0, spec.radius + 2.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Oriented dinosaur silhouette
  ctx.save()
  ctx.rotate(unit.angle)
  ctx.translate(lunge, bob)

  ctx.shadowColor = color
  ctx.shadowBlur = unit.type === 'trex' ? 16 : 10
  ctx.fillStyle = unit.hitFlash > 0.25 ? '#ffffff' : '#121820'
  ctx.strokeStyle = color
  ctx.lineWidth = unit.type === 'trex' ? 2.6 : 2

  if (unit.type === 'raptor') {
    drawRaptorShape(ctx, color, unit.animPhase)
  } else if (unit.type === 'trike') {
    drawTrikeShape(ctx, color)
  } else {
    drawTrexShape(ctx, color, unit.animPhase)
  }
  ctx.restore()

  // Floating HP bar (always shown if damaged, selected, or T-Rex)
  if (unit.hp < unit.maxHp || isSelected || unit.type === 'trex') {
    const barW = Math.max(24, spec.radius * 1.9)
    const barH = 4.5
    const bx = -barW / 2
    const by = -spec.radius - 11
    const ratio = Math.max(0, unit.hp / unit.maxHp)

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)'
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2)

    ctx.fillStyle = ratio > 0.5 ? color : ratio > 0.25 ? '#ffb703' : '#ff3355'
    ctx.fillRect(bx, by, barW * ratio, barH)
  }

  ctx.restore()
}

function drawRaptorShape(ctx, color, phase) {
  const tailWag = Math.sin(phase) * 3.5
  // Sleek pack-hunter silhouette facing +X
  ctx.beginPath()
  ctx.moveTo(15, 0) // snout tip
  ctx.lineTo(8, -5.5) // brow
  ctx.lineTo(2, -4) // neck
  ctx.lineTo(-4, -6.5) // back/shoulder
  ctx.lineTo(-16, -1.5 + tailWag) // whip tail
  ctx.lineTo(-16, 1.5 + tailWag)
  ctx.lineTo(-4, 6.5) // hip
  ctx.lineTo(3, 4) // chest
  ctx.lineTo(10, 4.5) // lower jaw
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Neon dorsal stripe & glowing eye
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(4, -1.2)
  ctx.lineTo(-11, tailWag * 0.7)
  ctx.lineTo(4, 1.2)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(9.5, -1.8, 1.5, 0, Math.PI * 2)
  ctx.fill()
}

function drawTrikeShape(ctx, color) {
  // Heavy armored body
  ctx.beginPath()
  ctx.ellipse(-3, 0, 14, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Broad armored crest/frill
  ctx.fillStyle = '#1c2430'
  ctx.beginPath()
  ctx.arc(8, 0, 11.5, -Math.PI * 0.58, Math.PI * 0.58)
  ctx.lineTo(5, 8)
  ctx.lineTo(5, -8)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Three prominent forward horns
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(11, -5.5)
  ctx.lineTo(21, -7.5)
  ctx.moveTo(11, 5.5)
  ctx.lineTo(21, 7.5)
  ctx.moveTo(13, 0)
  ctx.lineTo(19, 0)
  ctx.stroke()

  // Armored neon plates on back
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(-10, -4, 10, 8, 3)
  ctx.fill()
}

function drawTrexShape(ctx, color, phase) {
  const tailWag = Math.sin(phase * 0.8) * 4.5
  // Massive apex predator body, tail, and jaws facing +X
  ctx.beginPath()
  ctx.moveTo(26, -3) // upper snout
  ctx.lineTo(18, -11) // skull ridge
  ctx.lineTo(8, -8.5) // neck
  ctx.lineTo(-4, -13) // torso
  ctx.lineTo(-27, -2.5 + tailWag) // heavy tail tip
  ctx.lineTo(-27, 2.5 + tailWag)
  ctx.lineTo(-4, 13) // torso
  ctx.lineTo(8, 8.5)
  ctx.lineTo(19, 10) // lower jaw
  ctx.lineTo(26, 3)
  ctx.lineTo(19, 0) // open jaw notch
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Glowing dorsal spikes
  ctx.fillStyle = color
  for (let x = -14; x <= 6; x += 6) {
    ctx.beginPath()
    ctx.arc(x, (x < -4 ? tailWag * 0.25 : 0), 2.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Fierce eyes
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(17, -4.5, 2, 0, Math.PI * 2)
  ctx.arc(17, 4.5, 2, 0, Math.PI * 2)
  ctx.fill()
}

function drawEffect(ctx, fx) {
  const t = Math.min(1, fx.age / fx.duration)
  const alpha = 1 - t

  ctx.save()
  if (fx.type === 'bite') {
    ctx.translate(fx.x, fx.y)
    ctx.rotate(fx.angle)
    ctx.scale(fx.scale, fx.scale)
    ctx.strokeStyle = fx.color
    ctx.shadowColor = fx.color
    ctx.shadowBlur = 10
    ctx.globalAlpha = alpha
    ctx.lineWidth = 2.6

    // Animated snapping claw/jaw arc
    const spread = 10 * (1 - t * 0.65)
    ctx.beginPath()
    ctx.arc(0, -spread * 0.5, 11, 0.2, Math.PI - 0.2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, spread * 0.5, 11, Math.PI + 0.2, Math.PI * 2 - 0.2)
    ctx.stroke()
  } else if (fx.type === 'stomp') {
    const r = 14 + fx.maxRadius * t
    ctx.strokeStyle = fx.color
    ctx.shadowColor = fx.color
    ctx.shadowBlur = 14
    ctx.globalAlpha = alpha * 0.85
    ctx.lineWidth = 4 * (1 - t * 0.6)
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'capture') {
    const r = CAMP_BASE_RADIUS + (fx.maxRadius - CAMP_BASE_RADIUS) * t
    ctx.strokeStyle = fx.color
    ctx.shadowColor = fx.color
    ctx.shadowBlur = 18
    ctx.globalAlpha = alpha * 0.9
    ctx.lineWidth = 5 * (1 - t * 0.5)
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'move_marker' || fx.type === 'attack_marker') {
    const r = fx.type === 'attack_marker' ? 22 * (1 - t * 0.5) : 6 + 22 * t
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'spawn') {
    const r = fx.radius * (0.4 + t * 0.9)
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha * 0.8
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'death') {
    ctx.fillStyle = fx.color
    ctx.globalAlpha = alpha * 0.75
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5
      const d = fx.radius * t
      ctx.beginPath()
      ctx.arc(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, 3.5 * alpha, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
