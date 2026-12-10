import * as THREE from 'three'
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

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const PTERANODON_ALTITUDE = 55

// Hook for swapping in external Tripo3D / Meshy .glb models later
const EXTERNAL_GLB_MODELS = new Map()
export function registerExternalDinoModel(unitType, gltfScene) {
  EXTERNAL_GLB_MODELS.set(unitType, gltfScene)
}

function makeHpBarTexture(ratio, colorHex) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 10
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1b140d'
  ctx.fillRect(0, 0, 64, 10)
  ctx.fillStyle = colorHex || (ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444')
  ctx.fillRect(2, 2, Math.max(0, Math.round(60 * ratio)), 6)
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  return tex
}

function makeFloatTextSprite(text, color) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.font = 'bold 30px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 6
  ctx.strokeStyle = 'rgba(24, 16, 8, 0.92)'
  ctx.strokeText(text, 128, 34)
  ctx.fillStyle = color || '#fef08a'
  ctx.fillText(text, 128, 34)
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(92, 23, 1)
  return sprite
}

function makeLabelSprite(text, borderColor = '#8a6a3a', bgColor = 'rgba(241, 228, 198, 0.92)') {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 48
  const ctx = c.getContext('2d')
  ctx.font = 'bold 20px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const w = Math.min(244, ctx.measureText(text).width + 28)
  const x = (256 - w) / 2
  ctx.fillStyle = bgColor
  ctx.strokeStyle = borderColor
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(x, 6, w, 36, 8)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#2b1f12'
  ctx.fillText(text, 128, 25)
  const tex = new THREE.CanvasTexture(c)
  tex.minFilter = THREE.LinearFilter
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(96, 18, 1)
  return sprite
}

