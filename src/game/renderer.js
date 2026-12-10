import {
  CAMP_BASE_RADIUS,
  CAMP_CAPTURE_RADIUS,
  UNIT_TYPES,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants.js'

export function clampCamera(camera, viewW, viewH) {
  const halfW = viewW / (2 * camera.zoom)
  const halfH = viewH / (2 * camera.zoom)
  camera.x =
    halfW * 2 >= WORLD_WIDTH
      ? WORLD_WIDTH / 2
      : Math.max(halfW, Math.min(WORLD_WIDTH - halfW, camera.x))
  camera.y =
    halfH * 2 >= WORLD_HEIGHT
      ? WORLD_HEIGHT / 2
      : Math.max(halfH, Math.min(WORLD_HEIGHT - halfH, camera.y))
}

export function screenToWorld(sx, sy, camera, viewW, viewH) {
  return {
    x: (sx - viewW / 2) / camera.zoom + camera.x,
    y: (sy - viewH / 2) / camera.zoom + camera.y,
  }
}

export function worldToScreen(wx, wy, camera, viewW, viewH) {
  return {
    x: (wx - camera.x) * camera.zoom + viewW / 2,
    y: (wy - camera.y) * camera.zoom + viewH / 2,
  }
}

export function renderGame({
  ctx,
  width,
  height,
  camera,
  terrainCanvas,
  fog,
  engine,
  selectedUnitIds,
  selectedCampId,
  dragBox,
  hoverCampId,
}) {
  clampCamera(camera, width, height)

  ctx.fillStyle = '#1d2219'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.scale(camera.zoom, camera.zoom)
  ctx.translate(-camera.x, -camera.y)

  // 1. Lush sunlit prehistoric terrain
  ctx.drawImage(terrainCanvas, 0, 0)

  // 2. Dotted territory rings & woven Dinosaur Nests (shown if explored or owned)
  for (const camp of engine.camps) {
    const explored = fog.isExplored(camp.x, camp.y) || camp.ownerId === engine.localFactionId
    if (!explored) continue
    const visible = fog.isVisible(camp.x, camp.y) || camp.ownerId === engine.localFactionId
    drawNestCamp(
      ctx,
      camp,
      engine,
      camp.id === selectedCampId,
      camp.id === hoverCampId,
      visible,
    )
  }

  // 3. Rally line & faction flag for selected owned camp
  const activeCamp = engine.camps.find((c) => c.id === selectedCampId)
  if (
    activeCamp &&
    activeCamp.ownerId === engine.localFactionId &&
    activeCamp.rallyX !== null &&
    activeCamp.rallyY !== null
  ) {
    const faction = engine.getFaction(activeCamp.ownerId)
    drawRallyPoint(ctx, activeCamp, faction?.color || '#d97706', engine.time)
  }

  // 4. Ground combat & command effects
  for (const fx of engine.effects) {
    if (
      fx.type === 'stomp' ||
      fx.type === 'capture' ||
      fx.type === 'move_marker' ||
      fx.type === 'attack_marker' ||
      fx.type === 'spawn'
    ) {
      if (fog.isVisible(fx.x, fx.y)) drawEffect(ctx, fx)
    }
  }

  // 5. Triceratops shield aura beneath visible allied/enemy trikes
  for (const u of engine.units) {
    if (u.type !== 'trike') continue
    if (u.factionId !== engine.localFactionId && !fog.isVisible(u.x, u.y)) continue
    const f = engine.getFaction(u.factionId)
    ctx.save()
    ctx.strokeStyle = f?.color || '#d97706'
    ctx.globalAlpha = 0.2 + Math.sin(engine.time * 3.5 + u.animPhase) * 0.05
    ctx.lineWidth = 2
    ctx.setLineDash([7, 7])
    ctx.beginPath()
    ctx.arc(u.x, u.y, UNIT_TYPES.trike.shieldRadius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 6. Top-down illustrated Dinosaurs (enemies/feral hidden in fog of war!)
  const sortedUnits = [...engine.units].sort((a, b) => a.y - b.y)
  for (const unit of sortedUnits) {
    if (unit.factionId !== engine.localFactionId && !fog.isVisible(unit.x, unit.y)) continue
    drawDinosaur(ctx, unit, engine, selectedUnitIds.has(unit.id))
  }

  // 7. Foreground bite & dust effects
  for (const fx of engine.effects) {
    if ((fx.type === 'bite' || fx.type === 'death') && fog.isVisible(fx.x, fx.y)) {
      drawEffect(ctx, fx)
    }
  }

  // 8. Real Fog of War overlay (smooth bilinear mist over unexplored & out-of-sight regions)
  if (fog.canvas) {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(fog.canvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT)
    ctx.restore()
  }

  ctx.restore()

  // 9. Classic green/parchment RTS selection box in screen coordinates
  if (dragBox && dragBox.active) {
    const rx = Math.min(dragBox.startX, dragBox.endX)
    const ry = Math.min(dragBox.startY, dragBox.endY)
    const rw = Math.abs(dragBox.endX - dragBox.startX)
    const rh = Math.abs(dragBox.endY - dragBox.startY)

    ctx.save()
    ctx.fillStyle = 'rgba(232, 214, 152, 0.16)'
    ctx.fillRect(rx, ry, rw, rh)
    ctx.strokeStyle = '#f3e5ab'
    ctx.lineWidth = 1.6
    ctx.strokeRect(rx, ry, rw, rh)
    ctx.restore()
  }
}

export function renderMinimap({ ctx, width, height, terrainCanvas, fog, engine, camera, viewW, viewH }) {
  ctx.clearRect(0, 0, width, height)

  // Scaled terrain
  ctx.drawImage(terrainCanvas, 0, 0, width, height)

  const sx = width / WORLD_WIDTH
  const sy = height / WORLD_HEIGHT

  // Camps (visible if explored)
  for (const camp of engine.camps) {
    if (!fog.isExplored(camp.x, camp.y) && camp.ownerId !== engine.localFactionId) continue
    const owner = camp.ownerId ? engine.getFaction(camp.ownerId) : null
    ctx.fillStyle = '#241b11'
    ctx.beginPath()
    ctx.arc(camp.x * sx, camp.y * sy, 5.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = owner ? owner.color : '#e2d2aa'
    ctx.beginPath()
    ctx.arc(camp.x * sx, camp.y * sy, 3.6, 0, Math.PI * 2)
    ctx.fill()
  }

  // Units (enemies only if currently visible)
  for (const u of engine.units) {
    if (u.factionId !== engine.localFactionId && !fog.isVisible(u.x, u.y)) continue
    const f = engine.getFaction(u.factionId)
    ctx.fillStyle = u.factionId === engine.localFactionId ? '#ffffff' : f?.color || '#b45309'
    const sz = u.type === 'trex' ? 3.5 : 2.3
    ctx.fillRect(u.x * sx - sz / 2, u.y * sy - sz / 2, sz, sz)
  }

  // Fog of War overlay on minimap
  if (fog.canvas) {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(fog.canvas, 0, 0, width, height)
    ctx.restore()
  }

  // Crisp white camera viewport rectangle
  const rectW = (viewW / camera.zoom) * sx
  const rectH = (viewH / camera.zoom) * sy
  const rectX = (camera.x - viewW / (2 * camera.zoom)) * sx
  const rectY = (camera.y - viewH / (2 * camera.zoom)) * sy

  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.6
  ctx.strokeRect(rectX, rectY, rectW, rectH)
}

function drawNestCamp(ctx, camp, engine, isSelected, isHovered, isVisible) {
  const owner = camp.ownerId ? engine.getFaction(camp.ownerId) : null
  const capturer = camp.capturingFactionId ? engine.getFaction(camp.capturingFactionId) : null
  const bannerColor = owner ? owner.color : '#8b7355'

  ctx.save()
  ctx.translate(camp.x, camp.y)

  // Dotted territory / capture ring
  ctx.save()
  ctx.strokeStyle = owner ? hexToRgba(owner.color, 0.72) : 'rgba(240, 224, 178, 0.55)'
  ctx.lineWidth = isSelected || isHovered ? 2.8 : 2
  ctx.setLineDash([8, 7])
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_CAPTURE_RADIUS, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  // Soft sunlit territory tint
  if (owner) {
    const zone = ctx.createRadialGradient(0, 0, CAMP_BASE_RADIUS, 0, 0, CAMP_CAPTURE_RADIUS)
    zone.addColorStop(0, hexToRgba(owner.color, 0.16))
    zone.addColorStop(1, hexToRgba(owner.color, 0))
    ctx.fillStyle = zone
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_CAPTURE_RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }

  // Selection ring (warm gold AoE-style ring)
  if (isSelected) {
    ctx.save()
    ctx.strokeStyle = '#fef08a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_BASE_RADIUS + 10, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Ground drop shadow under woven nest
  ctx.fillStyle = 'rgba(25, 32, 16, 0.42)'
  ctx.beginPath()
  ctx.ellipse(6, 7, CAMP_BASE_RADIUS + 4, CAMP_BASE_RADIUS + 1, 0, 0, Math.PI * 2)
  ctx.fill()

  // Outer woven prehistoric twig nest rim
  ctx.fillStyle = '#70512e'
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_BASE_RADIUS, 0, Math.PI * 2)
  ctx.fill()

  // Woven sticks & straw texture around nest wall
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    ctx.save()
    ctx.rotate(a)
    ctx.strokeStyle = i % 2 === 0 ? '#9c7848' : '#573d20'
    ctx.lineWidth = 4.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(CAMP_BASE_RADIUS - 14, -10)
    ctx.lineTo(CAMP_BASE_RADIUS - 3, 12)
    ctx.stroke()
    ctx.restore()
  }

  // Mossy hollow interior of nest
  const inner = ctx.createRadialGradient(-6, -6, 4, 0, 0, CAMP_BASE_RADIUS - 11)
  inner.addColorStop(0, '#5a6337')
  inner.addColorStop(1, '#3b331d')
  ctx.fillStyle = inner
  ctx.beginPath()
  ctx.arc(0, 0, CAMP_BASE_RADIUS - 11, 0, Math.PI * 2)
  ctx.fill()

  // Giant speckled dinosaur eggs nestled inside!
  const eggs = [
    { x: -12, y: -7, rx: 10, ry: 13, rot: -0.35 },
    { x: 11, y: -6, rx: 9.5, ry: 12.5, rot: 0.4 },
    { x: 0, y: 10, rx: 11, ry: 14, rot: 0.08 },
  ]
  for (const e of eggs) {
    ctx.save()
    ctx.translate(e.x, e.y)
    ctx.rotate(e.rot)
    // Egg shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    ctx.beginPath()
    ctx.ellipse(2, 3, e.rx, e.ry, 0, 0, Math.PI * 2)
    ctx.fill()
    // Egg shell
    const eg = ctx.createRadialGradient(-3, -4, 1, 0, 0, e.ry)
    eg.addColorStop(0, '#faf3df')
    eg.addColorStop(0.75, '#e2d2a8')
    eg.addColorStop(1, '#b59d6c')
    ctx.fillStyle = eg
    ctx.beginPath()
    ctx.ellipse(0, 0, e.rx, e.ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(72, 54, 30, 0.6)'
    ctx.lineWidth = 1.2
    ctx.stroke()
    // Speckles (tinted with owner faction color or olive-brown when wild)
    ctx.fillStyle = owner ? hexToRgba(owner.color, 0.72) : '#6b5b3e'
    ctx.beginPath()
    ctx.arc(-3, -3, 2.2, 0, Math.PI * 2)
    ctx.arc(3, 1, 2.6, 0, Math.PI * 2)
    ctx.arc(-1, 5, 1.9, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Faction-colored wooden banner pole & fluttering flag on nest rim
  const wave = Math.sin(engine.time * 4.5 + camp.id) * 3.5
  ctx.save()
  ctx.translate(CAMP_BASE_RADIUS - 12, -CAMP_BASE_RADIUS + 8)
  // Pole shadow
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(2, 2)
  ctx.lineTo(14, 12)
  ctx.stroke()
  // Wooden pole
  ctx.strokeStyle = '#4a3118'
  ctx.lineWidth = 3.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, 6)
  ctx.lineTo(0, -34)
  ctx.stroke()
  // Fluttering cloth pennant
  ctx.fillStyle = bannerColor
  ctx.beginPath()
  ctx.moveTo(0, -33)
  ctx.quadraticCurveTo(16, -34 + wave * 0.5, 31, -26 + wave)
  ctx.lineTo(24, -20 + wave * 0.7)
  ctx.lineTo(31, -13 + wave)
  ctx.quadraticCurveTo(15, -15 + wave * 0.4, 0, -14)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(30, 20, 10, 0.7)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  // Brass pole finial
  ctx.fillStyle = '#eab308'
  ctx.beginPath()
  ctx.arc(0, -35, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Circular 4-second capture progress ring
  if (isVisible && camp.captureProgress > 0 && capturer) {
    const startAngle = -Math.PI / 2
    const endAngle = startAngle + Math.PI * 2 * camp.captureProgress
    ctx.save()
    ctx.strokeStyle = 'rgba(28, 22, 14, 0.65)'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_BASE_RADIUS + 16, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = capturer.color
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 0, CAMP_BASE_RADIUS + 16, startAngle, endAngle)
    ctx.stroke()
    ctx.restore()
  }

  // Nest HP bar above nest (AoE II style)
  if (isVisible) {
    const barW = 68
    const barH = 6
    const bx = -barW / 2
    const by = -CAMP_BASE_RADIUS - 18
    const ratio = Math.max(0, camp.hp / camp.maxHp)
    ctx.fillStyle = '#1f1912'
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2)
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444'
    ctx.fillRect(bx, by, barW * ratio, barH)
  }

  // Parchment nameplate below nest
  ctx.font = '700 12px Georgia, serif'
  ctx.textAlign = 'center'
  const label = camp.contested ? 'CONTESTED!' : camp.name
  const tw = ctx.measureText(label).width + 16
  ctx.fillStyle = camp.contested ? 'rgba(127, 29, 29, 0.92)' : 'rgba(241, 228, 198, 0.92)'
  ctx.strokeStyle = owner ? owner.color : '#6e583b'
  ctx.lineWidth = 1.6
  roundRect(ctx, -tw / 2, CAMP_BASE_RADIUS + 14, tw, 21, 5)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = camp.contested ? '#fef2f2' : '#2c2013'
  ctx.fillText(label, 0, CAMP_BASE_RADIUS + 29)

  ctx.restore()
}

function drawRallyPoint(ctx, camp, color, time) {
  ctx.save()
  ctx.strokeStyle = '#fef08a'
  ctx.lineWidth = 2.4
  ctx.setLineDash([9, 7])
  ctx.lineDashOffset = -time * 24
  ctx.beginPath()
  ctx.moveTo(camp.x, camp.y)
  ctx.lineTo(camp.rallyX, camp.rallyY)
  ctx.stroke()
  ctx.setLineDash([])

  // Planted rally flag
  const wave = Math.sin(time * 5.5) * 2.5
  ctx.translate(camp.rallyX, camp.rallyY)
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(2, 2, 10, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#3b2611'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -28)
  ctx.stroke()

  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -28)
  ctx.lineTo(22, -21 + wave)
  ctx.lineTo(0, -13)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#fef08a'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.restore()
}

function drawDinosaur(ctx, unit, engine, isSelected) {
  const spec = UNIT_TYPES[unit.type]
  const faction = engine.getFaction(unit.factionId)
  const factionColor = faction?.color || '#8a6b44'
  const isWild = unit.factionId === WILD_FACTION_ID
  const bob = Math.sin(unit.animPhase) * 1.4
  const lunge = unit.attackAnim * 7

  ctx.save()
  ctx.translate(unit.x, unit.y)

  // Sunlit cast shadow (offset bottom-right)
  ctx.fillStyle = 'rgba(20, 28, 12, 0.38)'
  ctx.beginPath()
  ctx.ellipse(4, 6, spec.radius * 1.05, spec.radius * 0.65, unit.angle, 0, Math.PI * 2)
  ctx.fill()

  // Selection ring (classic bright AoE emerald/gold ellipse)
  if (isSelected) {
    ctx.save()
    ctx.strokeStyle = '#fef08a'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(0, 0, spec.radius + 6, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Triceratops shield buff indicator
  if (unit.shielded) {
    ctx.save()
    ctx.strokeStyle = '#fbbf24'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(0, 0, spec.radius + 3, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Oriented top-down illustrated dinosaur sprite
  ctx.save()
  ctx.rotate(unit.angle)
  ctx.translate(lunge, bob)

  if (unit.type === 'raptor') {
    drawRaptorSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25, isWild)
  } else if (unit.type === 'trike') {
    drawTrikeSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25, isWild)
  } else {
    drawTrexSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25)
  }
  ctx.restore()

  // Hold Position mini shield badge
  if (unit.holdPosition && unit.factionId === engine.localFactionId) {
    ctx.fillStyle = '#fef08a'
    ctx.strokeStyle = '#3b2611'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(spec.radius * 0.8, -spec.radius * 0.8, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  // Classic AoE II floating health bar
  if (unit.hp < unit.maxHp || isSelected || unit.type === 'trex') {
    const barW = Math.max(28, spec.radius * 1.95)
    const barH = 5
    const bx = -barW / 2
    const by = -spec.radius - 13
    const ratio = Math.max(0, unit.hp / unit.maxHp)

    ctx.fillStyle = '#1b140d'
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2)
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444'
    ctx.fillRect(bx, by, barW * ratio, barH)
  }

  ctx.restore()
}

function drawRaptorSprite(ctx, factionColor, phase, hit, isWild) {
  const tailWag = Math.sin(phase) * 4.5
  const legSwing = Math.sin(phase) * 3.5

  // Muscular hind legs
  ctx.fillStyle = hit ? '#ffffff' : isWild ? '#6e5536' : '#4a6035'
  ctx.beginPath()
  ctx.ellipse(-2 + legSwing, -7.5, 5.5, 2.8, 0.2, 0, Math.PI * 2)
  ctx.ellipse(-2 - legSwing, 7.5, 5.5, 2.8, -0.2, 0, Math.PI * 2)
  ctx.fill()

  // Sweeping tail
  ctx.fillStyle = hit ? '#ffffff' : isWild ? '#8a6b44' : '#5e7a43'
  ctx.strokeStyle = '#252d1a'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(-5, -4)
  ctx.quadraticCurveTo(-14, tailWag * 0.4 - 2, -23, tailWag)
  ctx.quadraticCurveTo(-14, tailWag * 0.4 + 2, -5, 4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Sleek torso & neck
  ctx.beginPath()
  ctx.ellipse(0, 0, 9.5, 5.8, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Head & elongated snout
  ctx.beginPath()
  ctx.moveTo(7, -4)
  ctx.lineTo(18, -1.8)
  ctx.lineTo(19, 0)
  ctx.lineTo(18, 1.8)
  ctx.lineTo(7, 4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Faction-colored saddle / war-crest stripes
  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.roundRect(-5, -4.2, 8.5, 8.4, 3)
  ctx.fill()
  ctx.strokeStyle = '#fef3c7'
  ctx.lineWidth = 0.9
  ctx.stroke()

  // Crest & fierce eyes
  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.moveTo(10, -1.3)
  ctx.lineTo(4, 0)
  ctx.lineTo(10, 1.3)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#fef08a'
  ctx.beginPath()
  ctx.arc(13.5, -1.8, 1.2, 0, Math.PI * 2)
  ctx.arc(13.5, 1.8, 1.2, 0, Math.PI * 2)
  ctx.fill()
}

function drawTrikeSprite(ctx, factionColor, phase, hit, isWild) {
  const step = Math.sin(phase) * 2.5

  // Sturdy legs
  ctx.fillStyle = hit ? '#ffffff' : isWild ? '#5c4b39' : '#5f5647'
  ctx.beginPath()
  ctx.arc(-8 + step, -11, 4, 0, Math.PI * 2)
  ctx.arc(-8 - step, 11, 4, 0, Math.PI * 2)
  ctx.arc(5 - step, -11, 4, 0, Math.PI * 2)
  ctx.arc(5 + step, 11, 4, 0, Math.PI * 2)
  ctx.fill()

  // Thick tail
  ctx.fillStyle = hit ? '#ffffff' : isWild ? '#7c654c' : '#7b6f5c'
  ctx.strokeStyle = '#2b241b'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(-12, -5)
  ctx.lineTo(-24, 0)
  ctx.lineTo(-12, 5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Broad armored torso
  ctx.beginPath()
  ctx.ellipse(-2, 0, 15, 11.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Faction-colored armored war-saddle blanket
  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.roundRect(-10, -7.5, 13, 15, 4)
  ctx.fill()
  ctx.strokeStyle = '#fef3c7'
  ctx.lineWidth = 1.2
  ctx.stroke()

  // Iconic broad scalloped neck frill
  ctx.fillStyle = hit ? '#ffffff' : '#665b49'
  ctx.strokeStyle = '#2b241b'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(9, 0, 7.5, 13.5, 0, -Math.PI * 0.65, Math.PI * 0.65)
  ctx.lineTo(7, 9)
  ctx.lineTo(7, -9)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Faction war-paint trim along frill
  ctx.strokeStyle = factionColor
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.arc(9, 0, 9.5, -0.95, 0.95)
  ctx.stroke()

  // Snout & 3 sharp ivory horns
  ctx.fillStyle = hit ? '#ffffff' : '#857964'
  ctx.beginPath()
  ctx.ellipse(15, 0, 6.5, 4.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#2b241b'
  ctx.lineWidth = 1.3
  ctx.stroke()

  ctx.strokeStyle = '#fbf6e4'
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(13, -6.5)
  ctx.lineTo(25, -9.5)
  ctx.moveTo(13, 6.5)
  ctx.lineTo(25, 9.5)
  ctx.moveTo(17, 0)
  ctx.lineTo(24, 0)
  ctx.stroke()
}

function drawTrexSprite(ctx, factionColor, phase, hit) {
  const tailWag = Math.sin(phase * 0.8) * 5.5
  const stride = Math.sin(phase * 0.8) * 4

  // Powerful hind thighs
  ctx.fillStyle = hit ? '#ffffff' : '#4a542f'
  ctx.beginPath()
  ctx.ellipse(-4 + stride, -13.5, 8.5, 4.8, 0.15, 0, Math.PI * 2)
  ctx.ellipse(-4 - stride, 13.5, 8.5, 4.8, -0.15, 0, Math.PI * 2)
  ctx.fill()

  // Heavy sweeping tail
  ctx.fillStyle = hit ? '#ffffff' : '#586638'
  ctx.strokeStyle = '#222916'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-9, -8)
  ctx.quadraticCurveTo(-22, tailWag * 0.45 - 4, -36, tailWag)
  ctx.quadraticCurveTo(-22, tailWag * 0.45 + 4, -9, 8)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Massive muscular torso
  ctx.beginPath()
  ctx.ellipse(-1, 0, 16, 12.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Faction battle-harness & dorsal crest markings
  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.roundRect(-10, -8.5, 16, 17, 5)
  ctx.fill()
  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // Massive skull & snapping jaws
  ctx.fillStyle = hit ? '#ffffff' : '#657340'
  ctx.strokeStyle = '#222916'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(10, -8.5)
  ctx.lineTo(29, -5.5)
  ctx.lineTo(32, -1.5)
  ctx.lineTo(25, 0)
  ctx.lineTo(32, 1.5)
  ctx.lineTo(29, 5.5)
  ctx.lineTo(10, 8.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Dorsal spine plates
  ctx.fillStyle = '#d4c38e'
  for (let x = -22; x <= 6; x += 7) {
    ctx.beginPath()
    ctx.arc(x, x < -10 ? tailWag * 0.25 : 0, 2.4, 0, Math.PI * 2)
    ctx.fill()
  }

  // Glowing golden predator eyes
  ctx.fillStyle = '#fef08a'
  ctx.beginPath()
  ctx.arc(20, -4.8, 2, 0, Math.PI * 2)
  ctx.arc(20, 4.8, 2, 0, Math.PI * 2)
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
    ctx.strokeStyle = '#fff7ed'
    ctx.globalAlpha = alpha
    ctx.lineWidth = 3
    const spread = 11 * (1 - t * 0.65)
    ctx.beginPath()
    ctx.arc(0, -spread * 0.5, 12, 0.2, Math.PI - 0.2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, spread * 0.5, 12, Math.PI + 0.2, Math.PI * 2 - 0.2)
    ctx.stroke()
  } else if (fx.type === 'stomp') {
    const r = 18 + fx.maxRadius * t
    ctx.strokeStyle = 'rgba(214, 180, 114, 0.85)'
    ctx.globalAlpha = alpha * 0.85
    ctx.lineWidth = 5 * (1 - t * 0.5)
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'capture') {
    const r = CAMP_BASE_RADIUS + (fx.maxRadius - CAMP_BASE_RADIUS) * t
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha * 0.9
    ctx.lineWidth = 6 * (1 - t * 0.5)
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'move_marker' || fx.type === 'attack_marker') {
    const r = fx.type === 'attack_marker' ? 24 * (1 - t * 0.5) : 7 + 22 * t
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'spawn') {
    const r = fx.radius * (0.4 + t * 0.9)
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha * 0.85
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'death') {
    ctx.fillStyle = '#c4a975'
    ctx.globalAlpha = alpha * 0.8
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4
      const d = fx.radius * t
      ctx.beginPath()
      ctx.arc(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, 4.5 * alpha, 0, Math.PI * 2)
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
