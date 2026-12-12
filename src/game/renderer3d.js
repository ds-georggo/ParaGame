import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DinoModels } from './dinoModels.js'
import { BIOMES } from './campaign.js'
import { lobbyHerdTracks, lobbyPose } from './lobbyHerd.js'
import { PTERANODON_ALTITUDE, SPECIMENS, UNIT_VISUAL_SCALE } from './specimens.js'
import {
  BUILDING_TYPES,
  CAMP_BASE_RADIUS,
  CAMP_CAPTURE_RADIUS,
  CAMP_LAYOUT,
  NEON_COLORS,
  UNIT_TYPES,
  WATER_PONDS,
  WILD_FACTION_ID,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants.js'

const W = WORLD_WIDTH
const H = WORLD_HEIGHT
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const TRAIL_PAIRS = [
  [0, 4], [4, 1], [0, 6], [6, 2], [2, 5], [5, 3], [3, 7], [7, 1],
  [6, 8], [8, 4], [8, 9], [9, 5], [9, 7], [6, 9], [8, 7],
]

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Hook for swapping in external Tripo3D / Meshy .glb models later
const EXTERNAL_GLB_MODELS = new Map()
export function registerExternalDinoModel(unitType, gltfScene) {
  EXTERNAL_GLB_MODELS.set(unitType, gltfScene)
}

// ==================== FOG OF WAR SHADER INJECTION ====================
// Every world material samples the fog texture by world XZ, so trees, nests,
// water and buildings are dimmed/hidden consistently instead of poking through a flat overlay.
const EMPTY_TEX = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)
EMPTY_TEX.needsUpdate = true
const FOW = {
  fowMap: { value: EMPTY_TEX },
  fowEnabled: { value: 0 },
  fowWorld: { value: new THREE.Vector2(W, H) },
}

function injectFow(shader) {
  shader.uniforms.fowMap = FOW.fowMap
  shader.uniforms.fowEnabled = FOW.fowEnabled
  shader.uniforms.fowWorld = FOW.fowWorld
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vFowWorld;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 fowWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        fowWp = instanceMatrix * fowWp;
      #endif
      vFowWorld = (modelMatrix * fowWp).xyz;`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vFowWorld;\nuniform sampler2D fowMap;\nuniform float fowEnabled;\nuniform vec2 fowWorld;',
    )
    .replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      if (fowEnabled > 0.5) {
        vec2 fuv = vFowWorld.xz / fowWorld;
        bool outside = fuv.x < 0.0 || fuv.x > 1.0 || fuv.y < 0.0 || fuv.y > 1.0;
        float fa = texture2D(fowMap, vec2(clamp(fuv.x, 0.0, 1.0), 1.0 - clamp(fuv.y, 0.0, 1.0))).a;
        if (outside) fa = 0.35;
        vec3 c = gl_FragColor.rgb;
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 twilight = mix(c * 0.55, vec3(lum * 0.44, lum * 0.48, lum * 0.42), 0.72);
        vec3 dimmed = mix(c, twilight, smoothstep(0.03, 0.52, fa));
        gl_FragColor.rgb = mix(dimmed, vec3(0.075, 0.088, 0.072), smoothstep(0.46, 0.98, fa));
      }`,
    )
}

function fowify(mat) {
  if (!mat || mat.userData.fow) return mat
  if (!(mat.isMeshStandardMaterial || mat.isMeshBasicMaterial)) return mat
  mat.onBeforeCompile = injectFow
  mat.userData.fow = true
  mat.needsUpdate = true
  return mat
}

function fowifyObject(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    mats.forEach(fowify)
  })
}

// ==================== TEXTURE HELPERS ====================
function makeCanvasTexture(canvas, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas)
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  return tex
}

function makeHpBarTexture(ratio) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 18
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1b140d'
  ctx.fillRect(0, 0, 128, 18)
  ctx.fillStyle = ratio > 0.5 ? '#3ccf5a' : ratio > 0.25 ? '#eab308' : '#ef4444'
  ctx.fillRect(3, 3, Math.max(0, Math.round(122 * ratio)), 12)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fillRect(3, 3, Math.max(0, Math.round(122 * ratio)), 4)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeLabelSprite(text, borderColor = '#8a6a3a', worldWidth = 110) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 144
  const ctx = c.getContext('2d')
  ctx.scale(1.5, 1.5)
  ctx.font = '600 40px "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const w = Math.min(500, ctx.measureText(text).width + 52)
  const x = (512 - w) / 2
  ctx.fillStyle = 'rgba(244, 232, 200, 0.96)'
  ctx.strokeStyle = '#4a3e30'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(x, 13, w, 70, 7)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = borderColor
  ctx.fillRect(x + 5, 23, 5, 50)
  ctx.fillStyle = '#2b1f12'
  ctx.fillText(text, 259, 50)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }))
  sprite.scale.set(worldWidth, worldWidth * (96 / 512), 1)
  sprite.renderOrder = 30
  return sprite
}

const RES_STYLE = {
  food: { label: 'Food', color: '#dc2626', icon: 'berry' },
  wood: { label: 'Wood', color: '#65a30d', icon: 'log' },
  stone: { label: 'Stone', color: '#64748b', icon: 'rock' },
}