// ==================== MODULAR 3D DINOSAUR FACTORY ====================
function createStylizedDinoMesh(unitType, factionHex, isWild = false) {
  // If an external .glb scene was registered for this unit type, clone & return it
  if (EXTERNAL_GLB_MODELS.has(unitType)) {
    const clone = EXTERNAL_GLB_MODELS.get(unitType).clone(true)
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true
        child.receiveShadow = true
      }
    })
    return { rig: clone, parts: {} }
  }

  const rig = new THREE.Group()
  const teamMat = new THREE.MeshStandardMaterial({
    color: factionHex,
    roughness: 0.45,
    metalness: 0.1,
  })
  const ivoryMat = new THREE.MeshStandardMaterial({ color: '#f5edd6', roughness: 0.4 })
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#fef08a' })
  const parts = {}

  const addPart = (mesh, parent = rig) => {
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  if (unitType === 'forager') {
    // Small agile Compsognathus worker facing +X
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#6b8e3e', roughness: 0.72 })
    const body = addPart(new THREE.Mesh(new THREE.BoxGeometry(11, 7, 7), bodyMat))
    body.position.set(0, 7, 0)

    const saddle = addPart(new THREE.Mesh(new THREE.BoxGeometry(6, 7.6, 7.6), teamMat))
    saddle.position.set(-0.5, 7.4, 0)

    const head = addPart(new THREE.Mesh(new THREE.BoxGeometry(7, 5, 5), bodyMat))
    head.position.set(8, 10.5, 0)

    const tail = new THREE.Group()
    tail.position.set(-5.5, 7, 0)
    const tailMesh = addPart(new THREE.Mesh(new THREE.ConeGeometry(2.6, 14, 5), bodyMat), tail)
    tailMesh.rotation.z = Math.PI / 2
    tailMesh.position.set(-7, 0.5, 0)
    rig.add(tail)
    parts.tail = tail

    const legGeo = new THREE.BoxGeometry(2.8, 6.5, 2.4)
    const legL = addPart(new THREE.Mesh(legGeo, bodyMat))
    legL.position.set(0, 3.2, 2.6)
    const legR = addPart(new THREE.Mesh(legGeo, bodyMat))
    legR.position.set(0, 3.2, -2.6)
    parts.legL = legL
    parts.legR = legR

    // Carried resource crate/bundle (toggled when carrying Food/Wood/Stone)
    const carryMesh = addPart(
      new THREE.Mesh(
        new THREE.DodecahedronGeometry(4.2, 0),
        new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#ef4444',
          emissiveIntensity: 0.35,
          roughness: 0.4,
        }),
      ),
    )
    carryMesh.position.set(13, 10, 0)
    carryMesh.visible = false
    parts.carryMesh = carryMesh
  } else if (unitType === 'raptor') {
    // Sleek forward-leaning pack hunter facing +X
    const skin = isWild ? '#8a6b44' : '#4f6d34'
    const bodyMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.65 })
    const torso = addPart(new THREE.Mesh(new THREE.BoxGeometry(16, 8, 8.5), bodyMat))
    torso.position.set(0, 10.5, 0)
    torso.rotation.z = -0.18

    const saddle = addPart(new THREE.Mesh(new THREE.BoxGeometry(9, 8.8, 9.2), teamMat))
    saddle.position.set(-1, 11.2, 0)
    saddle.rotation.z = -0.18

    const neck = addPart(new THREE.Mesh(new THREE.BoxGeometry(6, 7, 5.5), bodyMat))
    neck.position.set(8.5, 13.5, 0)
    neck.rotation.z = -0.45

    const head = addPart(new THREE.Mesh(new THREE.BoxGeometry(10.5, 5, 5.4), bodyMat))
    head.position.set(14.5, 15.5, 0)

    const crest = addPart(new THREE.Mesh(new THREE.BoxGeometry(6, 2.2, 1.8), teamMat))
    crest.position.set(13, 18.5, 0)

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 6), eyeMat)
    eyeL.position.set(16.5, 16.5, 2.5)
    const eyeR = eyeL.clone()
    eyeR.position.z = -2.5
    rig.add(eyeL, eyeR)

    const tail = new THREE.Group()
    tail.position.set(-8, 11, 0)
    const tailMesh = addPart(new THREE.Mesh(new THREE.ConeGeometry(3.4, 22, 5), bodyMat), tail)
    tailMesh.rotation.z = Math.PI / 2
    tailMesh.position.set(-11, 0.8, 0)
    rig.add(tail)
    parts.tail = tail

    const legGeo = new THREE.BoxGeometry(4, 10, 3)
    const legL = addPart(new THREE.Mesh(legGeo, bodyMat))
    legL.position.set(-1, 5, 4.2)
    const legR = addPart(new THREE.Mesh(legGeo, bodyMat))
    legR.position.set(-1, 5, -4.2)
    parts.legL = legL
    parts.legR = legR
  } else if (unitType === 'triceratops') {
    // Heavy quad-legged armored tank facing +X
    const skin = isWild ? '#7c654c' : '#726655'
    const bodyMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.78 })
    const frillMat = new THREE.MeshStandardMaterial({ color: '#5c5244', roughness: 0.72 })

    const body = addPart(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 18), bodyMat))
    body.position.set(-2, 12, 0)

    const blanket = addPart(new THREE.Mesh(new THREE.BoxGeometry(15, 14.8, 19), teamMat))
    blanket.position.set(-3, 12.6, 0)

    // Wide armored frill & horned head
    const frill = addPart(new THREE.Mesh(new THREE.CylinderGeometry(12, 11, 4, 7), frillMat))
    frill.rotation.z = Math.PI / 2 - 0.35
    frill.position.set(11, 16.5, 0)

    const frillTrim = addPart(new THREE.Mesh(new THREE.TorusGeometry(10.5, 1.3, 6, 12, Math.PI), teamMat))
    frillTrim.rotation.y = Math.PI / 2
    frillTrim.rotation.x = -0.3
    frillTrim.position.set(11.5, 17, 0)

    const snout = addPart(new THREE.Mesh(new THREE.BoxGeometry(11, 9, 10), bodyMat))
    snout.position.set(17.5, 12.5, 0)

    // 3 iconic ivory horns
    const hornGeo = new THREE.ConeGeometry(1.5, 12, 6)
    const hornL = addPart(new THREE.Mesh(hornGeo, ivoryMat))
    hornL.rotation.z = -Math.PI / 2 + 0.18
    hornL.position.set(22, 17.5, 5)
    const hornR = addPart(new THREE.Mesh(hornGeo, ivoryMat))
    hornR.rotation.z = -Math.PI / 2 + 0.18
    hornR.position.set(22, 17.5, -5)
    const noseHorn = addPart(new THREE.Mesh(new THREE.ConeGeometry(1.4, 7, 6), ivoryMat))
    noseHorn.rotation.z = -Math.PI / 2 + 0.55
    noseHorn.position.set(23.5, 14.5, 0)

    const tail = new THREE.Group()
    tail.position.set(-14, 11, 0)
    const tailMesh = addPart(new THREE.Mesh(new THREE.ConeGeometry(4.5, 15, 6), bodyMat), tail)
    tailMesh.rotation.z = Math.PI / 2
    tailMesh.position.set(-7.5, -0.5, 0)
    rig.add(tail)
    parts.tail = tail

    const legGeo = new THREE.BoxGeometry(5.2, 9.5, 4.8)
    const legFL = addPart(new THREE.Mesh(legGeo, bodyMat))
    legFL.position.set(6, 4.8, 7.5)
    const legFR = addPart(new THREE.Mesh(legGeo, bodyMat))
    legFR.position.set(6, 4.8, -7.5)
    const legBL = addPart(new THREE.Mesh(legGeo, bodyMat))
    legBL.position.set(-9, 4.8, 7.5)
    const legBR = addPart(new THREE.Mesh(legGeo, bodyMat))
    legBR.position.set(-9, 4.8, -7.5)
    parts.legL = legFL
    parts.legR = legFR
    parts.legBL = legBL
    parts.legBR = legBR

    // Translucent ground shield aura ring around Triceratops
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(UNIT_TYPES.triceratops.shieldRadius - 3, UNIT_TYPES.triceratops.shieldRadius, 36),
      new THREE.MeshBasicMaterial({
        color: factionHex,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    aura.rotation.x = -Math.PI / 2
    aura.position.y = 0.7
    rig.add(aura)
  } else if (unitType === 'pteranodon') {
    // Flying Pteranodon hovering high at Y = 55 with articulated flapping wings
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#9c774d', roughness: 0.62 })
    const wingMat = new THREE.MeshStandardMaterial({
      color: '#b48a5a',
      roughness: 0.68,
      side: THREE.DoubleSide,
    })

    const flyer = new THREE.Group()
    flyer.position.y = PTERANODON_ALTITUDE
    rig.add(flyer)
    parts.flyer = flyer

    const torso = addPart(new THREE.Mesh(new THREE.ConeGeometry(4.5, 16, 6), bodyMat), flyer)
    torso.rotation.z = -Math.PI / 2
    torso.position.set(0, 0, 0)

    const beak = addPart(new THREE.Mesh(new THREE.ConeGeometry(2.8, 16, 5), bodyMat), flyer)
    beak.rotation.z = -Math.PI / 2
    beak.position.set(14, 1, 0)

    const headCrest = addPart(new THREE.Mesh(new THREE.ConeGeometry(2.6, 12, 4), teamMat), flyer)
    headCrest.rotation.z = Math.PI / 2 - 0.15
    headCrest.position.set(-2, 3.2, 0)

    // Left Wing pivot
    const wingL = new THREE.Group()
    wingL.position.set(2, 0, 3)
    const wingLMesh = addPart(new THREE.Mesh(new THREE.BoxGeometry(11, 1.2, 24), wingMat), wingL)
    wingLMesh.position.set(-2, 0, 12)
    const stripeL = addPart(new THREE.Mesh(new THREE.BoxGeometry(5, 1.5, 16), teamMat), wingL)
    stripeL.position.set(-1, 0.2, 10)
    flyer.add(wingL)
    parts.wingL = wingL

    // Right Wing pivot
    const wingR = new THREE.Group()
    wingR.position.set(2, 0, -3)
    const wingRMesh = addPart(new THREE.Mesh(new THREE.BoxGeometry(11, 1.2, 24), wingMat), wingR)
    wingRMesh.position.set(-2, 0, -12)
    const stripeR = addPart(new THREE.Mesh(new THREE.BoxGeometry(5, 1.5, 16), teamMat), wingR)
    stripeR.position.set(-1, 0.2, -10)
    flyer.add(wingR)
    parts.wingR = wingR
  } else {
    // T-Rex: towering apex predator facing +X
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#556335', roughness: 0.66 })
    const bellyMat = new THREE.MeshStandardMaterial({ color: '#8a8c57', roughness: 0.72 })

    const torso = addPart(new THREE.Mesh(new THREE.BoxGeometry(28, 17, 17), bodyMat))
    torso.position.set(-2, 22, 0)
    torso.rotation.z = -0.14

    const harness = addPart(new THREE.Mesh(new THREE.BoxGeometry(16, 18, 18.2), teamMat))
    harness.position.set(-2, 22.8, 0)
    harness.rotation.z = -0.14

    const head = addPart(new THREE.Mesh(new THREE.BoxGeometry(19, 12, 13), bodyMat))
    head.position.set(17, 30, 0)

    const jaw = addPart(new THREE.Mesh(new THREE.BoxGeometry(15, 4.5, 11), bellyMat))
    jaw.position.set(17.5, 22.8, 0)
    parts.jaw = jaw

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 6), eyeMat)
    eyeL.position.set(20, 32.5, 6.2)
    const eyeR = eyeL.clone()
    eyeR.position.z = -6.2
    rig.add(eyeL, eyeR)

    const tail = new THREE.Group()
    tail.position.set(-15, 22, 0)
    const tailMesh = addPart(new THREE.Mesh(new THREE.ConeGeometry(7.2, 36, 6), bodyMat), tail)
    tailMesh.rotation.z = Math.PI / 2
    tailMesh.position.set(-18, 1, 0)
    rig.add(tail)
    parts.tail = tail

    const legGeo = new THREE.BoxGeometry(8, 18, 6.5)
    const legL = addPart(new THREE.Mesh(legGeo, bodyMat))
    legL.position.set(-3, 9, 7.8)
    const legR = addPart(new THREE.Mesh(legGeo, bodyMat))
    legR.position.set(-3, 9, -7.8)
    parts.legL = legL
    parts.legR = legR
  }

  return { rig, parts }
}

