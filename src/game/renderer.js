import {
  BUILDING_TYPES,
  CAMP_BASE_RADIUS,
  CAMP_CAPTURE_RADIUS,
  UNIT_TYPES,
  WATER_PONDS,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants.js'

export const CAMERA_OVERSCROLL = 260

export function clampCamera(camera, viewW, viewH) {
  const halfW = viewW / (2 * camera.zoom)
  const halfH = viewH / (2 * camera.zoom)
  const minX = halfW - CAMERA_OVERSCROLL
  const maxX = WORLD_WIDTH - halfW + CAMERA_OVERSCROLL
  const minY = halfH - CAMERA_OVERSCROLL
  const maxY = WORLD_HEIGHT - halfH + CAMERA_OVERSCROLL
  camera.x = minX >= maxX ? WORLD_WIDTH / 2 : Math.max(minX, Math.min(maxX, camera.x))
  camera.y = minY >= maxY ? WORLD_HEIGHT / 2 : Math.max(minY, Math.min(maxY, camera.y))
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
  previewUnitIds,
  selectedCampId,
  selectedBuildingId,
  dragBox,
  hoverCampId,
  buildGhost,
}) {
  clampCamera(camera, width, height)

  ctx.fillStyle = '#1d2219'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.scale(camera.zoom, camera.zoom)
  ctx.translate(-camera.x, -camera.y)

  // 1. Lush sunlit prehistoric terrain + gentle animated water ripples
  ctx.drawImage(terrainCanvas, 0, 0)
  drawWaterRipples(ctx, engine.time)

  // 2. Gatherable Resource Nodes (Food berry bushes, Wood trees, Stone outcrops)
  const hasSelectedForager = engine.units.some(
    (u) => selectedUnitIds.has(u.id) && u.type === 'forager',
  )
  for (const res of engine.resources || []) {
    if (res.amount <= 0) continue
    if (!fog.isExplored(res.x, res.y)) continue
    drawResourceNode(ctx, res, hasSelectedForager, engine.time)
  }

  // 3. Dotted territory rings & woven Dinosaur Nests (shown if explored or owned)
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

  // 4. Tech Buildings (Herbivore Enclosure, Sky Roost, Apex Arena)
  for (const b of engine.buildings || []) {
    const explored = fog.isExplored(b.x, b.y) || b.factionId === engine.localFactionId
    if (!explored) continue
    drawBuilding(ctx, b, engine, b.id === selectedBuildingId)
  }

  // 5. Rally line & faction flag for selected owned camp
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

  // 6. Ground combat & command effects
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

  // 7. Triceratops shield aura beneath visible allied/enemy trikes
  for (const u of engine.units) {
    if (u.type !== 'triceratops') continue
    if (u.factionId !== engine.localFactionId && !fog.isVisible(u.x, u.y)) continue
    const f = engine.getFaction(u.factionId)
    ctx.save()
    ctx.strokeStyle = f?.color || '#d97706'
    ctx.globalAlpha = 0.2 + Math.sin(engine.time * 3.5 + u.animPhase) * 0.05
    ctx.lineWidth = 2
    ctx.setLineDash([7, 7])
    ctx.beginPath()
    ctx.arc(u.x, u.y, UNIT_TYPES.triceratops.shieldRadius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 8. Ground Dinosaurs first, then flying Pteranodons on top with ground wing shadows!
  const visibleUnits = engine.units
    .filter((u) => u.factionId === engine.localFactionId || fog.isVisible(u.x, u.y))
    .sort((a, b) => {
      const fa = UNIT_TYPES[a.type]?.isFlying ? 1 : 0
      const fb = UNIT_TYPES[b.type]?.isFlying ? 1 : 0
      return fa !== fb ? fa - fb : a.y - b.y
    })
  for (const unit of visibleUnits) {
    const isSel = selectedUnitIds.has(unit.id) || Boolean(previewUnitIds?.has(unit.id))
    drawDinosaur(ctx, unit, engine, isSel)
  }

  // 9. Foreground combat effects (bites, hit sparks, death dust, floating resource popups)
  for (const fx of engine.effects) {
    if (
      (fx.type === 'bite' || fx.type === 'death' || fx.type === 'sparks') &&
      fog.isVisible(fx.x, fx.y)
    ) {
      drawEffect(ctx, fx)
    }
  }

  // 10. Real 3-stage smooth radial Fog of War overlay
  if (fog.canvas) {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(fog.canvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT)
    ctx.restore()
  }

  // 10b. Floating "+15 Food/Wood/Stone" drop-off popups drawn crisp above terrain/fog
  for (const fx of engine.effects) {
    if (fx.type === 'float_text') {
      drawEffect(ctx, fx)
    }
  }

  // 11. Translucent green/red building placement preview under cursor
  if (buildGhost && buildGhost.type) {
    const spec = BUILDING_TYPES[buildGhost.type]
    if (spec) {
      ctx.save()
      ctx.translate(buildGhost.x, buildGhost.y)
      // Outer placement clearance ring
      ctx.fillStyle = buildGhost.valid ? 'rgba(34, 197, 94, 0.24)' : 'rgba(239, 68, 68, 0.30)'
      ctx.strokeStyle = buildGhost.valid ? '#4ade80' : '#f87171'
      ctx.lineWidth = 2.6
      ctx.setLineDash([7, 5])
      ctx.beginPath()
      ctx.arc(0, 0, spec.radius + 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])

      // Inner translucent structure silhouette
      ctx.fillStyle = buildGhost.valid ? 'rgba(74, 222, 128, 0.32)' : 'rgba(248, 113, 113, 0.35)'
      ctx.beginPath()
      ctx.arc(0, 0, spec.radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      // Clear parchment status label
      ctx.font = '700 12px Georgia, serif'
      ctx.textAlign = 'center'
      const text = buildGhost.valid ? `${spec.name} (Click to Place)` : `${spec.name} — Blocked`
      const tw = ctx.measureText(text).width + 14
      ctx.fillStyle = buildGhost.valid ? 'rgba(20, 48, 26, 0.88)' : 'rgba(92, 20, 20, 0.9)'
      roundRect(ctx, -tw / 2, -spec.radius - 28, tw, 20, 5)
      ctx.fill()
      ctx.fillStyle = '#fef9e7'
      ctx.fillText(text, 0, -spec.radius - 14)
      ctx.restore()
    }
  }

  ctx.restore()

  // 12. Classic warm parchment RTS selection box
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

export function renderMinimap({ ctx, width, height, terrainCanvas, fog, engine, camera, viewW, viewH, quad = null }) {
  ctx.clearRect(0, 0, width, height)

  // Scaled terrain
  ctx.drawImage(terrainCanvas, 0, 0, width, height)

  const sx = width / WORLD_WIDTH
  const sy = height / WORLD_HEIGHT

  // Resource nodes on minimap (if explored)
  for (const r of engine.resources || []) {
    if (r.amount <= 0 || !fog.isExplored(r.x, r.y)) continue
    ctx.fillStyle = r.type === 'food' ? '#ef4444' : r.type === 'wood' ? '#166534' : '#cbd5e1'
    ctx.fillRect(r.x * sx - 1.2, r.y * sy - 1.2, 2.4, 2.4)
  }

  // Tech buildings on minimap (if explored)
  for (const b of engine.buildings || []) {
    if (!fog.isExplored(b.x, b.y) && b.factionId !== engine.localFactionId) continue
    const f = engine.getFaction(b.factionId)
    ctx.fillStyle = f?.color || '#d97706'
    ctx.fillRect(b.x * sx - 3, b.y * sy - 3, 6, 6)
  }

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

  // Tactical minimap pings (red for incoming attack waves, green for reinforcements)
  if (engine.minimapPings?.length) {
    const now = engine.time || 0
    for (const ping of engine.minimapPings) {
      if (ping.until <= now) continue
      const px = ping.x * sx
      const py = ping.y * sy
      const phase = ((now - ping.createdAt) * 1.8) % 1
      const r = 4 + phase * 18
      ctx.save()
      ctx.strokeStyle = ping.color || '#ef4444'
      ctx.globalAlpha = Math.max(0.15, 1 - phase)
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.arc(px, py, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = ping.color || '#ef4444'
      ctx.globalAlpha = 0.92
      ctx.beginPath()
      ctx.arc(px, py, 3.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  // Crisp white camera viewport frustum clamped cleanly inside the Minimap border
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.6
  if (quad && quad.length === 4) {
    ctx.beginPath()
    quad.forEach((p, idx) => {
      const mx = Math.max(1, Math.min(width - 1, p.x * sx))
      const my = Math.max(1, Math.min(height - 1, p.y * sy))
      if (idx === 0) ctx.moveTo(mx, my)
      else ctx.lineTo(mx, my)
    })
    ctx.closePath()
    ctx.stroke()
  } else {
    const rawX = (camera.x - viewW / (2 * camera.zoom)) * sx
    const rawY = (camera.y - viewH / (2 * camera.zoom)) * sy
    const rawW = (viewW / camera.zoom) * sx
    const rawH = (viewH / camera.zoom) * sy

    const x1 = Math.max(1, Math.min(width - 2, rawX))
    const y1 = Math.max(1, Math.min(height - 2, rawY))
    const x2 = Math.max(x1 + 4, Math.min(width - 1, rawX + rawW))
    const y2 = Math.max(y1 + 4, Math.min(height - 1, rawY + rawH))
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1)
  }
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
  const campSeed = typeof camp.id === 'number' ? camp.id : String(camp.id).length * 1.7
  const wave = Math.sin(engine.time * 4.5 + campSeed) * 3.5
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
  const isFlying = Boolean(spec.isFlying)
  if (isFlying) {
    // Dramatic soaring wing shadow cast far below on the sunlit ground
    const wingBeat = Math.sin(unit.animPhase) * 7
    ctx.save()
    ctx.translate(18, 22)
    ctx.rotate(unit.angle)
    ctx.fillStyle = 'rgba(18, 26, 12, 0.34)'
    ctx.beginPath()
    ctx.moveTo(14, 0)
    ctx.lineTo(-2, -26 + wingBeat * 0.4)
    ctx.lineTo(-10, -8)
    ctx.lineTo(-16, 0)
    ctx.lineTo(-10, 8)
    ctx.lineTo(-2, 26 - wingBeat * 0.4)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  ctx.save()
  ctx.rotate(unit.angle)
  ctx.translate(lunge, isFlying ? bob * 1.4 - 6 : bob)

  if (unit.type === 'forager') {
    drawForagerSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25, unit.carryType, unit.carryAmount)
  } else if (unit.type === 'raptor') {
    drawRaptorSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25, isWild)
  } else if (unit.type === 'triceratops') {
    drawTrikeSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25, isWild)
  } else if (unit.type === 'pteranodon') {
    drawPteranodonSprite(ctx, factionColor, unit.animPhase, unit.hitFlash > 0.25)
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

function drawResourceNode(ctx, res, highlightForWorker = false, time = 0) {
  const ratio = Math.max(0.32, res.amount / res.maxAmount)
  const accent = res.type === 'food' ? '#dc2626' : res.type === 'wood' ? '#65a30d' : '#cbd5e1'
  const label = res.type === 'food' ? 'Food' : res.type === 'wood' ? 'Wood' : 'Stone'

  ctx.save()
  ctx.translate(res.x, res.y)

  // Soft harvestable indicator ring when a Forager is selected so player immediately sees what to right-click
  if (highlightForWorker) {
    const pulse = 1 + Math.sin(time * 5 + res.x * 0.01) * 0.07
    ctx.save()
    ctx.strokeStyle = accent
    ctx.globalAlpha = 0.72
    ctx.lineWidth = 2.2
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.arc(0, 0, (res.radius + 9) * pulse, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  ctx.fillStyle = 'rgba(20, 28, 12, 0.34)'
  ctx.beginPath()
  ctx.ellipse(4, 5, res.radius * ratio, res.radius * 0.78 * ratio, 0, 0, Math.PI * 2)
  ctx.fill()

  if (res.type === 'food') {
    // Lush berry bush with bright crimson berries
    ctx.fillStyle = '#3f6a2e'
    ctx.beginPath()
    ctx.arc(-6, -3, 12 * ratio, 0, Math.PI * 2)
    ctx.arc(7, -2, 11 * ratio, 0, Math.PI * 2)
    ctx.arc(0, 6, 12 * ratio, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#243c19'
    ctx.lineWidth = 1.4
    ctx.stroke()
    ctx.fillStyle = '#ef4444'
    const berries = [[-7, -5], [5, -6], [8, 2], [-3, 6], [1, -1], [-1, -7]]
    for (const [bx, by] of berries) {
      ctx.beginPath()
      ctx.arc(bx * ratio, by * ratio, 3.1, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (res.type === 'wood') {
    // Tall prehistoric timber tree cluster
    ctx.fillStyle = '#6b4c2a'
    ctx.beginPath()
    ctx.arc(0, 0, 7 * ratio, 0, Math.PI * 2)
    ctx.fill()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      ctx.fillStyle = i % 2 === 0 ? '#2f5e2a' : '#3e7834'
      ctx.beginPath()
      ctx.arc(Math.cos(a) * 11 * ratio, Math.sin(a) * 11 * ratio, 10 * ratio, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#538f3d'
    ctx.beginPath()
    ctx.arc(-2, -2, 8 * ratio, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Quarriable pale limestone rock outcrop
    ctx.fillStyle = '#a8a296'
    ctx.strokeStyle = '#47443d'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(-18 * ratio, -4 * ratio)
    ctx.lineTo(-8 * ratio, -16 * ratio)
    ctx.lineTo(12 * ratio, -12 * ratio)
    ctx.lineTo(18 * ratio, 4 * ratio)
    ctx.lineTo(6 * ratio, 15 * ratio)
    ctx.lineTo(-14 * ratio, 11 * ratio)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(250, 246, 234, 0.55)'
    ctx.beginPath()
    ctx.moveTo(-12 * ratio, -4 * ratio)
    ctx.lineTo(-5 * ratio, -12 * ratio)
    ctx.lineTo(8 * ratio, -8 * ratio)
    ctx.lineTo(0, 2 * ratio)
    ctx.closePath()
    ctx.fill()
  }

  // Clear parchment resource badge showing resource type + remaining amount
  const text = `${label} ${Math.ceil(res.amount)}`
  ctx.font = '700 10px Georgia, serif'
  ctx.textAlign = 'center'
  const tw = ctx.measureText(text).width + 16
  ctx.fillStyle = 'rgba(241, 228, 198, 0.88)'
  ctx.strokeStyle = accent
  ctx.lineWidth = 1.3
  roundRect(ctx, -tw / 2, res.radius + 3, tw, 15, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(-tw / 2 + 6, res.radius + 10.5, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#2b1f12'
  ctx.fillText(text, 4, res.radius + 14)

  ctx.restore()
}

function drawBuilding(ctx, b, engine, isSelected) {
  const spec = BUILDING_TYPES[b.type]
  const faction = engine.getFaction(b.factionId)
  const color = faction?.color || '#d97706'
  const r = spec?.radius || 40

  ctx.save()
  ctx.translate(b.x, b.y)

  if (isSelected) {
    ctx.strokeStyle = '#fef08a'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(0, 0, r + 8, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.globalAlpha = b.completed ? 1 : 0.55 + b.progress * 0.45

  // Ground shadow
  ctx.fillStyle = 'rgba(20, 28, 12, 0.38)'
  ctx.beginPath()
  ctx.ellipse(5, 6, r + 3, r, 0, 0, Math.PI * 2)
  ctx.fill()

  if (b.type === 'enclosure') {
    // Herbivore Enclosure: wooden fenced paddock with hay bedding & feeding trough
    ctx.fillStyle = '#7f6944'
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#62783c'
    ctx.beginPath()
    ctx.arc(0, 0, r - 6, 0, Math.PI * 2)
    ctx.fill()

    // Golden hay patch inside paddock
    ctx.fillStyle = '#c8a656'
    ctx.beginPath()
    ctx.ellipse(-8, 7, 13, 9, 0.25, 0, Math.PI * 2)
    ctx.fill()

    // Wooden feeding trough filled with greens & berries
    ctx.fillStyle = '#5a3a1e'
    ctx.strokeStyle = '#2b1b0c'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.roundRect(2, -13, 18, 10, 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#4e8a38'
    ctx.fillRect(4, -11, 14, 6)

    // Timber fence rails & posts around perimeter
    ctx.strokeStyle = '#8b5e34'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.arc(0, 0, r - 3, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.fillStyle = i % 2 === 0 ? '#5c3b1e' : '#7a5029'
      ctx.strokeStyle = '#2b1b0c'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3), 4.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    // Faction banner cloth draped on gate
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(-14, -14, 12, 10, 2)
    ctx.fill()
    ctx.strokeStyle = '#fef3c7'
    ctx.lineWidth = 1
    ctx.stroke()
  } else if (b.type === 'roost') {
    // Sky Roost: tiered rocky cliff spire with woven eyrie nest & perch beams
    ctx.fillStyle = '#6c665b'
    ctx.strokeStyle = '#332f28'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const rad = r * (i % 2 === 0 ? 1.02 : 0.86)
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad)
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    // Upper sunlit cliff shelf
    ctx.fillStyle = '#8d8677'
    ctx.beginPath()
    ctx.arc(-3, -3, r * 0.68, 0, Math.PI * 2)
    ctx.fill()

    // Crossed wooden perch beams
    ctx.strokeStyle = '#6b4724'
    ctx.lineWidth = 4.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-22, -10)
    ctx.lineTo(22, 10)
    ctx.moveTo(-20, 12)
    ctx.lineTo(20, -12)
    ctx.stroke()

    // Woven twig cliffside nest & sky-eggs
    ctx.fillStyle = '#7d5b34'
    ctx.beginPath()
    ctx.arc(0, 0, 15, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#4e3c22'
    ctx.beginPath()
    ctx.arc(0, 0, 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#e7f1ec'
    ctx.beginPath()
    ctx.ellipse(-4, -2, 3.6, 5, -0.3, 0, Math.PI * 2)
    ctx.ellipse(4, 2, 3.6, 5, 0.3, 0, Math.PI * 2)
    ctx.fill()

    // Faction wing-pennant
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(14, -22)
    ctx.lineTo(30, -16)
    ctx.lineTo(14, -10)
    ctx.closePath()
    ctx.fill()
  } else {
    // Apex Arena: bone-arched volcanic crater colosseum
    ctx.fillStyle = '#524b43'
    ctx.strokeStyle = '#25211c'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Dark volcanic sand pit with subtle glowing magma fissures
    const pit = ctx.createRadialGradient(0, 0, 4, 0, 0, r - 11)
    pit.addColorStop(0, '#7c3318')
    pit.addColorStop(0.55, '#593322')
    pit.addColorStop(1, '#3b2820')
    ctx.fillStyle = pit
    ctx.beginPath()
    ctx.arc(0, 0, r - 11, 0, Math.PI * 2)
    ctx.fill()

    // Glowing ember cracks inside crater
    ctx.strokeStyle = 'rgba(255, 138, 42, 0.72)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(-14, -6)
    ctx.lineTo(0, 2)
    ctx.lineTo(15, -5)
    ctx.moveTo(0, 2)
    ctx.lineTo(-4, 16)
    ctx.stroke()

    // Massive curved ivory rib-bone arches around crater rim
    ctx.strokeStyle = '#efe5c8'
    ctx.lineWidth = 4.2
    ctx.lineCap = 'round'
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25
      ctx.save()
      ctx.rotate(a)
      ctx.beginPath()
      ctx.moveTo(r - 4, -8)
      ctx.quadraticCurveTo(r - 18, 0, r - 4, 8)
      ctx.stroke()
      ctx.restore()
    }

    // Faction war-ring accent
    ctx.strokeStyle = color
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.arc(0, 0, r - 3, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.globalAlpha = 1

  // Construction progress bar or HP bar
  const barW = 58
  const bx = -barW / 2
  const by = -r - 14
  ctx.fillStyle = '#1b140d'
  ctx.fillRect(bx - 1, by - 1, barW + 2, 7)
  if (!b.completed) {
    ctx.fillStyle = '#f59e0b'
    ctx.fillRect(bx, by, barW * b.progress, 5)
  } else {
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(bx, by, barW * Math.max(0, b.hp / b.maxHp), 5)
  }

  // Name badge
  ctx.font = '700 11px Georgia, serif'
  ctx.textAlign = 'center'
  const label = b.completed ? spec.shortName : `${spec.shortName} ${Math.round(b.progress * 100)}%`
  const tw = ctx.measureText(label).width + 12
  ctx.fillStyle = 'rgba(241, 228, 198, 0.92)'
  ctx.strokeStyle = color
  ctx.lineWidth = 1.4
  roundRect(ctx, -tw / 2, r + 6, tw, 18, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#2c2013'
  ctx.fillText(label, 0, r + 19)

  ctx.restore()
}

function drawForagerSprite(ctx, factionColor, phase, hit, carryType, carryAmount) {
  const wag = Math.sin(phase) * 3.5
  ctx.fillStyle = hit ? '#ffffff' : '#6c8c42'
  ctx.strokeStyle = '#243016'
  ctx.lineWidth = 1.2

  // Nimble tail
  ctx.beginPath()
  ctx.moveTo(-4, -2.5)
  ctx.lineTo(-16, wag)
  ctx.lineTo(-4, 2.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Small Compsognathus body & head
  ctx.beginPath()
  ctx.ellipse(0, 0, 7, 4.5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.beginPath()
  ctx.ellipse(9, 0, 4.5, 3, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Faction bandana/saddle
  ctx.fillStyle = factionColor
  ctx.fillRect(-3, -3.2, 6, 6.4)

  // Carried resource bundle in jaws (clearly visible on returning Foragers!)
  if (carryAmount > 0 && carryType) {
    if (carryType === 'food') {
      ctx.fillStyle = '#ef4444'
      ctx.strokeStyle = '#450a0a'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(14, -1.5, 3.2, 0, Math.PI * 2)
      ctx.arc(15.5, 2, 2.8, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    } else if (carryType === 'wood') {
      ctx.fillStyle = '#8b5a2b'
      ctx.strokeStyle = '#3b2109'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(11, -4.5, 6.5, 9, 2)
      ctx.fill()
      ctx.stroke()
    } else {
      ctx.fillStyle = '#e5e7eb'
      ctx.strokeStyle = '#374151'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(14.5, 0, 4.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }
}

export function drawWaterRipples(ctx, time) {
  ctx.save()
  for (let i = 0; i < WATER_PONDS.length; i++) {
    const p = WATER_PONDS[i]
    const phase = (time * 0.45 + i * 0.37) % 1
    const alpha = Math.sin(phase * Math.PI) * 0.32
    ctx.strokeStyle = `rgba(235, 252, 246, ${alpha.toFixed(3)})`
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.ellipse(
      p.x - p.rx * 0.12,
      p.y - p.ry * 0.08,
      p.rx * (0.28 + phase * 0.48),
      p.ry * (0.28 + phase * 0.48),
      0,
      0.3,
      2.6,
    )
    ctx.stroke()

    // Second gentle sun sparkle shimmer
    const glint = 0.25 + Math.sin(time * 2.8 + i * 1.9) * 0.18
    ctx.fillStyle = `rgba(255, 252, 224, ${glint.toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(
      p.x + Math.sin(time * 0.6 + i) * p.rx * 0.25,
      p.y + Math.cos(time * 0.5 + i) * p.ry * 0.2,
      6,
      2.2,
      -0.2,
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }
  ctx.restore()
}

export function drawPteranodonSprite(ctx, factionColor, phase, hit) {
  const flap = Math.sin(phase) * 7
  // Wide leathery wings
  ctx.fillStyle = hit ? '#ffffff' : '#8c6943'
  ctx.strokeStyle = '#2b1e10'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(10, 0)
  ctx.lineTo(1, -24 + flap * 0.45)
  ctx.lineTo(-8, -14 + flap * 0.25)
  ctx.lineTo(-11, -4)
  ctx.lineTo(-11, 4)
  ctx.lineTo(-8, 14 - flap * 0.25)
  ctx.lineTo(1, 24 - flap * 0.45)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Faction wing war-stripes
  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.moveTo(3, -15 + flap * 0.3)
  ctx.lineTo(-3, -18 + flap * 0.35)
  ctx.lineTo(-5, -8)
  ctx.lineTo(1, -7)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(3, 15 - flap * 0.3)
  ctx.lineTo(-3, 18 - flap * 0.35)
  ctx.lineTo(-5, 8)
  ctx.lineTo(1, 7)
  ctx.closePath()
  ctx.fill()

  // Pointed beak & head crest
  ctx.fillStyle = hit ? '#ffffff' : '#b48a5a'
  ctx.beginPath()
  ctx.moveTo(22, 0)
  ctx.lineTo(4, -3.5)
  ctx.lineTo(-9, 0)
  ctx.lineTo(4, 3.5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = factionColor
  ctx.beginPath()
  ctx.moveTo(-1, -1.6)
  ctx.lineTo(-10, 0)
  ctx.lineTo(-1, 1.6)
  ctx.closePath()
  ctx.fill()
}

export function drawRaptorSprite(ctx, factionColor, phase, hit, isWild) {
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

export function drawTrikeSprite(ctx, factionColor, phase, hit, isWild) {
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

export function drawTrexSprite(ctx, factionColor, phase, hit) {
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
    // Double-ring animated ground click ping
    const r1 = fx.type === 'attack_marker' ? 28 * (1 - t * 0.6) : 6 + 26 * t
    const r2 = fx.type === 'attack_marker' ? 14 * (1 - t * 0.4) : 4 + 14 * t
    ctx.strokeStyle = fx.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r1, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = alpha * 0.65
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r2, 0, Math.PI * 2)
    ctx.stroke()
  } else if (fx.type === 'sparks') {
    const count = fx.count || 6
    ctx.strokeStyle = fx.color || '#fef08a'
    ctx.globalAlpha = alpha
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    for (let i = 0; i < count; i++) {
      const a = (fx.seed || 0) + (i / count) * Math.PI * 2
      const inner = 4 + t * 12
      const outer = 9 + t * 22
      ctx.beginPath()
      ctx.moveTo(fx.x + Math.cos(a) * inner, fx.y + Math.sin(a) * inner)
      ctx.lineTo(fx.x + Math.cos(a) * outer, fx.y + Math.sin(a) * outer)
      ctx.stroke()
    }
  } else if (fx.type === 'float_text') {
    const rise = t * 34
    ctx.globalAlpha = Math.min(1, alpha * 1.4)
    ctx.font = '700 13px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 3.2
    ctx.strokeStyle = 'rgba(26, 18, 8, 0.92)'
    ctx.strokeText(fx.text, fx.x, fx.y - rise)
    ctx.fillStyle = fx.color || '#fef08a'
    ctx.fillText(fx.text, fx.x, fx.y - rise)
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