function drawResIcon(ctx, type, cx, cy, r) {
  ctx.save()
  ctx.translate(cx, cy)
  if (type === 'food') {
    ctx.fillStyle = '#ef4444'
    ctx.strokeStyle = '#4c0b0b'
    ctx.lineWidth = 3
    ;[[-7, 4], [7, 4], [0, -7]].forEach(([x, y]) => {
      ctx.beginPath()
      ctx.arc(x, y, r * 0.48, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    })
  } else if (type === 'wood') {
    ctx.fillStyle = '#9a6332'
    ctx.strokeStyle = '#3b2109'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(-r, -r * 0.55, r * 2, r * 1.1, 6)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#d9a768'
    ctx.beginPath()
    ctx.arc(r * 0.75, 0, r * 0.4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = '#cbd5e1'
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(-r, r * 0.5)
    ctx.lineTo(-r * 0.5, -r * 0.8)
    ctx.lineTo(r * 0.6, -r * 0.7)
    ctx.lineTo(r, r * 0.6)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

// Floating resource badge: icon + type + remaining amount, always readable above the node
function drawResourceBadge(canvas, type, amount) {
  const ctx = canvas.getContext('2d')
  const style = RES_STYLE[type]
  const s = canvas.width / 360
  ctx.save()
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.scale(s, s)
  ctx.fillStyle = 'rgba(34, 39, 32, 0.95)'
  ctx.strokeStyle = '#dacaa8'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(8, 8, 344, 80, 9)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#e9dcbe'
  ctx.beginPath()
  ctx.arc(52, 48, 28, 0, Math.PI * 2)
  ctx.fill()
  drawResIcon(ctx, type, 52, 48, 22)
  ctx.font = '600 38px "Segoe UI", sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff3d9'
  ctx.fillText(`${style.label} ${Math.ceil(amount)}`, 92, 50)
  ctx.restore()
}

function makeBlobShadowTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.6, 'rgba(0,0,0,0.22)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

function pondSeedFor(p) {
  return Math.round(p.x * 13 + p.y * 7 + p.rx * 3)
}

function pondRadiusFactor(angle, pSeed) {
  const p1 = (pSeed % 628) / 100
  const p2 = ((pSeed * 17) % 628) / 100
  const p3 = ((pSeed * 31) % 628) / 100
  const p4 = ((pSeed * 47) % 628) / 100
  return (
    0.95 +
    0.13 * Math.sin(angle * 2 + p1) +
    0.085 * Math.cos(angle * 3 + p2) +
    0.05 * Math.sin(angle * 5 + p3) +
    0.025 * Math.cos(angle * 7 + p4)
  )
}

function createOrganicPondGeometry(rx, ry, pSeed, scale = 1, segments = 64) {
  const shape = new THREE.Shape()
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const f = pondRadiusFactor(a, pSeed) * scale
    const x = Math.cos(a) * rx * f
    const y = Math.sin(a) * ry * f
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  const geo = new THREE.ShapeGeometry(shape, 1)
  geo.rotateX(-Math.PI / 2)
  // Normalize UVs in world-scale so water shimmer ripples stay crisp on every pond size
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / 150, pos.getZ(i) / 150)
  }
  uv.needsUpdate = true
  return geo
}

function createWaterRippleTexture(isLava = false) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = isLava ? '#b85020' : '#d6f2ee'
  ctx.fillRect(0, 0, 256, 256)
  const rand = mulberry32(isLava ? 777 : 314)
  for (let i = 0; i < 65; i++) {
    const x = rand() * 256
    const y = rand() * 256
    const rx = 14 + rand() * 34
    const ry = 5 + rand() * 14
    const g = ctx.createRadialGradient(x, y, 1, x, y, rx)
    if (isLava) {
      g.addColorStop(0, 'rgba(255, 224, 130, 0.55)')
      g.addColorStop(0.5, 'rgba(235, 110, 38, 0.25)')
      g.addColorStop(1, 'rgba(180, 60, 20, 0)')
    } else {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.42)')
      g.addColorStop(0.55, 'rgba(180, 232, 228, 0.14)')
      g.addColorStop(1, 'rgba(120, 190, 188, 0)')
    }
    ctx.fillStyle = g
    for (const ox of [0, -256, 256]) {
      for (const oy of [0, -256, 256]) {
        ctx.beginPath()
        ctx.ellipse(x + ox, y + oy, rx, ry, 0.25, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

// High-resolution painted ground (no baked props; real 3D props are placed on top)
function createGroundTexture(seed, { biome = null, camps = null, waterPonds = null } = {}) {
  const S = 4096 / W
  const canvas = document.createElement('canvas')
  canvas.width = 4096
  canvas.height = Math.round(H * S)
  const ctx = canvas.getContext('2d')
  ctx.scale(S, S)
  const rand = mulberry32(seed)

  ctx.fillStyle = biome?.groundMid || '#69804b'
  ctx.fillRect(0, 0, W, H)

  const patches = biome
    ? [
        [biome.patchLight, 'rgba(0,0,0,0)'],
        [biome.patchDark, 'rgba(0,0,0,0)'],
        [biome.patchDirt, 'rgba(0,0,0,0)'],
      ]
    : [
        ['rgba(149, 163, 91, 0.42)', 'rgba(149, 163, 91, 0)'],
        ['rgba(56, 98, 68, 0.46)', 'rgba(56, 98, 68, 0)'],
        ['rgba(175, 139, 85, 0.38)', 'rgba(175, 139, 85, 0)'],
        ['rgba(104, 132, 78, 0.38)', 'rgba(104, 132, 78, 0)'],
      ]
  for (let i = 0; i < 260; i++) {
    const x = rand() * W
    const y = rand() * H
    const r = 90 + rand() * 300
    const [col0, col1] = patches[Math.floor(rand() * patches.length)]
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col0)
    g.addColorStop(1, col1)
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // Organic mud banks & sandy shores matching each unique pond silhouette
  const activePonds = waterPonds || WATER_PONDS
  for (const p of activePonds) {
    const pSeed = pondSeedFor(p)
    const tracePond = (pad) => {
      ctx.beginPath()
      const segs = 56
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2
        const f = pondRadiusFactor(a, pSeed)
        const x = p.x + Math.cos(a) * (p.rx * f + pad)
        const y = p.y + Math.sin(a) * (p.ry * f + pad)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
    }
    ctx.fillStyle = 'rgba(136, 114, 74, 0.42)'
    tracePond(34)
    ctx.fill()
    ctx.fillStyle = 'rgba(176, 154, 106, 0.72)'
    tracePond(16)
    ctx.fill()
    ctx.fillStyle = 'rgba(104, 86, 54, 0.88)'
    tracePond(5)
    ctx.fill()
  }

  // Organic dirt trails (jittered polyline curves with feathered edges)
  const trailPoints = []
  const wear = mulberry32(seed ^ 0x751a)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const activeCamps = camps && camps.length >= 2 ? camps : CAMP_LAYOUT
  const pairs =
    camps && camps.length >= 2 && camps.length !== CAMP_LAYOUT.length
      ? activeCamps.slice(0, -1).map((_, idx) => [idx, idx + 1])
      : TRAIL_PAIRS
  for (const [ai, bi] of pairs) {
    const a = activeCamps[ai]
    const b = activeCamps[bi]
    if (!a || !b) continue
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const nx = -(b.y - a.y) / len
    const ny = (b.x - a.x) / len
    const bend = (rand() - 0.5) * 160
    const mx = (a.x + b.x) / 2 + nx * bend
    const my = (a.y + b.y) / 2 + ny * bend
    const pts = []
    const steps = Math.ceil(len / 26)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const inv = 1 - t
      const wob = Math.sin(t * Math.PI * 5 + rand()) * 8 * Math.sin(t * Math.PI)
      pts.push({
        x: inv * inv * a.x + 2 * inv * t * mx + t * t * b.x + nx * wob,
        y: inv * inv * a.y + 2 * inv * t * my + t * t * b.y + ny * wob,
      })
    }
    trailPoints.push(...pts)
    const path = new Path2D()
    pts.forEach((p, i) => i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y))
    for (let width = 54; width >= 10; width -= 4) {
      ctx.strokeStyle = width > 34 ? 'rgba(111, 87, 57, .09)' : 'rgba(183, 142, 93, .13)'
      ctx.lineWidth = width
      ctx.stroke(path)
    }
    // Short, alternating trackways rather than a repeating stripe down every path.
    for (let i = 5; i < pts.length - 1; i++) {
      if (i % 23 > 3) continue
      const p = pts[i]
      const stride = i % 2 ? 3 : -3
      ctx.save()
      ctx.translate(p.x + nx * stride, p.y + ny * stride)
      ctx.rotate(Math.atan2(pts[i + 1].y - p.y, pts[i + 1].x - p.x))
      ctx.fillStyle = 'rgba(76, 57, 37, .34)'
      for (let toe = -1; toe <= 1; toe++) {
        ctx.beginPath()
        ctx.ellipse(1.7, toe * 1.5, 2.8 + wear(), .85, toe * .55, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
    for (const p of pts) {
      if (rand() < 0.6) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(96, 82, 58, 0.6)' : 'rgba(214, 198, 160, 0.55)'
        ctx.beginPath()
        ctx.ellipse(p.x + (rand() - 0.5) * 22, p.y + (rand() - 0.5) * 22, 1.5 + rand() * 2.5, 1 + rand() * 2, rand() * 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // Trampled earth clearings under camps
  for (const camp of CAMP_LAYOUT) {
    const g = ctx.createRadialGradient(camp.x, camp.y, 10, camp.x, camp.y, 150)
    g.addColorStop(0, 'rgba(150, 124, 80, 0.9)')
    g.addColorStop(0.55, 'rgba(134, 114, 72, 0.45)')
    g.addColorStop(1, 'rgba(134, 114, 72, 0)')
    ctx.fillStyle = g
    ctx.fillRect(camp.x - 150, camp.y - 150, 300, 300)
  }

  // Tiny wildflowers & grass flecks
  for (let i = 0; i < 5200; i++) {
    const x = rand() * W
    const y = rand() * H
    const roll = rand()
    ctx.fillStyle =
      roll < 0.04 ? 'rgba(250, 230, 120, 0.85)' : roll < 0.07 ? 'rgba(245, 245, 235, 0.8)' : roll < 0.55 ? 'rgba(150, 186, 84, 0.35)' : 'rgba(50, 74, 30, 0.3)'
    ctx.fillRect(x, y, roll < 0.07 ? 2 : 1.5 + rand() * 3, roll < 0.07 ? 2 : 1 + rand() * 2)
  }

  const tex = makeCanvasTexture(canvas, true)
  return { tex, trailPoints }
}

// Tiling high-frequency grass detail (multiplied in the ground shader) for crisp close-up sharpness
function createDetailTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'rgb(128,128,128)'
  ctx.fillRect(0, 0, 512, 512)
  const rand = mulberry32(99)
  for (let i = 0; i < 11000; i++) {
    const x = rand() * 512
    const y = rand() * 512
    const v = Math.floor(80 + rand() * 110)
    ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`
    ctx.lineWidth = 1 + rand() * 1.4
    const a = -Math.PI / 2 + (rand() - 0.5) * 1.2
    const l = 3 + rand() * 8
    ctx.beginPath()
    for (const ox of [0, -512, 512]) {
      for (const oy of [0, -512, 512]) {
        ctx.moveTo(x + ox, y + oy)
        ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l)
      }
    }
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function hillHeight(x, z) {
  const dx = Math.max(0, -x, x - W)
  const dz = Math.max(0, -z, z - H)
  const d = Math.hypot(dx, dz)
  if (d <= 0) return -2
  const n = 0.55 + 0.25 * Math.sin(x * 0.0061 + z * 0.0023) + 0.2 * Math.sin(x * 0.013 - z * 0.017 + 1.7)
  const ramp = Math.min(1, d / 750)
  return -2 + ramp * ramp * (3 - 2 * ramp) * 300 * n + Math.min(d, 60) * 0.25
}

// ==================== INSTANCED DECORATION GEOMETRY ====================
function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo
  const col = new THREE.Color(hex)
  const arr = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < g.attributes.position.count; i++) {
    arr[i * 3] = col.r
    arr[i * 3 + 1] = col.g
    arr[i * 3 + 2] = col.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  g.deleteAttribute('uv')
  return g
}

function coniferGeometry() {
  const parts = [colored(new THREE.CylinderGeometry(1.2, 3.1, 43, 7).translate(0, 21.5, 0), '#71513a')]
  const greens = ['#355d3d', '#476f44', '#59834a']
  for (let tier = 0; tier < 4; tier++) {
    const count = 8 - tier
    for (let i = 0; i < count; i++) {
      const length = (18 - tier * 3.1) * (1 + .09 * Math.sin(i * 2.4 + tier))
      const branch = new THREE.OctahedronGeometry(1)
      const pos = branch.attributes.position
      for (let v = 0; v < pos.count; v++) {
        const t = (pos.getX(v) + 1) / 2
        pos.setXYZ(v, length * t, 23 + tier * 7 - t * 7 + pos.getY(v) * 4, pos.getZ(v) * length * .35)
      }
      branch.rotateY(i * Math.PI * 2 / count + tier * 1.7)
      branch.computeVertexNormals()
      parts.push(colored(branch, greens[Math.min(tier, 2)]))
    }
  }
  parts.push(colored(new THREE.ConeGeometry(3.8, 11, 7).translate(0, 46, 0), '#779253'))
  return mergeGeometries(parts)
}

function broadleafGeometry() {
  return mergeGeometries([
    colored(new THREE.CylinderGeometry(2.4, 3.6, 20, 7).translate(0, 10, 0), '#6f4d2c'),
    colored(new THREE.IcosahedronGeometry(13, 1).translate(0, 30, 0), '#4f7d32'),
    colored(new THREE.IcosahedronGeometry(10, 1).translate(9, 25, 4), '#5c8c39'),
    colored(new THREE.IcosahedronGeometry(9, 1).translate(-8, 26, -5), '#46742d'),
  ])
}

function cycadGeometry() {
  const parts = [colored(new THREE.CylinderGeometry(2.6, 3.4, 10, 7).translate(0, 5, 0), '#7a5a32')]
  for (let f = 0; f < 9; f++) {
    const vertices = []
    const indices = []
    const length = f % 2 ? 23 : 18
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      const arch = Math.sin(Math.PI * t)
      const x = t * length
      const y = 11 + arch * (f % 2 ? 7 : 12) - 4 * t
      const span = .08 + arch * (i % 2 ? 4.5 : 1.7)
      vertices.push(x + span * .5, y - span * .4, -span, x, y, 0, x + span * .5, y - span * .4, span)
      if (i === 12) continue
      const a = i * 3
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    }
    const leaf = new THREE.BufferGeometry()
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    leaf.setIndex(indices)
    leaf.computeVertexNormals()
    leaf.rotateY(f * Math.PI * 2 / 9)
    parts.push(colored(leaf, f % 2 ? '#528346' : '#7b9b52'))
  }
  return mergeGeometries(parts)
}

// Irregular chiseled boulder: displacement is a pure function of position, so shared edges never crack
function boulderGeometry(seed, { light = false } = {}) {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const pos = g.attributes.position
  const r = mulberry32(seed)
  const a = r() * 10
  const b = r() * 10
  const c = r() * 10
  const sx = 1.1 + r() * 0.5
  const sy = 0.6 + r() * 0.3
  const sz = 0.85 + r() * 0.4
  const cLow = new THREE.Color(light ? '#7d776c' : '#5c564c')
  const cMid = new THREE.Color(light ? '#aaa395' : '#878074')
  const cTop = new THREE.Color(light ? '#cfc9bb' : '#a49d8e')
  const cMoss = new THREE.Color('#6f7f42')
  const col = new THREE.Color()
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const n =
      1 +
      0.2 * Math.sin(x * 3.3 + a) * Math.cos(y * 2.9 + b) +
      0.13 * Math.sin(z * 4.1 + c + x * 2) +
      0.07 * Math.sign(Math.sin(x * 6.3 + y * 4.7 + z * 5.9 + a))
    const px = x * n * sx
    let py = y * n * sy
    const pz = z * n * sz
    if (py < -0.12) py = -0.12 + (py + 0.12) * 0.15
    pos.setXYZ(i, px, py + 0.12, pz)
    const h = (py + 0.2) / (sy * 1.3)
    col.copy(cLow).lerp(cMid, smooth01(0, 0.45, h)).lerp(cTop, smooth01(0.45, 1, h))
    if (!light && h > 0.7 && Math.sin(x * 9 + z * 7 + a) > 0.1) col.lerp(cMoss, 0.55)
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

const ROCK_MAT = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })

function grassTuftGeometry() {
  const parts = []
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.ConeGeometry(0.9, 7 + (i % 3) * 2, 3)
    blade.translate(0, 3.5, 0)
    blade.rotateZ((i - 2) * 0.22)
    blade.rotateY(i * 1.3)
    parts.push(colored(blade, i % 2 ? '#7da445' : '#8fb552'))
  }
  return mergeGeometries(parts)
}

// ==================== STYLIZED 3D DINOSAURS (comic-realistic) ====================
const SPHERE = new THREE.SphereGeometry(1, 22, 16)
const OUTLINE_COLOR = '#1c160e'

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0, ...extra })
}

function shade(mesh) {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function blob(mat, sx, sy, sz, x, y, z, rz = 0) {
  const m = shade(new THREE.Mesh(SPHERE, mat))
  m.scale.set(sx, sy, sz)
  m.position.set(x, y, z)
  m.rotation.z = rz
  return m
}

const smooth01 = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// One continuous organic body along a spine curve: nodes = [x, y, z, halfWidth, halfHeight]
function spineGeometry(nodes, { segs = 48, radial = 16, colorFn = null } = {}) {
  const curve = new THREE.CatmullRomCurve3(nodes.map((n) => new THREE.Vector3(n[0], n[1], n[2] || 0)), false, 'centripetal')
  const positions = []
  const colors = []
  const indices = []
  const up = new THREE.Vector3(0, 1, 0)
  const side = new THREE.Vector3()
  const upv = new THREE.Vector3()
  const tmp = new THREE.Color()
  const radiusAt = (t) => {
    const f = t * (nodes.length - 1)
    const i = Math.min(nodes.length - 2, Math.floor(f))
    const k = f - i
    const s = k * k * (3 - 2 * k)
    return [nodes[i][3] + (nodes[i + 1][3] - nodes[i][3]) * s, nodes[i][4] + (nodes[i + 1][4] - nodes[i][4]) * s]
  }
  for (let si = 0; si <= segs; si++) {
    const t = si / segs
    const p = curve.getPoint(t)
    const tan = curve.getTangent(t)
    side.crossVectors(tan, up)
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1)
    side.normalize()
    upv.crossVectors(side, tan).normalize()
    const [rw, rh] = radiusAt(t)
    for (let r = 0; r < radial; r++) {
      const a = (r / radial) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      positions.push(p.x + side.x * ca * rw + upv.x * sa * rh, p.y + side.y * ca * rw + upv.y * sa * rh, p.z + side.z * ca * rw + upv.z * sa * rh)
      if (colorFn) colorFn(tmp, t, sa, ca)
      else tmp.set('#ffffff')
      colors.push(tmp.r, tmp.g, tmp.b)
    }
  }
  for (let si = 0; si < segs; si++) {
    for (let r = 0; r < radial; r++) {
      const a = si * radial + r
      const b = si * radial + ((r + 1) % radial)
      const c = (si + 1) * radial + r
      const d = (si + 1) * radial + ((r + 1) % radial)
      indices.push(a, c, b, b, c, d)
    }
  }
  // End caps
  for (const [si, flip] of [[0, true], [segs, false]]) {
    const p = curve.getPoint(si / segs)
    const center = positions.length / 3
    positions.push(p.x, p.y, p.z)
    const base = si * radial
    colors.push(colors[base * 3], colors[base * 3 + 1], colors[base * 3 + 2])
    for (let r = 0; r < radial; r++) {
      const a = base + r
      const b = base + ((r + 1) % radial)
      if (flip) indices.push(center, a, b)
      else indices.push(center, b, a)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// Thin dark inverted-hull outline for a hand-inked comic look
function outlineMesh(geo, width) {
  const g = geo.clone()
  const pos = g.attributes.position
  const nor = g.attributes.normal
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * width, pos.getY(i) + nor.getY(i) * width, pos.getZ(i) + nor.getZ(i) * width)
  }
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide }))
  m.castShadow = false
  return m
}

function addSkinned(parent, geo, mat, outline = 0.45) {
  parent.add(shade(new THREE.Mesh(geo, mat)))
  if (outline > 0) parent.add(outlineMesh(geo, outline))
}

function skinColorFn(skin, belly, team, stripeRange, extra) {
  const cSkin = new THREE.Color(skin)
  const cBelly = new THREE.Color(belly)
  const cDark = new THREE.Color(skin).multiplyScalar(0.62)
  const cTeam = new THREE.Color(team)
  return (out, t, sa, ca) => {
    out.copy(cSkin).lerp(cBelly, smooth01(-0.05, -0.7, sa)).lerp(cDark, smooth01(0.45, 1, sa) * 0.55)
    if (stripeRange && t > stripeRange[0] && t < stripeRange[1] && sa > 0.2 && Math.floor(t * 46) % 3 === 0) out.copy(cTeam)
    if (extra) extra(out, t, sa, ca)
  }
}

function addLimb(parent, nodes, mat, z, outline) {
  const hip = nodes[0]
  const pivot = new THREE.Group()
  pivot.position.set(hip[0], hip[1], z)
  const local = nodes.map((n) => [n[0] - hip[0], n[1] - hip[1], 0, n[3], n[4]])
  addSkinned(pivot, spineGeometry(local, { segs: 14, radial: 10 }), mat, outline)
  parent.add(pivot)
  return pivot
}

function addComicEye(parent, x, y, z, r, side) {
  const white = new THREE.MeshStandardMaterial({ color: '#fff8e6', roughness: 0.3 })
  const black = new THREE.MeshStandardMaterial({ color: '#120d08', roughness: 0.2 })
  const eye = new THREE.Mesh(SPHERE, white)
  eye.scale.setScalar(r)
  eye.position.set(x, y, z * side)
  parent.add(eye)
  const pupil = new THREE.Mesh(SPHERE, black)
  pupil.scale.setScalar(r * 0.55)
  pupil.position.set(x + r * 0.35, y + r * 0.05, (z + r * 0.62) * side)
  parent.add(pupil)
  const glint = new THREE.Mesh(SPHERE, new THREE.MeshBasicMaterial({ color: '#ffffff' }))
  glint.scale.setScalar(r * 0.18)
  glint.position.set(x + r * 0.55, y + r * 0.35, (z + r * 0.8) * side)
  parent.add(glint)
}

function addBrow(parent, mat, x, y, z, w, side) {
  const brow = shade(new THREE.Mesh(SPHERE, mat))
  brow.scale.set(w * 1.3, w * 0.42, w * 0.7)
  brow.position.set(x, y, z * side)
  brow.rotation.z = -0.28
  parent.add(brow)
}

const BIPEDS = {
  raptor: {
    spine: [[25, 19, 0, 0.3, 0.3], [21.5, 19.3, 0, 1.7, 1.9], [16, 20.6, 0, 2.9, 3.3], [11, 18.6, 0, 2.3, 2.7], [5.5, 15, 0, 4.1, 4.8], [-1, 13.8, 0, 4.7, 5.3], [-7, 14.2, 0, 4.1, 4.5], [-14, 14.8, 0, 2.7, 2.9], [-22, 15.3, 0, 1.5, 1.5], [-30, 15.8, 0, 0.6, 0.6], [-34, 16, 0, 0.12, 0.12]],
    jaw: [[13.5, 17.6, 0, 1.6, 1.0], [18, 17.6, 0, 1.3, 0.8], [22.5, 18.1, 0, 0.4, 0.4]],
    eye: [16.8, 21.4, 2.3, 1.05],
    leg: [[-5, 14, 0, 3.3, 3.8], [-2.5, 8.5, 0, 2.0, 2.1], [-5.5, 3.6, 0, 1.1, 1.1], [-3.4, 0.9, 0, 0.9, 0.7]],
    legZ: 3.9,
    arm: [[6, 12.5, 0, 1.1, 1.1], [8, 9.8, 0, 0.8, 0.8], [10.5, 9.2, 0, 0.45, 0.45]],
    armZ: 3.3,
    teeth: { from: 15, to: 21.5, y: 17.9, z: 1.45, size: 0.85 },
    stripes: [0.34, 0.74],
  },
  trex: {
    spine: [[31, 30.5, 0, 0.8, 0.9], [27, 31.2, 0, 3.2, 3.8], [21, 32.6, 0, 5.0, 5.6], [15, 31, 0, 5.2, 5.8], [9.5, 27, 0, 4.8, 5.6], [4, 23, 0, 7.0, 8.0], [-3, 22, 0, 7.8, 8.6], [-10, 23, 0, 6.8, 7.3], [-19, 23.6, 0, 4.4, 4.8], [-29, 24.1, 0, 2.6, 2.8], [-38, 24.5, 0, 1.1, 1.1], [-44, 24.6, 0, 0.2, 0.2]],
    jaw: [[14, 27.5, 0, 3.6, 2.2], [21, 27.6, 0, 3.0, 1.6], [28.5, 28.8, 0, 1.2, 0.9]],
    eye: [20.5, 34.6, 4.4, 1.5],
    leg: [[-8, 22, 0, 5.4, 6.2], [-4, 12, 0, 3.4, 3.6], [-9, 4.5, 0, 2.2, 2.2], [-5.5, 0.9, 0, 1.9, 1.0]],
    legZ: 6.2,
    arm: [[7.5, 19, 0, 1.2, 1.2], [9.5, 16.2, 0, 0.8, 0.8], [11, 15.4, 0, 0.45, 0.45]],
    armZ: 5.6,
    teeth: { from: 16, to: 29, y: 28.6, z: 3.1, size: 1.5 },
    stripes: [0.3, 0.7],
  },
}

function buildBiped(rig, parts, kind, o) {
  const d = BIPEDS[kind]
  const s = o.scale
  const S = (n) => [n[0] * s, n[1] * s, (n[2] || 0) * s, n[3] * s, n[4] * s]
  const ol = 0.42 * Math.max(0.75, s)
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  const limbMat = std(o.skin, { roughness: 0.66 })
  const darkSkin = std(new THREE.Color(o.skin).multiplyScalar(0.6), { roughness: 0.7 })
  const ivory = std('#f5ecd2', { roughness: 0.35 })
  const claw = std('#2a2219', { roughness: 0.5 })

  addSkinned(rig, spineGeometry(d.spine.map(S), { segs: 56, radial: 18, colorFn: skinColorFn(o.skin, o.belly, o.team, o.stripes ? d.stripes : null) }), skinMat, ol)

  const hinge = S(d.jaw[0])
  const jaw = new THREE.Group()
  jaw.position.set(hinge[0], hinge[1], 0)
  const jawNodes = d.jaw.map(S).map((n) => [n[0] - hinge[0], n[1] - hinge[1], 0, n[3], n[4]])
  addSkinned(jaw, spineGeometry(jawNodes, { segs: 16, radial: 12, colorFn: (c) => c.set(o.belly) }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 }), ol * 0.8)
  rig.add(jaw)
  parts.jaw = jaw

  if (o.teeth) {
    const tt = d.teeth
    const tg = new THREE.ConeGeometry(0.42 * tt.size * s, 1.7 * tt.size * s, 5)
    tg.rotateX(Math.PI)
    for (let x = tt.from; x <= tt.to; x += 1.4 * tt.size) {
      for (const side of [1, -1]) {
        const tooth = new THREE.Mesh(tg, ivory)
        tooth.position.set(x * s, tt.y * s - 0.6 * tt.size * s, side * tt.z * s)
        rig.add(tooth)
      }
    }
  }

  const [ex, ey, ez, er] = d.eye
  for (const side of [1, -1]) {
    addComicEye(rig, ex * s, ey * s, ez * s, er * s, side)
    addBrow(rig, darkSkin, (ex - 0.2) * s, (ey + er * 0.95) * s, (ez + 0.2) * s, er * s * 1.2, side)
  }

  if (o.crest) {
    const team = std(o.team, { roughness: 0.4 })
    const fg = new THREE.ConeGeometry(0.75 * s, 5.2 * s, 6)
    fg.translate(0, 2.6 * s, 0)
    ;[[14.2, 23.2, 0.9], [12, 21.8, 1.1], [9.8, 20.2, 1.25], [7.6, 18.6, 1.35]].forEach(([x, y, rz]) => {
      const f = shade(new THREE.Mesh(fg, team))
      f.position.set(x * s, y * s, 0)
      f.rotation.z = rz
      rig.add(f)
    })
  }

  parts.legs = []
  for (const side of [1, -1]) {
    const leg = addLimb(rig, d.leg.map(S), limbMat, side * d.legZ * s, ol * 0.8)
    const foot = d.leg[d.leg.length - 1]
    const hip = d.leg[0]
    for (let k = -1; k <= 1; k++) {
      const toe = shade(new THREE.Mesh(new THREE.ConeGeometry(0.45 * s, 2.6 * s, 5), claw))
      toe.rotation.z = -Math.PI / 2
      toe.position.set((foot[0] - hip[0] + 2) * s, (foot[1] - hip[1] - 0.3) * s, k * 0.8 * s)
      leg.add(toe)
    }
    parts.legs.push(leg)
    addLimb(rig, d.arm.map(S), limbMat, side * d.armZ * s, ol * 0.6)
  }
}

function buildTriceratops(rig, parts, team, wild) {
  const skin = wild ? '#8a7254' : '#7e7058'
  const belly = '#c2b48f'
  const ol = 0.55
  const cBeak = new THREE.Color('#3a3128')
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 })
  const limbMat = std(skin, { roughness: 0.78 })
  const ivory = std('#f3ead2', { roughness: 0.35 })
  const frillMat = std('#9a7d58', { roughness: 0.6 })
  const teamMat = std(team, { roughness: 0.45 })

  const spine = [[27.5, 11.5, 0, 0.4, 0.4], [24.5, 12.5, 0, 2.4, 2.6], [20, 14.5, 0, 4.3, 4.8], [14.5, 16.5, 0, 5.2, 5.8], [9, 17.5, 0, 6.0, 6.6], [3, 18.5, 0, 8.6, 8.8], [-5, 19, 0, 10.2, 9.6], [-13, 18.8, 0, 9.0, 8.6], [-20, 17, 0, 5.4, 5.2], [-28, 14.2, 0, 2.8, 2.6], [-34, 12, 0, 0.3, 0.3]]
  addSkinned(rig, spineGeometry(spine, {
    segs: 56,
    radial: 18,
    colorFn: skinColorFn(skin, belly, team, [0.36, 0.72], (out, t) => {
      if (t < 0.075) out.copy(cBeak)
    }),
  }), bodyMat, ol)

  // Scalloped neck frill with team-painted inner shield
  const frillShape = (R, bump) => {
    const sh = new THREE.Shape()
    sh.moveTo(-5, 0)
    const N = 14
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * 1.1 - (i / N) * Math.PI * 1.2
      const r = R + (i % 2 ? bump : 0)
      sh.lineTo(Math.cos(a) * r, 3 + Math.sin(a) * r)
    }
    sh.lineTo(5, 0)
    sh.lineTo(-5, 0)
    return sh
  }
  const fg = new THREE.ExtrudeGeometry(frillShape(13, 1.8), { depth: 1.6, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.5, bevelSegments: 2 })
  fg.translate(0, 0, -0.8)
  fg.rotateY(Math.PI / 2)
  const frill = new THREE.Group()
  frill.position.set(11.5, 18, 0)
  frill.rotation.z = 0.55
  addSkinned(frill, fg, frillMat, 0.5)
  const ig = new THREE.ExtrudeGeometry(frillShape(8.5, 0.8), { depth: 0.6, bevelEnabled: false })
  ig.rotateY(Math.PI / 2)
  const inner = shade(new THREE.Mesh(ig, teamMat))
  inner.position.set(1.4, 1.2, 0)
  frill.add(inner)
  rig.add(frill)

  const hg = new THREE.ConeGeometry(1.5, 15, 12)
  hg.translate(0, 7.5, 0)
  for (const side of [1, -1]) {
    const horn = new THREE.Mesh(hg, ivory)
    horn.position.set(18.5, 19.2, side * 3.2)
    horn.rotation.set(side * -0.12, 0, -1.05)
    addSkinnedMesh(rig, horn, 0)
    addComicEye(rig, 18, 17.6, 4.3, 1.2, side)
    addBrow(rig, std(new THREE.Color(skin).multiplyScalar(0.6)), 17.8, 18.9, 4.4, 1.5, side)
  }
  const ng = new THREE.ConeGeometry(1.2, 6, 10)
  ng.translate(0, 3, 0)
  const nose = shade(new THREE.Mesh(ng, ivory))
  nose.position.set(23, 14.5, 0)
  nose.rotation.z = -0.55
  rig.add(nose)

  parts.legs = []
  const front = [[4, 15, 0, 3.8, 3.8], [5, 8, 0, 2.9, 2.9], [5.5, 1.8, 0, 2.6, 2.4], [6.5, 0.6, 0, 2.5, 1.5]]
  const hind = [[-13, 16, 0, 4.8, 4.8], [-11.5, 8.5, 0, 3.4, 3.4], [-13.5, 1.8, 0, 2.8, 2.6], [-12.5, 0.6, 0, 2.7, 1.5]]
  for (const [nodes, z] of [[front, 7], [front, -7], [hind, 7.6], [hind, -7.6]]) {
    parts.legs.push(addLimb(rig, nodes, limbMat, z, 0.45))
  }

}

function addSkinnedMesh(parent, mesh, outline) {
  shade(mesh)
  parent.add(mesh)
  if (outline > 0) {
    const o = outlineMesh(mesh.geometry, outline)
    o.position.copy(mesh.position)
    o.rotation.copy(mesh.rotation)
    parent.add(o)
  }
}

function wingGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(6, 0)
  shape.lineTo(2, 34)
  shape.lineTo(-4, 30)
  shape.quadraticCurveTo(-7, 14, -13, 0)
  shape.lineTo(6, 0)
  const g = new THREE.ShapeGeometry(shape)
  g.rotateX(Math.PI / 2)
  return g
}

function buildPteranodon(rig, parts, team) {
  const skin = '#a7804f'
  const membrane = std('#c99a62', { roughness: 0.72, side: THREE.DoubleSide })
  const teamMat = std(team, { roughness: 0.42, side: THREE.DoubleSide })
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  const boneMat = std('#8d6a40', { roughness: 0.6 })

  const flyer = new THREE.Group()
  flyer.position.y = PTERANODON_ALTITUDE
  rig.add(flyer)
  parts.flyer = flyer

  const cBeak = new THREE.Color('#e0bf82')
  addSkinned(flyer, spineGeometry([[26, 0.6, 0, 0.2, 0.2], [16, 1.2, 0, 1.0, 1.1], [10, 1.8, 0, 2.2, 2.6], [6, 1.2, 0, 2.1, 2.3], [1, 0, 0, 3.3, 3.4], [-6, 0, 0, 2.8, 2.6], [-12, 0.4, 0, 0.4, 0.4]], {
    segs: 40,
    radial: 14,
    colorFn: skinColorFn(skin, '#e6d3a8', team, null, (out, t) => {
      if (t < 0.3) out.copy(cBeak)
    }),
  }), bodyMat, 0.35)
  const cg = new THREE.ConeGeometry(2.2, 13, 8)
  cg.translate(0, 6.5, 0)
  const crest = new THREE.Mesh(cg, teamMat)
  crest.position.set(8.5, 3, 0)
  crest.rotation.z = 1.2
  addSkinnedMesh(flyer, crest, 0.3)
  for (const side of [1, -1]) addComicEye(flyer, 11, 3.3, 1.9, 0.75, side)

  const geo = wingGeometry()
  const boneGeo = spineGeometry([[6, 0.3, 0, 0.9, 0.9], [4, 0.6, 17, 0.7, 0.7], [2, 0.4, 34, 0.25, 0.25]], { segs: 12, radial: 8 })
  for (const side of [1, -1]) {
    const wing = new THREE.Group()
    wing.position.set(2, 0.5, side * 3)
    const inner = new THREE.Group()
    inner.scale.z = side
    inner.add(shade(new THREE.Mesh(geo, membrane)))
    inner.add(shade(new THREE.Mesh(boneGeo, boneMat)))
    const stripe = shade(new THREE.Mesh(new THREE.BoxGeometry(4, 0.6, 16), teamMat))
    stripe.position.set(-1, 0.4, 15)
    inner.add(stripe)
    wing.add(inner)
    flyer.add(wing)
    if (side === 1) parts.wingL = wing
    else parts.wingR = wing
  }
}

function createStylizedDinoMesh(unitType, factionHex, isWild, models) {
  if (EXTERNAL_GLB_MODELS.has(unitType)) {
    const clone = EXTERNAL_GLB_MODELS.get(unitType).clone(true)
    clone.traverse((child) => {
      if (child.isMesh) shade(child)
    })
    return { rig: clone, parts: {} }
  }
  if (models) {
    return models.wrap(unitType, () => createStylizedDinoMesh(unitType, factionHex, isWild), factionHex, UNIT_VISUAL_SCALE)
  }
  const rig = new THREE.Group()
  const parts = {}
  if (unitType === 'forager') {
    buildBiped(rig, parts, 'raptor', { scale: 0.64, skin: '#93ad55', belly: '#e3dca4', team: factionHex, stripes: true })
    const crateMat = std('#ef4444', { emissive: '#ef4444', emissiveIntensity: 0.3 })
    const crate = new THREE.Group()
    const box = shade(new THREE.Mesh(new THREE.BoxGeometry(6.5, 5, 6.5), crateMat))
    crate.add(box)
    crate.add(outlineMesh(box.geometry, 0.35))
    crate.position.set(-1.5, 14.5, 0)
    crate.visible = false
    crate.material = crateMat
    rig.add(crate)
    parts.carryMesh = crate
  } else if (unitType === 'raptor') {
    buildBiped(rig, parts, 'raptor', {
      scale: 1, teeth: true, crest: true, stripes: true,
      skin: isWild ? '#8f7048' : '#5f7f3a', belly: '#d8cd96', team: factionHex,
    })
  } else if (unitType === 'triceratops') {
    buildTriceratops(rig, parts, factionHex, isWild)
  } else if (unitType === 'pteranodon') {
    buildPteranodon(rig, parts, factionHex)
  } else {
    buildBiped(rig, parts, 'trex', { scale: 1, teeth: true, stripes: true, skin: '#5d6e3a', belly: '#b3a774', team: factionHex })
  }
  rig.scale.setScalar(UNIT_VISUAL_SCALE)
  return {
    rig, parts,
    dispose() {
      rig.removeFromParent()
      const owned = new Set()
      rig.traverse((part) => {
        if (!part.isMesh) return
        if (part.geometry !== SPHERE) owned.add(part.geometry)
        owned.add(part.material)
      })
      for (const resource of owned) resource.dispose()
    },
  }
}

function animateRig(entry, u, dt) {
  const { parts, rig } = entry
  if (parts.specimen) {
    if (!parts.specimen.update(u, dt)) animateRig(parts.specimen.classic, u, dt)
    return
  }
  if (parts.carryMesh) {
    parts.carryMesh.visible = u.carryAmount > 0 && Boolean(u.carryType)
    if (parts.carryMesh.visible) {
      const color = u.carryType === 'food' ? '#ef4444' : u.carryType === 'wood' ? '#9a6332' : '#d4d4d8'
      parts.carryMesh.material.color.set(color)
      parts.carryMesh.material.emissive.set(color)
    }
  }
  const speed = Math.hypot(u.vx || 0, u.vy || 0)
  const moving = u.displayWalking ?? (speed > 5)
  const ph = u.animPhase || 0
  if (parts.tail) {
    parts.tail.rotation.y = Math.sin(ph * 0.9) * (moving ? 0.25 : 0.1)
  }
  if (parts.legs) {
    parts.legs.forEach((leg, i) => {
      const off = (i % 2 ? Math.PI : 0) + (i >= 2 ? Math.PI : 0)
      leg.rotation.z = moving ? Math.sin(ph + off) * 0.6 : 0
    })
    rig.position.y = moving ? Math.abs(Math.sin(ph)) * 1.3 : 0
    if (parts.legs.length === 2) rig.rotation.z = moving ? -0.08 : 0
  }
  if (parts.wingL && parts.wingR && parts.flyer) {
    const flap = Math.sin(ph * 0.95) * 0.6
    parts.wingL.rotation.x = -flap
    parts.wingR.rotation.x = flap
    parts.flyer.position.y = PTERANODON_ALTITUDE + Math.sin(ph * 0.5) * 4
    parts.flyer.rotation.x = Math.sin(ph * 0.3) * 0.12
  }
  if (parts.jaw) {
    parts.jaw.rotation.z = -(u.attackAnim || 0) * 0.55 - Math.max(0, Math.sin(ph * 0.25)) * 0.05
  }
}

// ==================== CAMPS, BUILDINGS, RESOURCES ====================
function makeWovenRim() {
  const twigs = []
  for (let course = 0; course < 3; course++) {
    for (let strand = 0; strand < 2; strand++) {
      const knots = Array.from({ length: 64 }, (_, i) => {
        const a = i * Math.PI / 32
        const twist = 8 * a + strand * Math.PI + course * .7
        const r = CAMP_BASE_RADIUS - 15 + course * 4 + 1.9 * Math.sin(twist) + .9 * Math.cos(3 * a)
        return new THREE.Vector3(Math.cos(a) * r, 3 + course * 4 + 1.9 * Math.cos(twist), Math.sin(a) * r)
      })
      const cane = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(knots, true), 96, 2.3, 5, true)
      twigs.push(colored(cane, strand ? '#b48754' : '#795233'))
    }
  }
  for (let i = 0; i < 16; i++) {
    const stake = new THREE.CylinderGeometry(1.3, 2.2, 17, 5)
      .rotateX(.45).translate(0, 7.5, CAMP_BASE_RADIUS - 10).rotateY(i * Math.PI / 8)
    twigs.push(colored(stake, '#65452f'))
  }
  return shade(new THREE.Mesh(mergeGeometries(twigs), std('#ffffff', { vertexColors: true, roughness: .96 })))
}

function makeShellMaterial() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#eee1bf'
  ctx.fillRect(0, 0, 256, 128)
  const rand = mulberry32(571)
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256
    const y = (rand() * .65 + rand() * .35) * 128
    ctx.fillStyle = i % 4 ? '#b5a080' : '#806c56'
    ctx.beginPath()
    ctx.ellipse(x, y, .6 + rand() * 2.8, .5 + rand() * 1.6, rand() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  return std('#ffffff', { map: makeCanvasTexture(canvas), roughness: .72 })
}

function createCampNest3D(camp, wovenRim, shell) {
  const group = new THREE.Group()
  group.position.set(camp.x, 0, camp.y)

  const moss = std('#5a6433', { roughness: 0.95 })
  group.add(wovenRim.clone())
  const bowl = shade(new THREE.Mesh(new THREE.CylinderGeometry(CAMP_BASE_RADIUS - 13, CAMP_BASE_RADIUS - 17, 6, 24), moss))
  bowl.position.y = 3
  group.add(bowl)

  for (const [ex, ez, rot] of [[-11, -7, -0.25], [11, -5, 0.3], [0, 10, 0.08]]) {
    const e = shade(new THREE.Mesh(SPHERE, shell))
    e.scale.set(8, 11.5, 8)
    e.position.set(ex, 13, ez)
    e.rotation.z = rot
    e.rotation.y = ex
    group.add(e)
  }

  const pole = shade(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.3, 72, 8), std('#4a3118')))
  pole.position.set(CAMP_BASE_RADIUS - 6, 36, -(CAMP_BASE_RADIUS - 12))
  group.add(pole)
  const flagMat = std('#8b7355', { roughness: 0.55, side: THREE.DoubleSide })
  const flagGeo = new THREE.PlaneGeometry(36, 20, 12, 1)
  flagGeo.translate(18, 0, 0)
  const flag = shade(new THREE.Mesh(flagGeo, flagMat))
  flag.position.set(CAMP_BASE_RADIUS - 6, 60, -(CAMP_BASE_RADIUS - 12))
  group.add(flag)

  const ringMat = new THREE.MeshBasicMaterial({ color: '#e5d4a6', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })
  const territoryRing = new THREE.Mesh(new THREE.RingGeometry(CAMP_CAPTURE_RADIUS - 3, CAMP_CAPTURE_RADIUS, 64), ringMat)
  territoryRing.rotation.x = -Math.PI / 2
  territoryRing.position.y = 0.8
  group.add(territoryRing)

  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(CAMP_BASE_RADIUS + 6, CAMP_BASE_RADIUS + 11, 48),
    new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide, depthWrite: false }),
  )
  selRing.rotation.x = -Math.PI / 2
  selRing.position.y = 1
  selRing.visible = false
  group.add(selRing)

  const capMat = new THREE.MeshBasicMaterial({ color: '#2563eb', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  const capRing = new THREE.Mesh(new THREE.RingGeometry(CAMP_BASE_RADIUS + 13, CAMP_BASE_RADIUS + 20, 48, 1, 0, Math.PI * 2), capMat)
  capRing.rotation.x = -Math.PI / 2
  capRing.position.y = 1.1
  capRing.visible = false
  group.add(capRing)

  const label = makeLabelSprite(camp.name, '#8a6a3a', 104)
  label.position.set(0, 14, CAMP_BASE_RADIUS + 18)
  group.add(label)

  const hpMat = new THREE.SpriteMaterial({ map: makeHpBarTexture(1), transparent: true, depthTest: false })
  const hpSprite = new THREE.Sprite(hpMat)
  hpSprite.scale.set(60, 8.5, 1)
  hpSprite.position.set(0, 80, 0)
  hpSprite.renderOrder = 31
  group.add(hpSprite)

  return { group, flag, flagGeo, flagMat, ringMat, selRing, capRing, capMat, hpSprite, hpMat, lastOwner: undefined, lastHpBucket: 20, lastCap: -1 }
}

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed
  const str = String(seed ?? '')
  let h = 0
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0
  return (h & 0xff) * 0.1
}

function waveFlag(entry, time, seed) {
  const pos = entry.flagGeo.attributes.position
  if (!entry.flagBase) entry.flagBase = Float32Array.from(pos.array)
  const base = entry.flagBase
  const phase = hashSeed(seed)
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3]
    pos.array[i * 3 + 2] = base[i * 3 + 2] + Math.sin(time * 5 + x * 0.25 + phase) * (x / 36) * 4
  }
  pos.needsUpdate = true
}

function createTechBuilding3D(b, factionHex) {
  const spec = BUILDING_TYPES[b.type]
  const r = spec?.radius || 40
  const group = new THREE.Group()
  group.position.set(b.x, 0, b.y)
  const wood = std('#6e4722', { roughness: 0.85 })
  const stone = std('#7a7468', { roughness: 0.88, flatShading: true })
  const team = std(factionHex, { roughness: 0.45 })
  const structure = new THREE.Group()
  group.add(structure)
  const add = (m) => structure.add(shade(m))

  if (b.type === 'enclosure') {
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 3, 3, 24), std('#6e7e3e', { roughness: 0.95 }))
    floor.position.y = 1.5
    add(floor)
    const hay = new THREE.Mesh(new THREE.CylinderGeometry(13, 16, 5, 10), std('#d1ad57', { roughness: 0.95 }))
    hay.position.set(-9, 4, 7)
    add(hay)
    const trough = new THREE.Mesh(new THREE.BoxGeometry(20, 7, 10), wood)
    trough.position.set(10, 5.5, -8)
    add(trough)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      const post = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 20, 8), wood)
      post.position.set(Math.cos(a) * (r - 3), 10, Math.sin(a) * (r - 3))
      add(post)
    }
    for (const y of [8, 15]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(r - 3, 1.6, 6, 28), wood)
      rail.rotation.x = Math.PI / 2
      rail.position.y = y
      add(rail)
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 2), team)
    banner.position.set(0, 16, -r + 2)
    add(banner)
  } else if (b.type === 'roost') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r, 36, 8), stone)
    base.position.y = 18
    add(base)
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.62, 28, 8), std('#91897a', { roughness: 0.84, flatShading: true }))
    upper.position.set(-2, 44, -2)
    add(upper)
    for (const ry of [0.45, -0.45]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(58, 3.5, 4.5), wood)
      beam.position.y = 57
      beam.rotation.y = ry
      add(beam)
    }
    const eyrie = new THREE.Mesh(new THREE.TorusGeometry(13, 4.5, 8, 16), wood)
    eyrie.rotation.x = Math.PI / 2
    eyrie.position.y = 59
    add(eyrie)
    const pennant = new THREE.Mesh(new THREE.ConeGeometry(8, 22, 3), team)
    pennant.rotation.z = -Math.PI / 2
    pennant.position.set(16, 66, 0)
    add(pennant)
  } else {
    const crater = new THREE.Mesh(new THREE.TorusGeometry(r - 7, 11, 10, 28), std('#534b42', { roughness: 0.9 }))
    crater.rotation.x = Math.PI / 2
    crater.position.y = 9
    add(crater)
    const lava = new THREE.Mesh(
      new THREE.CylinderGeometry(r - 12, r - 12, 4, 24),
      std('#b83d14', { emissive: '#ff5a1f', emissiveIntensity: 0.8, roughness: 0.5 }),
    )
    lava.position.y = 2
    structure.add(lava)
    const bone = std('#f2e8cc', { roughness: 0.42 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const rib = new THREE.Mesh(new THREE.TorusGeometry(16, 2.5, 8, 14, Math.PI * 0.72), bone)
      rib.position.set(Math.cos(a) * (r - 12), 16, Math.sin(a) * (r - 12))
      rib.rotation.y = -a + Math.PI / 2
      add(rib)
    }
    const trim = new THREE.Mesh(new THREE.TorusGeometry(r - 2, 2.4, 6, 28), team)
    trim.rotation.x = Math.PI / 2
    trim.position.y = 18
    add(trim)
  }

  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(r + 5, r + 9, 40),
    new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide, depthWrite: false }),
  )
  selRing.rotation.x = -Math.PI / 2
  selRing.position.y = 1
  selRing.visible = false
  group.add(selRing)

  const label = makeLabelSprite(spec?.shortName || b.type, factionHex, 100)
  label.position.set(0, b.type === 'roost' ? 82 : 46, 0)
  group.add(label)
  return { group, structure, selRing }
}

function createResourceNode3D(res, coniferGeo) {
  const group = new THREE.Group()
  group.position.set(res.x, 0, res.y)
  const body = new THREE.Group()
  group.add(body)

  if (res.type === 'wood') {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })
    for (const [ox, oz, s] of [[0, 0, 1.15], [-14, 9, 0.9], [13, 8, 0.95], [2, -13, 0.85]]) {
      const tree = shade(new THREE.Mesh(coniferGeo, mat))
      tree.position.set(ox, 0, oz)
      tree.scale.setScalar(s)
      body.add(tree)
    }
    const log = shade(new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 18, 10), std('#8b5a2b')))
    log.rotation.z = Math.PI / 2
    log.position.set(4, 2.6, 16)
    body.add(log)
  } else if (res.type === 'stone') {
    const mat = ROCK_MAT()
    const seedBase = Math.floor(res.x * 3 + res.y * 7)
    for (const [rx, rz, rad, rot, k] of [[0, 0, 16, 0.3, 0], [-14, 8, 11, 1.4, 1], [13, -6, 10.5, 2.2, 2], [6, 13, 7.5, 0.9, 3], [-9, -11, 6.5, 2.8, 4]]) {
      const m = shade(new THREE.Mesh(boulderGeometry(seedBase + k * 13, { light: true }), mat))
      m.scale.setScalar(rad)
      m.position.set(rx, 0, rz)
      m.rotation.y = rot
      body.add(m)
    }
    const shardGeo = new THREE.TetrahedronGeometry(2.4, 0)
    const shardMat = std('#c9c2b2', { roughness: 0.8, flatShading: true })
    for (let i = 0; i < 6; i++) {
      const sh = shade(new THREE.Mesh(shardGeo, shardMat))
      const a = i * 1.1
      sh.position.set(Math.cos(a) * 21, 0.8, Math.sin(a) * 19)
      sh.rotation.set(a, a * 2, a * 0.5)
      body.add(sh)
    }
  } else {
    const bush = std('#3d6e2c', { roughness: 0.85 })
    const berry = std('#e11d48', { emissive: '#be123c', emissiveIntensity: 0.35, roughness: 0.3 })
    for (const [bx, bz, rad] of [[0, 0, 12], [-11, 5, 9.5], [11, 4, 10], [0, -10, 9.5]]) {
      const m = shade(new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 2), bush))
      m.scale.set(1, 0.75, 1)
      m.position.set(bx, rad * 0.55, bz)
      body.add(m)
    }
    const rand = mulberry32(Math.floor(res.x * 7 + res.y))
    for (let i = 0; i < 22; i++) {
      const a = rand() * Math.PI * 2
      const rr = 5 + rand() * 11
      const b = new THREE.Mesh(SPHERE, berry)
      b.scale.setScalar(2.1)
      b.position.set(Math.cos(a) * rr, 8 + rand() * 8, Math.sin(a) * rr)
      body.add(b)
    }
  }

  const style = RES_STYLE[res.type]
  const resRad = Number.isFinite(res.radius) ? res.radius : res.type === 'wood' ? 24 : 22
  const harvestRing = new THREE.Mesh(
    new THREE.RingGeometry(resRad + 5, resRad + 9, 40),
    new THREE.MeshBasicMaterial({ color: style.color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
  )
  harvestRing.rotation.x = -Math.PI / 2
  harvestRing.position.y = 0.9
  harvestRing.visible = false
  group.add(harvestRing)

  const badgeCanvas = document.createElement('canvas')
  badgeCanvas.width = 540
  badgeCanvas.height = 144
  drawResourceBadge(badgeCanvas, res.type, res.amount)
  const badgeTex = new THREE.CanvasTexture(badgeCanvas)
  badgeTex.colorSpace = THREE.SRGBColorSpace
  badgeTex.minFilter = THREE.LinearMipmapLinearFilter
  badgeTex.magFilter = THREE.LinearFilter
  badgeTex.generateMipmaps = true
  badgeTex.anisotropy = 8
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false, toneMapped: false }))
  badge.scale.set(72, 19.2, 1)
  badge.position.set(0, res.type === 'wood' ? 70 : 40, 0)
  badge.renderOrder = 32
  group.add(badge)

  return { group, body, harvestRing, badge, badgeCanvas, badgeTex, lastAmount: Math.ceil(res.amount) }
}

// ==================== SHARED WORLD BUILDER ====================
function createBaseRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.outputColorSpace = THREE.SRGBColorSpace
  return renderer
}

function buildWorld(renderer, { camps, resources, seed, biome = null, waterPonds = null }) {
  const activePonds = waterPonds || WATER_PONDS
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(biome?.fogColor || '#c6d8c2', 2200, 5800)
  const disposables = []

  // Sky dome gradient
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(7000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(biome?.skyTop || '#5f9fd6') },
        horizon: { value: new THREE.Color(biome?.skyHorizon || '#d6e6d8') },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 horizon; varying vec3 vP; void main(){ float t = smoothstep(-0.05, 0.55, vP.y); gl_FragColor = vec4(mix(horizon, top, t), 1.0); }',
    }),
  )
  sky.renderOrder = -10
  scene.add(sky)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.35
  pmrem.dispose()
  disposables.push(envTex)

  scene.add(new THREE.HemisphereLight(biome?.hemiSky || '#e4f2ff', biome?.hemiGround || '#546832', 0.86))
  const sun = new THREE.DirectionalLight(biome?.sunColor || '#fff2d6', biome?.sunIntensity || 2.55)
  sun.castShadow = true
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.8
  sun.shadow.camera.near = 50
  sun.shadow.camera.far = 3200
  scene.add(sun)
  scene.add(sun.target)

  // Ground with high-frequency detail + procedural micro-normal relief in fragment shader
  const { tex: groundTex, trailPoints } = createGroundTexture(seed, { biome, camps, waterPonds: activePonds })
  groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const detailTex = createDetailTexture()
  detailTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  disposables.push(groundTex, detailTex)
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.9, metalness: 0 })
  groundMat.onBeforeCompile = (shader) => {
    injectFow(shader)
    shader.uniforms.detailMap = { value: detailTex }
    shader.uniforms.detailRepeat = { value: new THREE.Vector2(W / 85, H / 85) }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nuniform vec2 detailRepeat;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 duv = vMapUv * detailRepeat;
        float d1 = texture2D(detailMap, duv).r;
        float d2 = texture2D(detailMap, duv * 0.21 + vec2(0.37, 0.71)).r;
        diffuseColor.rgb *= (0.56 + 0.88 * d1) * (0.84 + 0.32 * d2);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 nuv = vMapUv * detailRepeat;
        float hC = texture2D(detailMap, nuv).r;
        float hX = texture2D(detailMap, nuv + vec2(0.003, 0.0)).r;
        float hY = texture2D(detailMap, nuv + vec2(0.0, 0.003)).r;
        normal = normalize(normal + vec3((hC - hX) * 0.75, (hC - hY) * 0.75, 0.0));`,
      )
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W, H), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(W / 2, 0, H / 2)
  ground.receiveShadow = true
  scene.add(ground)

  // Surrounding rolling hills (frame the map like a real valley)
  const hillGeo = new THREE.PlaneGeometry(W + 5000, H + 5000, 180, 140)
  hillGeo.rotateX(-Math.PI / 2)
  hillGeo.translate(W / 2, 0, H / 2)
  const hp = hillGeo.attributes.position
  const hillColors = new Float32Array(hp.count * 3)
  const cGrass = new THREE.Color(biome?.hillGrass || '#5b7934')
  const cDry = new THREE.Color(biome?.hillDry || '#7f7a4c')
  const cRock = new THREE.Color(biome?.hillRock || '#8c8677')
  const tmp = new THREE.Color()
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i)
    const z = hp.getZ(i)
    const y = hillHeight(x, z)
    hp.setY(i, y)
    const t = Math.max(0, Math.min(1, y / 260))
    tmp.copy(cGrass).lerp(cDry, Math.min(1, t * 1.6)).lerp(cRock, Math.max(0, t - 0.55) * 2)
    hillColors[i * 3] = tmp.r
    hillColors[i * 3 + 1] = tmp.g
    hillColors[i * 3 + 2] = tmp.b
  }
  hillGeo.setAttribute('color', new THREE.BufferAttribute(hillColors, 3))
  hillGeo.computeVertexNormals()
  const hills = new THREE.Mesh(hillGeo, fowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })))
  hills.receiveShadow = true
  scene.add(hills)

  // Organic sculpted lakes with 3-tier depth, animated shimmer ripples, shore rocks & reeds
  const isLavaBiome = biome?.id === 'caldera'
  const waterTex = createWaterRippleTexture(isLavaBiome)
  waterTex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  disposables.push(waterTex)
  const shallowMat = fowify(
    new THREE.MeshStandardMaterial({
      color: isLavaBiome ? '#69341d' : '#73a89a',
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
    }),
  )
  const waterMat = fowify(
    new THREE.MeshStandardMaterial({
      color: biome?.waterSurface || '#3b8a88',
      map: waterTex,
      roughness: isLavaBiome ? 0.35 : 0.08,
      metalness: isLavaBiome ? 0.05 : 0.14,
      emissive: isLavaBiome ? new THREE.Color('#8a2b0d') : new THREE.Color('#000000'),
      emissiveIntensity: isLavaBiome ? 0.45 : 0,
      transparent: true,
      opacity: isLavaBiome ? 0.94 : 0.86,
    }),
  )
  const deepMat = fowify(
    new THREE.MeshStandardMaterial({
      color: biome?.waterDeep || '#24625f',
      roughness: 0.18,
    }),
  )
  const shoreRockMat = fowify(ROCK_MAT())
  const shoreReedMat = fowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }))
  const shoreRockGeos = [boulderGeometry(811), boulderGeometry(827)]
  const shoreReedGeo = grassTuftGeometry()
  const waterMeshes = []
  for (const p of activePonds) {
    const pSeed = pondSeedFor(p)
    const pRand = mulberry32(pSeed + 19)

    const shallow = new THREE.Mesh(createOrganicPondGeometry(p.rx, p.ry, pSeed, 1.03, 56), shallowMat)
    shallow.position.set(p.x, 0.25, p.y)
    shallow.receiveShadow = true
    scene.add(shallow)

    const deep = new THREE.Mesh(createOrganicPondGeometry(p.rx, p.ry, pSeed + 53, 0.68, 48), deepMat)
    deep.position.set(p.x + (pRand() - 0.5) * p.rx * 0.14, 0.42, p.y + (pRand() - 0.5) * p.ry * 0.14)
    scene.add(deep)

    const surface = new THREE.Mesh(createOrganicPondGeometry(p.rx, p.ry, pSeed, 0.98, 60), waterMat)
    surface.position.set(p.x, 0.62, p.y)
    surface.receiveShadow = true
    scene.add(surface)
    waterMeshes.push(surface)

    // Scatter chiseled shore rocks & tall reeds organically along each lake's unique waterline
    const propCount = Math.max(7, Math.min(14, Math.round((p.rx + p.ry) / 34)))
    for (let k = 0; k < propCount; k++) {
      const a = (k / propCount) * Math.PI * 2 + (pRand() - 0.5) * 0.35
      const f = pondRadiusFactor(a, pSeed)
      const rxPos = p.x + Math.cos(a) * (p.rx * f + 6 + pRand() * 14)
      const rzPos = p.y + Math.sin(a) * (p.ry * f + 6 + pRand() * 14)
      if (k % 2 === 0) {
        const rock = new THREE.Mesh(shoreRockGeos[k % 2], shoreRockMat)
        const s = 4.5 + pRand() * 7.5
        rock.position.set(rxPos, 0, rzPos)
        rock.rotation.y = pRand() * Math.PI * 2
        rock.scale.set(s, s * (0.6 + pRand() * 0.4), s)
        rock.castShadow = true
        rock.receiveShadow = true
        scene.add(rock)
      } else if (!isLavaBiome) {
        const reed = new THREE.Mesh(shoreReedGeo, shoreReedMat)
        const s = 1.6 + pRand() * 1.1
        reed.position.set(rxPos, 0, rzPos)
        reed.rotation.y = pRand() * Math.PI * 2
        reed.scale.set(s, s * 1.55, s)
        scene.add(reed)
      }
    }
  }

  // Decorations (instanced trees, cycads, rocks, grass)
  const rand = mulberry32(seed + 7)
  const blocked = (x, z, margin = 0) => {
    for (const c of camps) if (Math.hypot(c.x - x, c.y - z) < 190 + margin) return true
    for (const p of activePonds) {
      const nx = (x - p.x) / (p.rx + 45 + margin)
      const nz = (z - p.y) / (p.ry + 45 + margin)
      if (nx * nx + nz * nz < 1) return true
    }
    for (const r of resources) if (Math.hypot(r.x - x, r.y - z) < 75 + margin) return true
    for (let i = 0; i < trailPoints.length; i += 2) {
      const tp = trailPoints[i]
      if (Math.abs(tp.x - x) < 55 + margin && Math.abs(tp.y - z) < 55 + margin) return true
    }
    return false
  }

  const coniferGeo = coniferGeometry()
  const treeDefs = [
    { geo: coniferGeo, list: [] },
    { geo: broadleafGeometry(), list: [] },
    { geo: cycadGeometry(), list: [] },
  ]
  const density = (x, z) =>
    0.5 + 0.5 * Math.sin(x * 0.0042 + 1.3) * Math.sin(z * 0.0051 + 0.4) + 0.25 * Math.sin(x * 0.011 - z * 0.009)

  for (let i = 0; i < 2600; i++) {
    const x = rand() * W
    const z = rand() * H
    const edge = Math.min(x, z, W - x, H - z)
    const p = edge < 110 ? 0.75 : density(x, z) > 0.78 ? 0.5 : 0.04
    if (rand() > p || blocked(x, z)) continue
    treeDefs[Math.floor(rand() * 3)].list.push([x, 0, z, 0.75 + rand() * 0.7])
  }
  for (let i = 0; i < 2400; i++) {
    const x = -1200 + rand() * (W + 2400)
    const z = -1200 + rand() * (H + 2400)
    if (x > 0 && x < W && z > 0 && z < H) continue
    if (rand() < 0.15) continue
    const y = hillHeight(x, z)
    treeDefs[rand() < 0.65 ? 0 : 1].list.push([x, y, z, 0.9 + rand() * 0.9])
  }
  const treeMat = fowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, flatShading: true }))
  const dummy = new THREE.Object3D()
  const col = new THREE.Color()
  for (const def of treeDefs) {
    if (!def.list.length) continue
    const mesh = new THREE.InstancedMesh(def.geo, treeMat, def.list.length)
    def.list.forEach(([x, y, z, s], idx) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, rand() * Math.PI * 2, 0)
      dummy.scale.set(s, s * (0.85 + rand() * 0.35), s)
      dummy.updateMatrix()
      mesh.setMatrixAt(idx, dummy.matrix)
      col.setHSL(0, 0, 0.82 + rand() * 0.3)
      mesh.setColorAt(idx, col)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }

  const rockVariants = [0, 1, 2].map((k) => ({ geo: boulderGeometry(500 + k * 31), list: [] }))
  for (let i = 0; i < 900; i++) {
    const x = rand() * W
    const z = rand() * H
    if (!blocked(x, z, -20)) rockVariants[i % 3].list.push([x, z, 4 + rand() * 11])
    if (rockVariants.reduce((n, v) => n + v.list.length, 0) >= 170) break
  }
  const rockMat = fowify(ROCK_MAT())
  for (const variant of rockVariants) {
    if (!variant.list.length) continue
    const rockMesh = new THREE.InstancedMesh(variant.geo, rockMat, variant.list.length)
    variant.list.forEach(([x, z, s], idx) => {
      dummy.position.set(x, 0, z)
      dummy.rotation.set(0, rand() * Math.PI * 2, 0)
      dummy.scale.set(s, s * (0.8 + rand() * 0.5), s)
      dummy.updateMatrix()
      rockMesh.setMatrixAt(idx, dummy.matrix)
    })
    rockMesh.castShadow = true
    rockMesh.receiveShadow = true
    rockMesh.computeBoundingSphere()
    scene.add(rockMesh)
  }

  const grassList = []
  for (let i = 0; i < 16000 && grassList.length < 7000; i++) {
    const x = rand() * W
    const z = rand() * H
    if (!blocked(x, z, -60)) grassList.push([x, z])
  }
  const grassMesh = new THREE.InstancedMesh(
    grassTuftGeometry(),
    fowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })),
    grassList.length,
  )
  grassList.forEach(([x, z], idx) => {
    dummy.position.set(x, 0, z)
    dummy.rotation.set(0, rand() * Math.PI * 2, 0)
    const s = 0.8 + rand() * 0.9
    dummy.scale.set(s, s, s)
    dummy.updateMatrix()
    grassMesh.setMatrixAt(idx, dummy.matrix)
    col.setHSL(0, 0, 0.8 + rand() * 0.35)
    grassMesh.setColorAt(idx, col)
  })
  grassMesh.receiveShadow = true
  grassMesh.computeBoundingSphere()
  scene.add(grassMesh)

  // Camps & resources
  const campEntries = new Map()
  const wovenRim = makeWovenRim()
  const shell = makeShellMaterial()
  for (const camp of camps) {
    const entry = createCampNest3D(camp, wovenRim, shell)
    fowifyObject(entry.group)
    scene.add(entry.group)
    campEntries.set(camp.id, entry)
  }
  const resourceEntries = new Map()
  for (const res of resources) {
    const entry = createResourceNode3D(res, coniferGeo)
    fowifyObject(entry.group)
    scene.add(entry.group)
    resourceEntries.set(res.id, entry)
  }

  return { scene, sun, sky, waterMeshes, waterTex, campEntries, resourceEntries, disposables }
}