// ==================== 3D CAMP NEST & TECH BUILDING FACTORIES ====================
function createCampNest3D(camp) {
  const group = new THREE.Group()
  group.position.set(camp.x, 0, camp.y)

  const twigMat = new THREE.MeshStandardMaterial({ color: '#78542e', roughness: 0.88 })
  const mossMat = new THREE.MeshStandardMaterial({ color: '#4c572d', roughness: 0.9 })
  const eggMat = new THREE.MeshStandardMaterial({ color: '#f3e7c6', roughness: 0.45 })
  const poleMat = new THREE.MeshStandardMaterial({ color: '#4a3118', roughness: 0.85 })

  // Woven outer twig torus rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(CAMP_BASE_RADIUS - 8, 10, 8, 18), twigMat)
  rim.rotation.x = Math.PI / 2
  rim.position.y = 7
  rim.castShadow = true
  rim.receiveShadow = true
  group.add(rim)

  // Inner mossy bowl
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(CAMP_BASE_RADIUS - 12, CAMP_BASE_RADIUS - 6, 6, 16), mossMat)
  bowl.position.y = 3
  bowl.receiveShadow = true
  group.add(bowl)

  // 3 giant speckled dinosaur eggs
  const eggCoords = [
    [-11, -7, -0.25],
    [11, -5, 0.3],
    [0, 10, 0.08],
  ]
  for (const [ex, ez, rot] of eggCoords) {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 10), eggMat)
    egg.scale.set(0.88, 1.32, 0.88)
    egg.position.set(ex, 11, ez)
    egg.rotation.z = rot
    egg.castShadow = true
    egg.receiveShadow = true
    group.add(egg)
  }

  // Wooden banner pole & fluttering flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 68, 6), poleMat)
  pole.position.set(CAMP_BASE_RADIUS - 8, 34, -(CAMP_BASE_RADIUS - 12))
  pole.castShadow = true
  group.add(pole)

  const flagMat = new THREE.MeshStandardMaterial({
    color: '#8b7355',
    roughness: 0.55,
    side: THREE.DoubleSide,
  })
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(34, 18, 4, 1), flagMat)
  flag.position.set(CAMP_BASE_RADIUS + 9, 58, -(CAMP_BASE_RADIUS - 12))
  flag.castShadow = true
  group.add(flag)

  // Territory radius ring on ground
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#e5d4a6',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const territoryRing = new THREE.Mesh(
    new THREE.RingGeometry(CAMP_CAPTURE_RADIUS - 3, CAMP_CAPTURE_RADIUS, 48),
    ringMat,
  )
  territoryRing.rotation.x = -Math.PI / 2
  territoryRing.position.y = 0.8
  group.add(territoryRing)

  // Selection ring
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(CAMP_BASE_RADIUS + 6, CAMP_BASE_RADIUS + 11, 36),
    new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide, depthWrite: false }),
  )
  selRing.rotation.x = -Math.PI / 2
  selRing.position.y = 1.0
  selRing.visible = false
  group.add(selRing)

  // Capture progress ring (rebuilt dynamically via geometry scale/arc when capturing)
  const capMat = new THREE.MeshBasicMaterial({
    color: '#2563eb',
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const capRing = new THREE.Mesh(
    new THREE.RingGeometry(CAMP_BASE_RADIUS + 13, CAMP_BASE_RADIUS + 20, 36),
    capMat,
  )
  capRing.rotation.x = -Math.PI / 2
  capRing.position.y = 1.1
  capRing.visible = false
  group.add(capRing)

  // Floating camp label
  const label = makeLabelSprite(camp.name)
  label.position.set(0, 48, CAMP_BASE_RADIUS + 8)
  group.add(label)

  // Floating HP bar
  const hpMat = new THREE.SpriteMaterial({
    map: makeHpBarTexture(1),
    transparent: true,
    depthTest: false,
  })
  const hpSprite = new THREE.Sprite(hpMat)
  hpSprite.scale.set(58, 9, 1)
  hpSprite.position.set(0, 74, 0)
  group.add(hpSprite)

  return {
    group,
    flag,
    flagMat,
    ringMat,
    selRing,
    capRing,
    capMat,
    hpSprite,
    hpMat,
    lastOwner: undefined,
    lastHpBucket: 10,
    lastCapBucket: -1,
  }
}

function createTechBuilding3D(b, factionHex) {
  const spec = BUILDING_TYPES[b.type]
  const r = spec?.radius || 40
  const group = new THREE.Group()
  group.position.set(b.x, 0, b.y)

  const woodMat = new THREE.MeshStandardMaterial({ color: '#6e4722', roughness: 0.85 })
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7a7468', roughness: 0.88 })
  const teamMat = new THREE.MeshStandardMaterial({ color: factionHex, roughness: 0.45 })
  const structure = new THREE.Group()
  group.add(structure)

  if (b.type === 'enclosure') {
    // Herbivore Enclosure: wooden fenced paddock + hay bedding + feeding trough
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r + 3, 3, 18),
      new THREE.MeshStandardMaterial({ color: '#6e7e3e', roughness: 0.92 }),
    )
    floor.position.y = 1.5
    floor.receiveShadow = true
    structure.add(floor)

    const hay = new THREE.Mesh(
      new THREE.CylinderGeometry(13, 16, 4, 8),
      new THREE.MeshStandardMaterial({ color: '#cfa953', roughness: 0.95 }),
    )
    hay.position.set(-9, 4, 7)
    structure.add(hay)

    // Feeding trough
    const trough = new THREE.Mesh(new THREE.BoxGeometry(20, 7, 10), woodMat)
    trough.position.set(10, 5.5, -8)
    trough.castShadow = true
    structure.add(trough)

    // Wooden fence posts & rails
    const postGeo = new THREE.CylinderGeometry(2.2, 2.5, 18, 6)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const post = new THREE.Mesh(postGeo, woodMat)
      post.position.set(Math.cos(a) * (r - 3), 9, Math.sin(a) * (r - 3))
      post.castShadow = true
      structure.add(post)
    }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(r - 3, 1.8, 6, 20), woodMat)
    rail.rotation.x = Math.PI / 2
    rail.position.y = 12
    rail.castShadow = true
    structure.add(rail)

    const banner = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 2), teamMat)
    banner.position.set(0, 14, -r + 2)
    banner.castShadow = true
    structure.add(banner)
  } else if (b.type === 'roost') {
    // Sky Roost: towering rocky cliff spire + timber perch + cliffside nest
    const baseRock = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r, 34, 7), stoneMat)
    baseRock.position.y = 17
    baseRock.castShadow = true
    baseRock.receiveShadow = true
    structure.add(baseRock)

    const upperSpire = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.42, r * 0.62, 26, 7),
      new THREE.MeshStandardMaterial({ color: '#91897a', roughness: 0.84 }),
    )
    upperSpire.position.set(-2, 42, -2)
    upperSpire.castShadow = true
    structure.add(upperSpire)

    // Crossed wooden landing perches
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(56, 3.5, 4.5), woodMat)
    beam1.position.set(0, 54, 0)
    beam1.rotation.y = 0.45
    beam1.castShadow = true
    const beam2 = beam1.clone()
    beam2.rotation.y = -0.45
    structure.add(beam1, beam2)

    const eyrie = new THREE.Mesh(new THREE.TorusGeometry(13, 4.5, 6, 12), woodMat)
    eyrie.rotation.x = Math.PI / 2
    eyrie.position.set(0, 56, 0)
    structure.add(eyrie)

    const pennant = new THREE.Mesh(new THREE.ConeGeometry(8, 22, 3), teamMat)
    pennant.rotation.z = -Math.PI / 2
    pennant.position.set(16, 62, 0)
    structure.add(pennant)
  } else {
    // Apex Arena: volcanic stone crater with glowing lava pit & curved ivory bone arches
    const crater = new THREE.Mesh(
      new THREE.TorusGeometry(r - 7, 11, 8, 18),
      new THREE.MeshStandardMaterial({ color: '#534b42', roughness: 0.9 }),
    )
    crater.rotation.x = Math.PI / 2
    crater.position.y = 9
    crater.castShadow = true
    crater.receiveShadow = true
    structure.add(crater)

    const lava = new THREE.Mesh(
      new THREE.CylinderGeometry(r - 12, r - 12, 4, 16),
      new THREE.MeshStandardMaterial({
        color: '#b83d14',
        emissive: '#ff5a1f',
        emissiveIntensity: 0.65,
        roughness: 0.5,
      }),
    )
    lava.position.y = 2
    structure.add(lava)

    // Towering curved ivory rib-bone arches
    const boneMat = new THREE.MeshStandardMaterial({ color: '#f2e8cc', roughness: 0.42 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const rib = new THREE.Mesh(new THREE.TorusGeometry(16, 2.5, 6, 10, Math.PI * 0.72), boneMat)
      rib.position.set(Math.cos(a) * (r - 12), 16, Math.sin(a) * (r - 12))
      rib.rotation.y = -a + Math.PI / 2
      rib.castShadow = true
      structure.add(rib)
    }

    const trim = new THREE.Mesh(new THREE.TorusGeometry(r - 2, 2.4, 6, 20), teamMat)
    trim.rotation.x = Math.PI / 2
    trim.position.y = 18
    structure.add(trim)
  }

  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(r + 5, r + 9, 32),
    new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide, depthWrite: false }),
  )
  selRing.rotation.x = -Math.PI / 2
  selRing.position.y = 1.0
  selRing.visible = false
  group.add(selRing)

  const label = makeLabelSprite(spec?.shortName || b.type, factionHex)
  label.position.set(0, b.type === 'roost' ? 74 : 42, 0)
  group.add(label)

  return { group, structure, selRing }
}