function disposeScene(scene, renderer, extra = []) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
    mats.forEach((m) => {
      if (m.map) m.map.dispose()
      m.dispose()
    })
  })
  extra.forEach((t) => t.dispose())
  renderer.dispose()
}

function attachUnitDecor(root, spec, unitType) {
  const blobShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: BLOB_TEX(), transparent: true, depthWrite: false }),
  )
  blobShadow.rotation.x = -Math.PI / 2
  blobShadow.position.y = 0.5
  const r = spec.radius * (unitType === 'pteranodon' ? 2.2 : 2.6)
  blobShadow.scale.set(r, r, 1)
  root.add(blobShadow)
  return blobShadow
}

let blobTexCache = null
function BLOB_TEX() {
  if (!blobTexCache) blobTexCache = makeBlobShadowTexture()
  return blobTexCache
}

// ==================== IN-GAME 3D RENDERER ====================
export class Renderer3D {
  constructor(canvas, fog, engine, seed, onModelStatus, quality = 'medium') {
    this.canvas = canvas
    this.fog = fog
    this.models = new DinoModels(onModelStatus, fowify)
    this.renderer = createBaseRenderer(canvas)
    const biome = engine.scenario?.biomeId ? BIOMES[engine.scenario.biomeId] : null
    const world = buildWorld(this.renderer, {
      camps: engine.camps,
      resources: engine.resources,
      seed,
      biome,
      waterPonds: engine.waterPonds,
    })
    Object.assign(this, world)
    this.setQuality(quality)

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 10, 12000)
    this.raycaster = new THREE.Raycaster()
    this.shadowHalf = 0