function createResourceNode3D(res) {
  const group = new THREE.Group()
  group.position.set(res.x, 0, res.y)

  if (res.type === 'wood') {
    // 3D prehistoric pine/fern tree cluster
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4725', roughness: 0.9 })
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#2f6127', roughness: 0.8 })
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#458034', roughness: 0.78 })
    const offsets = [
      [0, 0, 1.0],
      [-11, 7, 0.78],
      [10, 6, 0.82],
    ]
    for (const [ox, oz, s] of offsets) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.6 * s, 4 * s, 20 * s, 6), trunkMat)
      trunk.position.set(ox, 10 * s, oz)
      trunk.castShadow = true
      group.add(trunk)

      const c1 = new THREE.Mesh(new THREE.ConeGeometry(14 * s, 22 * s, 7), leafMat1)
      c1.position.set(ox, 23 * s, oz)
      c1.castShadow = true
      group.add(c1)

      const c2 = new THREE.Mesh(new THREE.ConeGeometry(10 * s, 18 * s, 7), leafMat2)
      c2.position.set(ox, 34 * s, oz)
      c2.castShadow = true
      group.add(c2)
    }
  } else if (res.type === 'stone') {
    // Jagged 3D limestone rock formations
    const rockMat = new THREE.MeshStandardMaterial({ color: '#9c9689', roughness: 0.86, flatShading: true })
    const rocks = [
      [0, 0, 16, 1.0],
      [-12, 6, 11, 0.85],
      [11, -5, 10, 0.9],
    ]
    for (const [rx, rz, rad, sy] of rocks) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), rockMat)
      rock.scale.set(1, sy * 0.85, 1)
      rock.position.set(rx, rad * 0.55, rz)
      rock.rotation.set(rx * 0.1, rz * 0.2, 0.2)
      rock.castShadow = true
      rock.receiveShadow = true
      group.add(rock)
    }
  } else {
    // Lush 3D berry bush cluster with glowing crimson berries
    const bushMat = new THREE.MeshStandardMaterial({ color: '#39692a', roughness: 0.85 })
    const berryMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    })
    const clumps = [
      [0, 0, 12],
      [-10, 5, 9],
      [10, 4, 9.5],
      [0, -9, 9],
    ]
    for (const [bx, bz, rad] of clumps) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), bushMat)
      bush.scale.set(1, 0.72, 1)
      bush.position.set(bx, rad * 0.52, bz)
      bush.castShadow = true
      bush.receiveShadow = true
      group.add(bush)
    }
    const berryPos = [
      [-6, 12, 2],
      [5, 13, -3],
      [10, 9, 6],
      [-9, 9, 7],
      [0, 11, -9],
      [2, 14, 4],
    ]
    for (const [x, y, z] of berryPos) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(2.6, 7, 7), berryMat)
      berry.position.set(x, y, z)
      group.add(berry)
    }
  }

  // Highlight ring when a Forager is selected
  const ringColor = res.type === 'food' ? '#ef4444' : res.type === 'wood' ? '#84cc16' : '#e2e8f0'
  const harvestRing = new THREE.Mesh(
    new THREE.RingGeometry(res.radius + 3, res.radius + 6.5, 28),
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  harvestRing.rotation.x = -Math.PI / 2
  harvestRing.position.y = 0.8
  harvestRing.visible = false
  group.add(harvestRing)

  return { group, harvestRing }
}

// ==================== MAIN THREE.JS 3D RENDERER CLASS ====================
export class Renderer3D {
  constructor(canvas, terrainCanvas, fog, engine) {
    this.canvas = canvas
    this.fog = fog

    // 1. WebGLRenderer with antialiasing & soft real-time shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06

    // 2. Scene, atmospheric horizon fog & warm AoE4 daylight lighting
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#97c3d8')
    this.scene.fog = new THREE.FogExp2('#b9d4bd', 0.00024)

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 20, 4800)
    this.raycaster = new THREE.Raycaster()

    const hemi = new THREE.HemisphereLight('#d9f0ff', '#5d753b', 0.88)
    this.scene.add(hemi)

    this.sun = new THREE.DirectionalLight('#fff2d4', 1.65)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.camera.near = 100
    this.sun.shadow.camera.far = 2600
    const d = 1150
    this.sun.shadow.camera.left = -d
    this.sun.shadow.camera.right = d
    this.sun.shadow.camera.top = d
    this.sun.shadow.camera.bottom = -d
    this.sun.shadow.bias = -0.0006
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)

    // 3. 3D Prehistoric Ground Plane textured with sunlit grass, curved dirt trails & details
    const terrainTex = new THREE.CanvasTexture(terrainCanvas)
    terrainTex.colorSpace = THREE.SRGBColorSpace
    terrainTex.anisotropy = 8
    const groundGeo = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT)
    const groundMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: 0.94,
      metalness: 0.0,
    })
    const ground = new THREE.Mesh(groundGeo, groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(WORLD_WIDTH / 2, 0, WORLD_HEIGHT / 2)
    ground.receiveShadow = true
    this.scene.add(ground)
    this.terrainTex = terrainTex

    // Outer verdant valley skirt so overscrolling camera edges look lush instead of void
    const skirt = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD_WIDTH + 2200, WORLD_HEIGHT + 2200),
      new THREE.MeshStandardMaterial({ color: '#455c2d', roughness: 0.98 }),
    )
    skirt.rotation.x = -Math.PI / 2
    skirt.position.set(WORLD_WIDTH / 2, -1.5, WORLD_HEIGHT / 2)
    this.scene.add(skirt)

    // 4. Reflective 3D Water Ponds with animated shimmer
    this.waterMeshes = []
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#469693',
      roughness: 0.16,
      metalness: 0.25,
      transparent: true,
      opacity: 0.88,
    })
    for (const p of WATER_PONDS) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 28), waterMat)
      disc.rotation.x = -Math.PI / 2
      disc.scale.set(p.rx, p.ry, 1)
      disc.position.set(p.x, 0.45, p.y)
      disc.receiveShadow = true
      this.scene.add(disc)
      this.waterMeshes.push(disc)
    }

    // 5. Smooth 3D Fog of War projected onto a dynamic transparent overlay sheet
    this.fogTex = fog.canvas ? new THREE.CanvasTexture(fog.canvas) : null
    if (this.fogTex) {
      this.fogTex.minFilter = THREE.LinearFilter
      this.fogTex.magFilter = THREE.LinearFilter
      const fogMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_HEIGHT),
        new THREE.MeshBasicMaterial({
          map: this.fogTex,
          transparent: true,
          depthWrite: false,
        }),
      )
      fogMesh.rotation.x = -Math.PI / 2
      fogMesh.position.set(WORLD_WIDTH / 2, 2.2, WORLD_HEIGHT / 2)
      fogMesh.renderOrder = 20
      this.scene.add(fogMesh)
      this.fogMesh = fogMesh
    }

    // 6. Camps, Resources, Buildings, Units & Effects containers
    this.campEntries = new Map()
    for (const camp of engine.camps) {
      const entry = createCampNest3D(camp)
      this.scene.add(entry.group)
      this.campEntries.set(camp.id, entry)
    }

    this.resourceEntries = new Map()
    for (const res of engine.resources) {
      const entry = createResourceNode3D(res)
      this.scene.add(entry.group)
      this.resourceEntries.set(res.id, entry)
    }

    this.buildingEntries = new Map()
    this.unitEntries = new Map()
    this.effectEntries = new Map()

    // 7. Building placement ghost preview (green/red translucent cylinder + ring)
    this.ghostGroup = new THREE.Group()
    this.ghostMat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.ghostRingMat = new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.ghostDisc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 24), this.ghostMat)
    this.ghostDisc.position.y = 7
    this.ghostRing = new THREE.Mesh(new THREE.RingGeometry(1.06, 1.16, 32), this.ghostRingMat)
    this.ghostRing.rotation.x = -Math.PI / 2
    this.ghostRing.position.y = 1.2
    this.ghostGroup.add(this.ghostDisc, this.ghostRing)
    this.ghostGroup.visible = false
    this.scene.add(this.ghostGroup)

    // 8. Rally line & flag for active Great Nest
    this.rallyLineMat = new THREE.LineDashedMaterial({
      color: '#fef08a',
      dashSize: 16,
      gapSize: 10,
    })
    const rallyGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 2, 0),
      new THREE.Vector3(0, 2, 0),
    ])
    this.rallyLine = new THREE.Line(rallyGeo, this.rallyLineMat)
    this.rallyLine.visible = false
    this.scene.add(this.rallyLine)

    this.rallyFlag = new THREE.Group()
    const rfPole = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.8, 36, 6),
      new THREE.MeshStandardMaterial({ color: '#3b2611' }),
    )
    rfPole.position.y = 18
    this.rallyFlagMat = new THREE.MeshBasicMaterial({ color: '#d97706', side: THREE.DoubleSide })
    const rfCloth = new THREE.Mesh(new THREE.ConeGeometry(7, 20, 3), this.rallyFlagMat)
    rfCloth.rotation.z = -Math.PI / 2
    rfCloth.position.set(10, 31, 0)
    this.rallyFlag.add(rfPole, rfCloth)
    this.rallyFlag.visible = false
    this.scene.add(this.rallyFlag)

    this.lastWidth = 0
    this.lastHeight = 0
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return
    if (width === this.lastWidth && height === this.lastHeight) return
    this.lastWidth = width
    this.lastHeight = height
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  updateCamera(cam) {
    // Tilted AoE4 perspective (~48°–56° pitch depending on zoom)
    const zoom = Math.max(0.42, Math.min(1.65, cam.zoom))
    const dist = 740 / zoom
    const pitchRad = THREE.MathUtils.degToRad(47 + (1.65 - zoom) * 7)
    const height = Math.sin(pitchRad) * dist
    const backZ = Math.cos(pitchRad) * dist

    this.camera.position.set(cam.x, height, cam.y + backZ)
    this.camera.lookAt(cam.x, 0, cam.y)
    this.camera.updateMatrixWorld()

    // Keep real-time directional sun shadow frustum centered on player's active view
    this.sun.position.set(cam.x - 420, 760, cam.y - 340)
    this.sun.target.position.set(cam.x, 0, cam.y)
    this.sun.target.updateMatrixWorld()
  }

  // Exact 3D ground-plane (Y = 0) raycasting from screen coordinates (relative to canvas)
  screenToWorld(sx, sy, width, height) {
    const ndcX = (sx / width) * 2 - 1
    const ndcY = -(sy / height) * 2 + 1
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera)
    const hit = new THREE.Vector3()
    if (this.raycaster.ray.intersectPlane(GROUND_PLANE, hit)) {
      return { x: hit.x, y: hit.z }
    }
    return { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 }
  }

  // Project 3D world position onto 2D canvas pixels (for crisp box-selection & double-click)
  worldToScreen(wx, wy, heightY = 12, width = this.lastWidth, height = this.lastHeight) {
    const v = new THREE.Vector3(wx, heightY, wy)
    v.project(this.camera)
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
      inFront: v.z >= -1 && v.z <= 1,
    }
  }

  // Exact 4 ground-plane corners for the bottom-left Minimap frustum box
  getVisibleGroundQuad(width, height) {
    const pts = [
      this.screenToWorld(0, 0, width, height),
      this.screenToWorld(width, 0, width, height),
      this.screenToWorld(width, height, width, height),
      this.screenToWorld(0, height, width, height),
    ]
    return pts
  }

  syncAndRender({
    width,
    height,
    camera,
    fog,
    engine,
    selectedUnitIds,
    previewUnitIds,
    selectedCampId,
    selectedBuildingId,
    buildGhost,
    fogUpdated,
  }) {
    this.resize(width, height)
    this.updateCamera(camera)

    if (fogUpdated && this.fogTex) {
      this.fogTex.needsUpdate = true
    }

    const time = engine.time

    // Gentle reflective water shimmer
    for (let i = 0; i < this.waterMeshes.length; i++) {
      this.waterMeshes[i].position.y = 0.45 + Math.sin(time * 2.2 + i) * 0.14
    }

    // 1. Update 10 Camps
    for (const camp of engine.camps) {
      const entry = this.campEntries.get(camp.id)
      if (!entry) continue
      const explored = fog.isExplored(camp.x, camp.y) || camp.ownerId === engine.localFactionId
      entry.group.visible = explored
      if (!explored) continue

      const owner = camp.ownerId ? engine.getFaction(camp.ownerId) : null
      const colorHex = owner ? owner.color : '#8b7355'
      if (entry.lastOwner !== camp.ownerId) {
        entry.lastOwner = camp.ownerId
        entry.flagMat.color.set(colorHex)
        entry.ringMat.color.set(owner ? owner.color : '#e5d4a6')
      }

      // Flutter camp flag
      entry.flag.rotation.y = Math.sin(time * 4.5 + camp.id) * 0.22
      entry.selRing.visible = camp.id === selectedCampId

      // Capture progress ring
      if (camp.captureProgress > 0 && camp.capturingFactionId) {
        const capFaction = engine.getFaction(camp.capturingFactionId)
        entry.capMat.color.set(capFaction?.color || '#2563eb')
        entry.capRing.visible = true
        const s = 0.65 + 0.35 * camp.captureProgress
        entry.capRing.scale.set(s, s, 1)
      } else {
        entry.capRing.visible = false
      }

      const hpBucket = Math.round((camp.hp / camp.maxHp) * 20)
      if (hpBucket !== entry.lastHpBucket) {
        entry.lastHpBucket = hpBucket
        entry.hpMat.map?.dispose()
        entry.hpMat.map = makeHpBarTexture(camp.hp / camp.maxHp)
        entry.hpMat.needsUpdate = true
      }
      entry.hpSprite.visible = camp.hp < camp.maxHp || camp.id === selectedCampId
    }

    // 2. Update Resource Nodes
    const hasSelectedForager = engine.units.some(
      (u) => selectedUnitIds.has(u.id) && u.type === 'forager',
    )
    for (const res of engine.resources) {
      const entry = this.resourceEntries.get(res.id)
      if (!entry) continue
      const show = res.amount > 0 && fog.isExplored(res.x, res.y)
      entry.group.visible = show
      if (!show) continue
      const scale = Math.max(0.42, 0.42 + 0.58 * (res.amount / res.maxAmount))
      entry.group.scale.set(scale, scale, scale)
      entry.harvestRing.visible = hasSelectedForager
      if (hasSelectedForager) {
        const p = 1 + Math.sin(time * 5 + res.x * 0.02) * 0.08
        entry.harvestRing.scale.set(p, p, 1)
      }
    }

    // 3. Sync Tech Buildings
    const activeBuildingIds = new Set()
    for (const b of engine.buildings) {
      activeBuildingIds.add(b.id)
      let entry = this.buildingEntries.get(b.id)
      if (!entry) {
        const f = engine.getFaction(b.factionId)
        entry = createTechBuilding3D(b, f?.color || '#d97706')
        this.scene.add(entry.group)
        this.buildingEntries.set(b.id, entry)
      }
      const explored = fog.isExplored(b.x, b.y) || b.factionId === engine.localFactionId
      entry.group.visible = explored
      entry.selRing.visible = b.id === selectedBuildingId
      // Smoothly rise building out of ground during construction!
      const riseScale = b.completed ? 1 : Math.max(0.18, b.progress)
      entry.structure.scale.set(1, riseScale, 1)
    }
    for (const [id, entry] of this.buildingEntries.entries()) {
      if (!activeBuildingIds.has(id)) {
        this.scene.remove(entry.group)
        this.buildingEntries.delete(id)
      }
    }

    // 4. Sync 3D Dinosaurs & Animations
    const activeUnitIds = new Set()
    for (const u of engine.units) {
      activeUnitIds.add(u.id)
      let entry = this.unitEntries.get(u.id)
      if (!entry) {
        const f = engine.getFaction(u.factionId)
        const { rig, parts } = createStylizedDinoMesh(
          u.type,
          f?.color || '#8a6b44',
          u.factionId === WILD_FACTION_ID,
        )
        const spec = UNIT_TYPES[u.type]
        const root = new THREE.Group()
        root.add(rig)

        const selRing = new THREE.Mesh(
          new THREE.RingGeometry(spec.radius + 3, spec.radius + 6.5, 28),
          new THREE.MeshBasicMaterial({
            color: '#fef08a',
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        )
        selRing.rotation.x = -Math.PI / 2
        selRing.position.y = 0.9
        selRing.visible = false
        root.add(selRing)

        const hpMat = new THREE.SpriteMaterial({
          map: makeHpBarTexture(1),
          transparent: true,
          depthTest: false,
        })
        const hpSprite = new THREE.Sprite(hpMat)
        hpSprite.scale.set(Math.max(28, spec.radius * 1.9), 5.5, 1)
        hpSprite.position.y =
          u.type === 'pteranodon' ? PTERANODON_ALTITUDE + 18 : u.type === 'trex' ? 46 : 26
        hpSprite.visible = false
        root.add(hpSprite)

        this.scene.add(root)
        entry = { root, rig, parts, selRing, hpSprite, hpMat, lastHpBucket: 20 }
        this.unitEntries.set(u.id, entry)
      }

      const visible = u.factionId === engine.localFactionId || fog.isVisible(u.x, u.y)
      entry.root.visible = visible
      if (!visible) continue

      const lunge = u.attackAnim * 7
      entry.root.position.set(u.x + Math.cos(u.angle) * lunge, 0, u.y + Math.sin(u.angle) * lunge)
      entry.rig.rotation.y = -u.angle

      // Smooth walk/bob/tail/wing animations
      const { parts } = entry
      const speed = Math.hypot(u.vx || 0, u.vy || 0)
      if (parts.tail) {
        parts.tail.rotation.y = Math.sin(u.animPhase) * 0.28
      }
      if (parts.legL && parts.legR) {
        const swing = speed > 5 ? Math.sin(u.animPhase) * 0.55 : 0
        parts.legL.rotation.z = swing
        parts.legR.rotation.z = -swing
        if (parts.legBL && parts.legBR) {
          parts.legBL.rotation.z = -swing * 0.8
          parts.legBR.rotation.z = swing * 0.8
        }
        entry.rig.position.y = speed > 5 ? Math.abs(Math.sin(u.animPhase)) * 1.8 : 0
      }
      if (parts.wingL && parts.wingR && parts.flyer) {
        const flap = Math.sin(u.animPhase * 0.95) * 0.48
        parts.wingL.rotation.x = flap
        parts.wingR.rotation.x = -flap
        parts.flyer.position.y = PTERANODON_ALTITUDE + Math.sin(u.animPhase * 0.5) * 4
      }
      if (parts.jaw) {
        parts.jaw.rotation.z = -u.attackAnim * 0.45
      }
      if (parts.carryMesh) {
        const carrying = u.carryAmount > 0 && u.carryType
        parts.carryMesh.visible = Boolean(carrying)
        if (carrying) {
          const c =
            u.carryType === 'food' ? '#ef4444' : u.carryType === 'wood' ? '#8b5a2b' : '#e2e8f0'
          parts.carryMesh.material.color.set(c)
          parts.carryMesh.material.emissive.set(c)
        }
      }

      const isSel = selectedUnitIds.has(u.id) || Boolean(previewUnitIds?.has(u.id))
      entry.selRing.visible = isSel

      const hpBucket = Math.round((u.hp / u.maxHp) * 20)
      if (hpBucket !== entry.lastHpBucket) {
        entry.lastHpBucket = hpBucket
        entry.hpMat.map?.dispose()
        entry.hpMat.map = makeHpBarTexture(u.hp / u.maxHp)
        entry.hpMat.needsUpdate = true
      }
      entry.hpSprite.visible = isSel || u.hp < u.maxHp || u.type === 'trex'
    }

    for (const [id, entry] of this.unitEntries.entries()) {
      if (!activeUnitIds.has(id)) {
        this.scene.remove(entry.root)
        entry.hpMat.map?.dispose()
        entry.hpMat.dispose()
        this.unitEntries.delete(id)
      }
    }

    // 5. Rally Point Line & Flag
    const activeCamp = engine.camps.find((c) => c.id === selectedCampId)
    if (
      activeCamp &&
      activeCamp.ownerId === engine.localFactionId &&
      activeCamp.rallyX !== null &&
      activeCamp.rallyY !== null
    ) {
      const f = engine.getFaction(activeCamp.ownerId)
      this.rallyFlagMat.color.set(f?.color || '#d97706')
      const posAttr = this.rallyLine.geometry.getAttribute('position')
      posAttr.setXYZ(0, activeCamp.x, 3, activeCamp.y)
      posAttr.setXYZ(1, activeCamp.rallyX, 3, activeCamp.rallyY)
      posAttr.needsUpdate = true
      this.rallyLine.computeLineDistances()
      this.rallyLine.visible = true
      this.rallyFlag.position.set(activeCamp.rallyX, 0, activeCamp.rallyY)
      this.rallyFlag.visible = true
    } else {
      this.rallyLine.visible = false
      this.rallyFlag.visible = false
    }

    // 6. Building Placement Ghost Preview
    if (buildGhost && buildGhost.type) {
      const spec = BUILDING_TYPES[buildGhost.type]
      const r = spec?.radius || 40
      this.ghostGroup.position.set(buildGhost.x, 0, buildGhost.y)
      this.ghostGroup.scale.set(r, 1, r)
      const col = buildGhost.valid ? '#4ade80' : '#f87171'
      this.ghostMat.color.set(col)
      this.ghostRingMat.color.set(col)
      this.ghostGroup.visible = true
    } else {
      this.ghostGroup.visible = false
    }

    // 7. Sync 3D Visual Effects (pings, T-Rex stomps, captures, hit sparks, floating +15 resource text)
    const activeFxSet = new Set(engine.effects)
    for (const fx of engine.effects) {
      let entry = this.effectEntries.get(fx)
      if (!entry) {
        if (fx.type === 'float_text') {
          const sprite = makeFloatTextSprite(fx.text, fx.color)
          sprite.position.set(fx.x, 32, fx.y)
          this.scene.add(sprite)
          entry = { obj: sprite, kind: 'sprite' }
        } else {
          const mat = new THREE.MeshBasicMaterial({
            color: fx.color || '#fef08a',
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 28), mat)
          ring.rotation.x = -Math.PI / 2
          ring.position.set(fx.x, fx.type === 'bite' || fx.type === 'sparks' ? 14 : 1.4, fx.y)
          this.scene.add(ring)
          entry = { obj: ring, mat, kind: 'ring' }
        }
        this.effectEntries.set(fx, entry)
      }

      const t = Math.min(1, fx.age / fx.duration)
      const alpha = 1 - t
      const visible = fx.type === 'float_text' || fog.isVisible(fx.x, fx.y)
      entry.obj.visible = visible
      if (!visible) continue

      if (entry.kind === 'sprite') {
        entry.obj.position.y = 32 + t * 44
        entry.obj.material.opacity = Math.min(1, alpha * 1.4)
      } else {
        let radius = 18
        if (fx.type === 'stomp') radius = 16 + (fx.maxRadius || 90) * t
        else if (fx.type === 'capture') radius = CAMP_BASE_RADIUS + ((fx.maxRadius || 140) - CAMP_BASE_RADIUS) * t
        else if (fx.type === 'move_marker') radius = 8 + 28 * t
        else if (fx.type === 'attack_marker') radius = 32 * (1 - t * 0.55)
        else if (fx.type === 'sparks' || fx.type === 'bite') radius = 8 + 18 * t
        else radius = (fx.radius || 24) * (0.4 + t * 0.9)
        entry.obj.scale.set(radius, radius, 1)
        entry.mat.opacity = alpha * 0.88
      }
    }

    for (const [fx, entry] of this.effectEntries.entries()) {
      if (!activeFxSet.has(fx)) {
        this.scene.remove(entry.obj)
        if (entry.kind === 'sprite') {
          entry.obj.material.map?.dispose()
          entry.obj.material.dispose()
        } else {
          entry.obj.geometry?.dispose()
          entry.mat?.dispose()
        }
        this.effectEntries.delete(fx)
      }
    }

    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.terrainTex?.dispose()
    this.fogTex?.dispose()
    this.renderer.dispose()
  }
}