    this.fogTex = fog.canvas ? new THREE.CanvasTexture(fog.canvas) : null
    if (this.fogTex) {
      this.fogTex.minFilter = THREE.LinearFilter
      this.fogTex.magFilter = THREE.LinearFilter
      this.fogTex.generateMipmaps = false
      FOW.fowMap.value = this.fogTex
      FOW.fowEnabled.value = 1
    }

    this.buildingEntries = new Map()
    this.unitEntries = new Map()
    this.effectEntries = new Map()

    this.ghostGroup = new THREE.Group()
    this.ghostMat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
    this.ghostRingMat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    const ghostDisc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 16, 32), this.ghostMat)
    ghostDisc.position.y = 8
    const ghostRing = new THREE.Mesh(new THREE.RingGeometry(1.06, 1.16, 48), this.ghostRingMat)
    ghostRing.rotation.x = -Math.PI / 2
    ghostRing.position.y = 1.2
    this.ghostGroup.add(ghostDisc, ghostRing)
    this.ghostGroup.visible = false
    this.scene.add(this.ghostGroup)

    this.rallyLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: '#fef08a', dashSize: 16, gapSize: 10 }),
    )
    this.rallyLine.visible = false
    this.scene.add(this.rallyLine)
    this.rallyFlag = new THREE.Group()
    const rfPole = shade(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 36, 8), std('#3b2611')))
    rfPole.position.y = 18
    this.rallyFlagMat = std('#d97706', { side: THREE.DoubleSide })
    const rfCloth = shade(new THREE.Mesh(new THREE.ConeGeometry(7, 20, 3), this.rallyFlagMat))
    rfCloth.rotation.z = -Math.PI / 2
    rfCloth.position.set(10, 31, 0)
    this.rallyFlag.add(rfPole, rfCloth)
    this.rallyFlag.visible = false
    this.scene.add(this.rallyFlag)

    this.lastWidth = 0
    this.lastHeight = 0
  }

  setQuality(quality) {
    const { renderer, sun } = this
    const maxRatio = quality === 'high' ? 2 : quality === 'low' ? 1 : 1.25
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio))
    renderer.shadowMap.enabled = quality !== 'low'
    const size = Math.min(renderer.capabilities.maxTextureSize, quality === 'high' ? 4096 : 2048)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    sun.shadow.mapSize.set(size, size)
    sun.shadow.needsUpdate = true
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

  clampTarget(cam) {
    cam.x = Math.max(80, Math.min(W - 80, cam.x))
    cam.y = Math.max(140, Math.min(H - 40, cam.y))
  }

  // Classic RTS framing: steeper when zoomed out, lower & closer when zoomed in
  updateCamera(cam) {
    const zoom = Math.max(0.45, Math.min(1.65, cam.zoom))
    const t = (zoom - 0.45) / 1.2
    const dist = 560 / zoom
    const pitch = THREE.MathUtils.degToRad(60 - t * 16)
    this.camera.position.set(cam.x, Math.sin(pitch) * dist, cam.y + Math.cos(pitch) * dist)
    this.camera.lookAt(cam.x, 0, cam.y - dist * 0.04)
    this.camera.updateMatrixWorld()
    this.sky.position.copy(this.camera.position)

    const half = Math.round(dist * 1.05)
    if (Math.abs(half - this.shadowHalf) > 15) {
      this.shadowHalf = half
      const sc = this.sun.shadow.camera
      sc.left = -half
      sc.right = half
      sc.top = half
      sc.bottom = -half
      sc.updateProjectionMatrix()
    }
    this.sun.position.set(cam.x - 600, 1100, cam.y - 420)
    this.sun.target.position.set(cam.x, 0, cam.y - dist * 0.2)
    this.sun.target.updateMatrixWorld()
  }

  screenToWorld(sx, sy, width, height) {
    const ndc = new THREE.Vector2((sx / width) * 2 - 1, -(sy / height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = new THREE.Vector3()
    if (this.raycaster.ray.intersectPlane(GROUND_PLANE, hit)) return { x: hit.x, y: hit.z }
    return { x: W / 2, y: H / 2 }
  }

  worldToScreen(wx, wy, heightY = 12, width = this.lastWidth, height = this.lastHeight) {
    const v = new THREE.Vector3(wx, heightY, wy).project(this.camera)
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, inFront: v.z >= -1 && v.z <= 1 }
  }

  getVisibleGroundQuad(width, height) {
    return [
      this.screenToWorld(0, 0, width, height),
      this.screenToWorld(width, 0, width, height),
      this.screenToWorld(width, height, width, height),
      this.screenToWorld(0, height, width, height),
    ]
  }

  syncAndRender({ width, height, camera, fog, engine, selectedUnitIds, previewUnitIds, selectedCampId, selectedBuildingId, buildGhost, fogUpdated, dt, modelLooks }) {
    this.models.setLooks(modelLooks)
    this.resize(width, height)
    this.updateCamera(camera)
    if (fogUpdated && this.fogTex) this.fogTex.needsUpdate = true
    const time = engine.time

    if (this.waterTex) {
      this.waterTex.offset.set(time * 0.018, time * 0.011)
    }
    this.waterMeshes.forEach((m, i) => {
      m.position.y = 0.62 + Math.sin(time * 2 + i) * 0.1
    })

    // Camps
    for (const camp of engine.camps) {
      const entry = this.campEntries.get(camp.id)
      if (!entry) continue
      const explored = fog.isExplored(camp.x, camp.y) || camp.ownerId === engine.localFactionId
      entry.group.visible = explored
      if (!explored) continue
      const owner = camp.ownerId ? engine.getFaction(camp.ownerId) : null
      if (entry.lastOwner !== camp.ownerId) {
        entry.lastOwner = camp.ownerId
        entry.flagMat.color.set(owner ? owner.color : '#8b7355')
        entry.ringMat.color.set(owner ? owner.color : '#e5d4a6')
      }
      waveFlag(entry, time, camp.id)
      entry.selRing.visible = camp.id === selectedCampId
      if (camp.captureProgress > 0 && camp.capturingFactionId) {
        entry.capMat.color.set(engine.getFaction(camp.capturingFactionId)?.color || '#2563eb')
        const bucket = Math.round(camp.captureProgress * 40)
        if (bucket !== entry.lastCap) {
          entry.lastCap = bucket
          entry.capRing.geometry.dispose()
          entry.capRing.geometry = new THREE.RingGeometry(CAMP_BASE_RADIUS + 13, CAMP_BASE_RADIUS + 20, 48, 1, Math.PI / 2, -Math.max(0.05, camp.captureProgress) * Math.PI * 2)
        }
        entry.capRing.visible = true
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

    // Resources (with floating badges)
    const hasSelectedForager = engine.units.some((u) => selectedUnitIds.has(u.id) && u.type === 'forager')
    for (const res of engine.resources) {
      const entry = this.resourceEntries.get(res.id)
      if (!entry) continue
      const show = res.amount > 0 && fog.isExplored(res.x, res.y)
      entry.group.visible = show
      if (!show) continue
      const s = 0.55 + 0.45 * (res.amount / res.maxAmount)
      entry.body.scale.setScalar(s)
      entry.harvestRing.visible = hasSelectedForager
      if (hasSelectedForager) {
        const p = 1 + Math.sin(time * 5 + res.x * 0.02) * 0.06
        entry.harvestRing.scale.set(p, p, 1)
      }
      const amt = Math.ceil(res.amount)
      if (amt !== entry.lastAmount) {
        entry.lastAmount = amt
        drawResourceBadge(entry.badgeCanvas, res.type, amt)
        entry.badgeTex.needsUpdate = true
      }
    }

    // Buildings
    const activeBuildingIds = new Set()
    for (const b of engine.buildings) {
      activeBuildingIds.add(b.id)
      let entry = this.buildingEntries.get(b.id)
      if (!entry) {
        entry = createTechBuilding3D(b, engine.getFaction(b.factionId)?.color || '#d97706')
        fowifyObject(entry.group)
        this.scene.add(entry.group)
        this.buildingEntries.set(b.id, entry)
      }
      entry.group.visible = fog.isExplored(b.x, b.y) || b.factionId === engine.localFactionId
      entry.selRing.visible = b.id === selectedBuildingId
      entry.structure.scale.set(1, b.completed ? 1 : Math.max(0.18, b.progress), 1)
    }
    for (const [id, entry] of this.buildingEntries) {
      if (!activeBuildingIds.has(id)) {
        this.scene.remove(entry.group)
        this.buildingEntries.delete(id)
      }
    }

    // Units
    const activeUnitIds = new Set()
    for (const u of engine.units) {
      activeUnitIds.add(u.id)
      let entry = this.unitEntries.get(u.id)
      if (!entry) {
        const f = engine.getFaction(u.factionId)
        const spec = UNIT_TYPES[u.type]
        const { rig, parts } = createStylizedDinoMesh(u.type, f?.color || '#8a6b44', u.factionId === WILD_FACTION_ID, this.models)
        const root = new THREE.Group()
        root.add(rig)
        attachUnitDecor(root, spec, u.type)
        if (u.type === 'triceratops') {
          const aura = new THREE.Mesh(new THREE.RingGeometry(spec.shieldRadius - 3, spec.shieldRadius, 48),
            new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false }))
          aura.rotation.x = -Math.PI / 2
          aura.position.y = .8
          root.add(aura)
        }
        const selRing = new THREE.Mesh(
          new THREE.RingGeometry(spec.radius + 3, spec.radius + 6.5, 40),
          new THREE.MeshBasicMaterial({ color: '#fef08a', side: THREE.DoubleSide, depthWrite: false }),
        )
        selRing.rotation.x = -Math.PI / 2
        selRing.position.y = 1
        selRing.visible = false
        root.add(selRing)
        const hpMat = new THREE.SpriteMaterial({ map: makeHpBarTexture(1), transparent: true, depthTest: false })
        const hpSprite = new THREE.Sprite(hpMat)
        hpSprite.scale.set(Math.max(30, spec.radius * 2), 4.6, 1)
        hpSprite.position.y =
          UNIT_VISUAL_SCALE *
          (u.type === 'pteranodon' ? PTERANODON_ALTITUDE + 20 : u.type === 'trex' ? 62 : u.type === 'triceratops' ? 40 : u.type === 'forager' ? 26 : 36)
        hpSprite.visible = false
        hpSprite.renderOrder = 33
        root.add(hpSprite)
        fowifyObject(root)
        this.scene.add(root)
        entry = { root, rig, parts, selRing, hpSprite, hpMat, lastHpBucket: 20 }
        this.unitEntries.set(u.id, entry)
      }

      const visible = u.factionId === engine.localFactionId || fog.isVisible(u.x, u.y)
      entry.root.visible = visible
      if (!visible) continue
      const lunge = (u.attackAnim || 0) * 7
      entry.root.position.set(u.x + Math.cos(u.angle) * lunge, 0, u.y + Math.sin(u.angle) * lunge)
      entry.rig.rotation.y = -u.angle
      animateRig(entry, u, dt)
      const isSel = selectedUnitIds.has(u.id) || Boolean(previewUnitIds?.has(u.id))
      entry.selRing.visible = isSel
      const hpBucket = Math.round((u.hp / u.maxHp) * 20)
      if (hpBucket !== entry.lastHpBucket) {
        entry.lastHpBucket = hpBucket
        entry.hpMat.map?.dispose()
        entry.hpMat.map = makeHpBarTexture(u.hp / u.maxHp)
        entry.hpMat.needsUpdate = true
      }
      entry.hpSprite.visible = isSel || u.hp < u.maxHp
    }
    for (const [id, entry] of this.unitEntries) {
      if (!activeUnitIds.has(id)) {
        entry.parts.specimen?.dispose()
        this.scene.remove(entry.root)
        entry.hpMat.map?.dispose()
        entry.hpMat.dispose()
        this.unitEntries.delete(id)
      }
    }

    // Rally point
    const activeCamp = engine.camps.find((c) => c.id === selectedCampId)
    if (activeCamp && activeCamp.ownerId === engine.localFactionId && activeCamp.rallyX !== null && activeCamp.rallyY !== null) {
      this.rallyFlagMat.color.set(engine.getFaction(activeCamp.ownerId)?.color || '#d97706')
      const pos = this.rallyLine.geometry.getAttribute('position')
      pos.setXYZ(0, activeCamp.x, 3, activeCamp.y)
      pos.setXYZ(1, activeCamp.rallyX, 3, activeCamp.rallyY)
      pos.needsUpdate = true
      this.rallyLine.computeLineDistances()
      this.rallyLine.visible = true
      this.rallyFlag.position.set(activeCamp.rallyX, 0, activeCamp.rallyY)
      this.rallyFlag.visible = true
    } else {
      this.rallyLine.visible = false
      this.rallyFlag.visible = false
    }

    // Build ghost
    if (buildGhost && buildGhost.type) {
      const r = BUILDING_TYPES[buildGhost.type]?.radius || 40
      this.ghostGroup.position.set(buildGhost.x, 0, buildGhost.y)
      this.ghostGroup.scale.set(r, 1, r)
      const c = buildGhost.valid ? '#4ade80' : '#f87171'
      this.ghostMat.color.set(c)
      this.ghostRingMat.color.set(c)
      this.ghostGroup.visible = true
    } else {
      this.ghostGroup.visible = false
    }

    // Effects
    const activeFx = new Set(engine.effects)
    for (const fx of engine.effects) {
      let entry = this.effectEntries.get(fx)
      if (!entry) {
        if (fx.type === 'float_text') {
          const sprite = makeLabelSprite(fx.text, fx.color || '#8a6a3a', 70)
          sprite.position.set(fx.x, 34, fx.y)
          this.scene.add(sprite)
          entry = { obj: sprite, kind: 'sprite' }
        } else {
          const mat = new THREE.MeshBasicMaterial({ color: fx.color || '#fef08a', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.74, 1, 40), mat)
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
        entry.obj.position.y = 34 + t * 44
        entry.obj.material.opacity = Math.min(1, alpha * 1.4)
      } else {
        let radius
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
    for (const [fx, entry] of this.effectEntries) {
      if (!activeFx.has(fx)) {
        this.scene.remove(entry.obj)
        if (entry.kind === 'sprite') {
          entry.obj.material.map?.dispose()
          entry.obj.material.dispose()
        } else {
          entry.obj.geometry.dispose()
          entry.mat.dispose()
        }
        this.effectEntries.delete(fx)
      }
    }

    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    FOW.fowEnabled.value = 0
    FOW.fowMap.value = EMPTY_TEX
    this.sun.shadow.dispose()
    this.fogTex?.dispose()
    this.models.dispose()
    disposeScene(this.scene, this.renderer, this.disposables)
  }
}

// ==================== LIVE 3D LOBBY BACKGROUND ====================
export class LobbyScene3D {
  constructor(canvas, onModelStatus) {
    this.canvas = canvas
    this.models = new DinoModels((type, status) => {
      onModelStatus(type, status)
      if (status === 'ready' && !this.running && !document.hidden) this.draw(0)
    })
    // The diorama only needs a ground patch and the herd, not the battlefield's 4K atlas or shadow map.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.Fog('#aaa885', 220, 575)
    this.camera = new THREE.PerspectiveCamera(34, 1, 1, 2800)
    this.scene.add(new THREE.HemisphereLight('#fff0ce', '#66724a', 1.75))
    const sun = new THREE.DirectionalLight('#fff0cb', 2)
    sun.position.set(-80, 120, 45)
    this.scene.add(sun)

    const ground = new THREE.PlaneGeometry(1200, 900, 60, 42).rotateX(-Math.PI / 2)
    const pos = ground.attributes.position
    const colors = []
    const moss = new THREE.Color('#738652'), clay = new THREE.Color('#a59167'), tint = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i)
      const ridge = THREE.MathUtils.smoothstep(Math.hypot(x, z), 215, 365)
      const grain = .5 + .5 * Math.sin(x * .044 + z * .024) * Math.cos(z * .038)
      pos.setY(i, -.6 + ridge * (4 + 30 * grain))
      tint.copy(moss).lerp(clay, grain * .65)
      colors.push(tint.r, tint.g, tint.b)
    }
    ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    ground.computeVertexNormals()
    this.scene.add(new THREE.Mesh(ground, std('#ffffff', { vertexColors: true, flatShading: true })))
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 18), std('#5f9390', { roughness: .3 }))
    pond.rotation.x = -Math.PI / 2
    pond.scale.set(23, 12, 1)
    pond.position.set(17, 0, -4)
    this.scenery = new THREE.Group()
    this.scene.add(this.scenery)
    this.scenery.add(pond)
    this.ripple = new THREE.Mesh(new THREE.RingGeometry(.961, 1, 32),
      new THREE.MeshBasicMaterial({ color: '#f1dfae', transparent: true, depthWrite: false }))
    this.ripple.rotation.x = -Math.PI / 2
    this.ripple.position.set(16, .2, -4)
    this.scenery.add(this.ripple)
    const trees = new THREE.InstancedMesh(cycadGeometry(), std('#fff', { vertexColors: true }), 7)
    const dummy = new THREE.Object3D()
    ;[[-177,-69],[-151,-143],[-64,-155],[35,-161],[171,-132],[187,-34],[-169,36]].forEach(([x,z], i) => {
      dummy.position.set(x, 0, z)
      dummy.rotation.y = i
      dummy.scale.setScalar(.6 + (i % 3) * .17)
      dummy.updateMatrix()
      trees.setMatrixAt(i, dummy.matrix)
    })
    this.scenery.add(trees)
    const grove = new THREE.InstancedMesh(coniferGeometry(), std('#fff', { vertexColors: true }), 32)
    const rand = mulberry32(77)
    for (let i = 0; i < grove.count; i++) {
      dummy.position.set((rand() - .5) * 510, 1, -162 - rand() * 55)
      dummy.rotation.y = rand() * Math.PI
      dummy.scale.setScalar(.6 + rand() * .65)
      dummy.updateMatrix()
      grove.setMatrixAt(i, dummy.matrix)
    }
    this.scenery.add(grove)
    this.actors = lobbyHerdTracks().map((track, i) => {
      const { type } = track
      const { rig, parts } = createStylizedDinoMesh(type, NEON_COLORS[i].hex, false, this.models)
      const root = new THREE.Group()
      root.add(rig)
      const shadow = attachUnitDecor(root, UNIT_TYPES[type], type)
      if (track.flightY) {
        shadow.position.set(13, .5, 9)
        shadow.material.opacity = .68
      }
      this.scene.add(root)
      return { root, rig, parts, type, track, animPhase: i * 2, vx: 0, vy: 0 }
    })
    this.elapsed = 0
    this.studyTime = 0
    this.rafId = 0
    this.frame = this.frame.bind(this)
  }

  setRunning(active) {
    cancelAnimationFrame(this.rafId)
    this.running = active
    if (active) {
      this.lastTs = performance.now()
      this.nextDraw = this.lastTs
      this.rafId = requestAnimationFrame(this.frame)
    }
  }

  setPresentation(looks, study, pose, species = 'raptor') {
    if (this.study !== study) this.lastW = 0
    if (this.study !== study || this.pose !== pose || this.species !== species) this.studyTime = 0
    this.study = study
    this.species = species
    this.scenery.visible = !study
    this.pose = pose
    this.models.setLooks(looks)
    if (!this.running && !document.hidden) this.draw(0)
  }

  frame(ts) {
    this.rafId = requestAnimationFrame(this.frame)
    if (ts < this.nextDraw) return
    const interval = 1000 / 24
    this.nextDraw = ts + interval - ((ts - this.nextDraw) % interval)
    const dt = Math.min(.1, (ts - this.lastTs) / 1000)
    this.lastTs = ts
    this.draw(dt)
  }

  draw(dt) {
    this.elapsed += dt
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (w > 0 && h > 0 && (w !== this.lastW || h !== this.lastH)) {
      this.lastW = w
      this.lastH = h
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h))))
      this.renderer.setSize(w, h, false)
      // Compose the herd in the clear space to the right of the play buttons.
      if (this.study) {
        this.camera.clearViewOffset()
        this.camera.aspect = w / h
      } else {
        this.camera.setViewOffset(w, h, -w * (w > 720 ? .075 : .03), h * (w > 720 ? -.035 : -.12), w, h)
      }
      this.camera.updateProjectionMatrix()
    }

    const a = .12 + Math.sin(this.elapsed * .075) * .1
    const distance = Math.max(360, Math.min(1250, 665 / this.camera.aspect))
    this.camera.position.set(Math.sin(a) * distance, distance * .48, Math.cos(a) * distance)
    this.camera.lookAt(0, 30, -7)
    this.scene.fog.near = distance * 1.1 + 30
    this.scene.fog.far = distance * 1.1 + 365
    if (this.study) {
      this.studyTime += dt
      const meta = SPECIMENS[this.species]
      const focus = this.species === 'pteranodon' ? PTERANODON_ALTITUDE * UNIT_VISUAL_SCALE : meta.height * .44
      const flyer = this.species === 'pteranodon'
      const yaw = flyer ? 1.05 : this.species === 'triceratops' ? .66 : .23
      const dist = Math.max(meta.height * (flyer ? 1.4 : 1.9), meta.radius * 3.25 / this.camera.aspect)
      this.camera.position.set(-4 + dist * Math.sin(yaw), focus + dist * (flyer ? .46 : .25), dist * Math.cos(yaw))
      this.camera.lookAt(-4, focus, 0)
    }
    const wave = (this.elapsed * .38) % 1
    this.ripple.scale.set(4 + 16 * wave, 2 + 8 * wave, 1)
    this.ripple.material.opacity = .42 * Math.sin(wave * Math.PI)
    this.actors.forEach((act) => {
      act.root.visible = !this.study || act.type === this.species
      if (!act.root.visible) return
      act.rig.position.y = !this.study && act.track.flightY
        ? act.track.flightY - PTERANODON_ALTITUDE * UNIT_VISUAL_SCALE : 0
      if (this.study) {
        act.root.position.set(0, 0, 0)
        act.angle = 0
        act.rig.rotation.y = 0
        act.vx = this.pose === 'move' ? UNIT_TYPES[act.type].speed * .6 : 0
        act.displayWalking = this.pose === 'move'
        act.vy = 0
        act.attackAnim = this.pose === 'act' ? Math.max(0, 1 - (this.studyTime % 1.6) * 3.6) : 0
        act.carryType = this.pose === 'act' && act.type === 'forager' ? ['food', 'wood', 'stone'][Math.floor(this.studyTime / 3) % 3] : null
        act.carryAmount = act.carryType ? 10 : 0
        act.animPhase += dt * (act.vx ? 10 : 1.3)
        animateRig(act, act, dt)
        return
      }
      const { x, z, vx, vz, angle } = lobbyPose(act.track, this.elapsed)
      act.root.position.set(x, 0, z)
      act.displayWalking = true
      act.rig.rotation.y = -angle
      act.angle = angle
      act.vx = vx
      act.vy = vz
      act.carryType = act.type === 'forager' ? 'wood' : null
      act.carryAmount = act.carryType ? 10 : 0
      act.attackAnim = 0
      act.animPhase += dt * (act.type === 'triceratops' || act.type === 'trex' ? 2 : 5)
      animateRig(act, act, dt)
    })
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.rafId)
    this.models.dispose()
    disposeScene(this.scene, this.renderer)
  }
}
