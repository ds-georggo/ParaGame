// Offline art source. +X is the snout, +Y is up. Sculpt in field units; export in metres.
import { mkdir, writeFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { SPECIMENS, UNIT_VISUAL_SCALE } from '../src/game/specimens.js'
import { sculptAnimal } from './herd-sculpts.mjs'

const M = 1 / 30
const TAU = Math.PI * 2
const v = (p) => new T.Vector3(...p)
const mix = T.MathUtils.lerp
const smooth = (lo, hi, x) => T.MathUtils.smoothstep(x, lo, hi)
const clay = '#b2774c', sand = '#edd7aa', ink = '#342e32', slate = '#465053'
async function exportAnimal(type) {
  const specimen = SPECIMENS[type]
  const scene = new T.Scene()
  scene.name = specimen.plate
  const bones = [], joints = new Map(), rest = new Map()
  function joint(name, parent, p) {
    const b = new T.Bone()
    b.name = name
    rest.set(name, v(p))
    b.position.copy(v(p).sub(rest.get(parent) ?? new T.Vector3()).multiplyScalar(M))
    ;(parent ? bones[joints.get(parent)] : scene).add(b)
    joints.set(name, bones.push(b) - 1)
  }
  function raptorSkeleton() {
    joint('Pelvis', null, [-3.5, 16, 0])
    joint('Breast', 'Pelvis', [2, 15.5, 0])
    joint('Throat', 'Breast', [7.6, 16, 0])
    joint('Nape', 'Throat', [9.4, 20.8, 0])
    joint('Skull', 'Nape', [13, 24.3, 0])
    joint('Mandible', 'Skull', [14.3, 23.1, 0])
    joint('TailBase', 'Pelvis', [-8.7, 16.4, 0])
    joint('TailMid', 'TailBase', [-18, 17.2, 0])
    joint('TailTip', 'TailMid', [-28, 18.5, 0])
    for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
      joint(`Hip${n}`, 'Pelvis', [-3.5, 16, s * 3.3])
      joint(`Knee${n}`, `Hip${n}`, [.8, 9.4, s * 3.8])
      joint(`Hock${n}`, `Knee${n}`, [-3.8, 5.3, s * 3.9])
      joint(`Foot${n}`, `Hock${n}`, [-2, 1.15, s * 4])
      joint(`Wing${n}`, 'Breast', [5.9, 15.8, s * 3.3])
      joint(`Wrist${n}`, `Wing${n}`, [6.9, 11.6, s * 6.1])
    }
  }

  // Each material becomes one skinned draw, not a draw per tooth or feather.
  const surfaces = Object.fromEntries(['PaintedHide', 'FieldMarks', 'CrestPigment'].map((name) =>
    [name, { pos: [], norm: [], uv: [], color: [], joints: [], weights: [], index: [] }]))
  function append(surface, geo, weight, tint = '#ffffff') {
    const out = surfaces[surface], attr = geo.attributes, start = out.pos.length / 3
    const c = new T.Color()
    for (let i = 0; i < attr.position.count; i++) {
      const [a, b = a, t = 0] = typeof weight === 'string' ? [weight] : weight(i)
      if (!joints.has(a) || !joints.has(b)) throw new Error(`Unknown joint: ${a}, ${b}`)
      out.pos.push(attr.position.getX(i) * M, attr.position.getY(i) * M, attr.position.getZ(i) * M)
      out.norm.push(attr.normal.getX(i), attr.normal.getY(i), attr.normal.getZ(i))
      out.uv.push(attr.uv?.getX(i) ?? 0, attr.uv?.getY(i) ?? 0)
      c.set(typeof tint === 'function' ? tint(i) : tint)
      out.color.push(c.r, c.g, c.b)
      if (a !== b && t > 0 && t < 1) {
        out.joints.push(joints.get(a), joints.get(b), 0, 0)
        out.weights.push(1 - t, t, 0, 0)
      } else {
        out.joints.push(joints.get(t === 1 ? b : a), 0, 0, 0)
        out.weights.push(1, 0, 0, 0)
      }
    }
    for (const i of geo.index.array) out.index.push(start + i)
  }

  // Art-directed cross sections: [x, y, z, width, depth, joint]. Neighbouring rings blend at joints.
  function loft(surface, rows, { tint = '#ffffff', sides = 14, steps = 3, square = 1 } = {}) {
    const curve = new T.CatmullRomCurve3(rows.map((p) => v(p.slice(0, 3))))
    const sideways = Math.abs(rows.at(-1)[2] - rows[0][2]) > Math.hypot(rows.at(-1)[0] - rows[0][0], rows.at(-1)[1] - rows[0][1])
    const pos = [], uv = [], idx = [], weights = [], count = (rows.length - 1) * steps
    for (let i = 0; i <= count; i++) {
      const t = i / count, p = curve.getPoint(t), axis = curve.getTangent(t)
      const side = sideways ? v([0, 1, 0]) : v([0, 0, 1])
      side.addScaledVector(axis, -side.dot(axis)).normalize()
      const up = side.clone().cross(axis).normalize()
      const k = Math.min(rows.length - 2, Math.floor(i / steps)), f = smooth(0, 1, i / steps - k)
      const a = rows[k], b = rows[k + 1]
      for (let j = 0; j <= sides; j++) {
        const rad = Math.PI + TAU * j / sides
        const shaped = (n) => Math.sign(n) * Math.pow(Math.abs(n), square)
        const point = p.clone()
          .addScaledVector(side, shaped(Math.sin(rad)) * mix(a[3], b[3], f))
          .addScaledVector(up, shaped(Math.cos(rad)) * mix(a[4], b[4], f))
        pos.push(...point.toArray())
        uv.push(t, j / sides)
        weights.push([a[5], b[5], f])
        if (i < count && j < sides) {
          const n = i * (sides + 1) + j, next = n + sides + 1
          idx.push(n, n + 1, next, n + 1, next + 1, next)
        }
      }
    }
    for (let j = 1; j < sides - 1; j++) {
      const end = count * (sides + 1)
      idx.push(0, j + 1, j, end, end + j, end + j + 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    // The barrel UV seam runs along the belly, but its normals must be continuous.
    for (let i = 0; i <= count; i++) {
      const a = i * (sides + 1), b = a + sides, n = g.attributes.normal
      const avg = new T.Vector3().fromBufferAttribute(n, a).add(new T.Vector3().fromBufferAttribute(n, b)).normalize()
      n.setXYZ(a, avg.x, avg.y, avg.z); n.setXYZ(b, avg.x, avg.y, avg.z)
    }
    append(surface, g, (i) => weights[i], tint)
  }
  function oval(at, size, bone, color) {
    const g = new T.SphereGeometry(1, 10, 7).scale(...size).translate(...at)
    append('FieldMarks', g, bone, color)
  }
  function filament(points, radii, bone, tint) {
    loft('FieldMarks', points.map((p, i) => [...p, radii[i], radii[i], bone]), { tint, sides: 7, steps: 2 })
  }
  function plume(base, tip, breadth, axis, bone, palette, team = false) {
    const start = v(base), end = v(tip), side = v(axis).normalize(), pos = [], idx = [], colors = []
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, p = start.clone().lerp(end, t), swell = Math.sin(Math.PI * t)
      p.y += swell * .45
      const width = breadth * (.025 + Math.pow(swell, .7) * (1.15 - .45 * t))
      for (const [j, w] of [-1, -.12, 0, .12, 1].entries()) {
        const point = p.clone().addScaledVector(side, w * width)
        point.y += (1 - Math.abs(w)) * width * .27
        pos.push(...point.toArray())
        colors.push(i >= 7 ? palette[2] : j === 2 || (!team && i === 6) ? palette[1] : palette[0])
        if (i < 8 && j < 4) {
          const n = i * 5 + j
          idx.push(n, n + 1, n + 5, n + 1, n + 6, n + 5)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx); g.computeVertexNormals()
    append(team ? 'CrestPigment' : 'FieldMarks', g, bone, (i) => colors[i])
  }

  function raptorSculpt() {
    loft('PaintedHide', [
      [-36,18.6,0,.05,.06,'TailTip'],[-30,18.5,0,.75,.72,'TailTip'],[-23,17.9,0,1.4,1.35,'TailMid'],
      [-17,17.1,0,2.1,1.9,'TailMid'],[-11,16.5,0,3.2,3,'TailBase'],[-6,16.1,0,4.55,4.7,'Pelvis'],
      [-2.5,15.8,0,4.9,5.5,'Pelvis'],[1.8,15.4,0,4.8,5.6,'Breast'],[5.5,15.4,0,4.05,4.8,'Breast'],
      [8.2,16.5,0,3.05,3.8,'Throat'],[9.5,18.5,0,2.25,2.8,'Throat'],[9.4,20.9,0,1.9,2.4,'Nape'],
      [10.7,23,0,2.1,2.5,'Nape'],[13.3,24.25,0,2.7,2.65,'Skull'],[16.1,24.7,0,2.85,2.55,'Skull'],
      [18.5,24.5,0,2.35,1.9,'Skull'],[20.3,24.35,0,1.8,1.32,'Skull'],[24,24.18,0,1.48,1.05,'Skull'],
      [25.8,24.28,0,.68,.67,'Skull'],[26.2,24.25,0,.12,.32,'Skull'],
    ], { sides: 20, steps: 3, square: .9 })
    loft('FieldMarks', [
      [14.3,22.85,0,1.6,.72,'Mandible'],[17.1,22.65,0,2.08,.88,'Mandible'],
      [20.7,22.56,0,1.6,.57,'Mandible'],[24.4,22.85,0,1.1,.42,'Mandible'],[25.5,23.12,0,.24,.15,'Mandible'],
    ], { tint: sand, square: .78 })
    oval([20.1,23.1,0],[4.6,.34,1.57],'Mandible','#4a3330')
    for (const [s, n] of [[1,'L'],[-1,'R']]) {
      const hip = `Hip${n}`, knee = `Knee${n}`, hock = `Hock${n}`, foot = `Foot${n}`
      loft('FieldMarks', [
        [-4.3,17.5,s*2.7,2.1,2.8,hip],[-3.8,14.4,s*3.4,2.7,3.4,hip],[-1.9,11.5,s*3.8,2.2,2.5,hip],
        [.8,9.4,s*3.8,1.45,1.62,knee],[-1.6,7.8,s*3.9,1.25,1.6,knee],[-3.8,5.3,s*3.9,.8,.93,hock],
        [-2.8,3,s*4,.58,.64,hock],[-2,1.15,s*4,.8,.57,foot],
      ], { tint: (i) => i < 10 * 15 ? '#a07049' : '#9a7957' })
      for (const z of [-.65,.65]) {
        filament([[-2,1.2,s*4],[-.5,.71,s*(4+z)],[2.5,.5,s*(4+z*2)]],[.65,.48,.29],foot,'#bc9466')
        filament([[2.15,.53,s*(4+z*2)],[3.3,.51,s*(4+z*2.2)],[3.85,.16,s*(4+z*2.3)]],[.38,.26,.03],foot,ink)
      }
      // The lifted inner second toe carries the defining hooked sickle claw.
      filament([[-1.6,1.25,s*3.7],[.1,1.5,s*2.7],[1.0,2.8,s*2.4]],[.68,.64,.52],foot,'#c7a576')
      filament([[.9,2.9,s*2.4],[2.3,3.6,s*2.25],[3.25,3.3,s*2.2],[3.8,2.15,s*2.2],[3.72,1.5,s*2.24]],
        [.61,.57,.45,.22,.025],foot,'#302d32')

      const wing = `Wing${n}`, wrist = `Wrist${n}`
      loft('FieldMarks', [[5.8,16.3,s*3.25,1.45,1.7,wing],[5.3,13.2,s*4.85,1.14,1.18,wing],
        [6.9,11.6,s*6.1,.68,.79,wrist],[9,11.1,s*6.5,.43,.48,wrist]], { tint: clay })
      for (let j = 0; j < 7; j++) {
        const t = j / 6
        plume([5.25+t*3.3,13.4-2*t,s*(4.9+t*1.4)],[-4.8+t*4.4,11.3-t*4.2,s*(6.9+t*2.4)],1.32,
          [.35,.9,s*.16], t < .45 ? wing : wrist, [j%2 ? '#925535' : '#ae7246','#dbaf79',slate])
      }
      filament([[8.8,11.2,s*6.35],[10.5,10.6,s*6.6],[10.8,9.8,s*6.8]], [.46,.33,.06], wrist, ink)
      for (let j = 0; j < 5; j++) {
        plume([-25-j*1.35,17.9+j*.16,s*.8],[-31-j*1.7,18.4+j*.21,s*(3.25-j*.48)],1.0,
          [0,.16,s], 'TailTip', ['#805335','#ce9e61',slate])
      }

      // A dark eye-mask and buff eyebrow keep the head readable from the RTS camera.
      oval([16.35,25.15,s*2.53],[1.91,.99,.43],'Skull','#483a31')
      oval([16.7,25.25,s*2.89],[.86,.75,.27],'Skull','#ffbc48')
      oval([16.98,25.27,s*3.13],[.33,.51,.12],'Skull',ink)
      oval([17.1,25.52,s*3.22],[.12,.14,.06],'Skull','#fff7cc')
      filament([[14.7,25.73,s*2.35],[16.1,26.35,s*2.38],[17.55,26.05,s*2.34]], [.22,.42,.13],'Skull',sand)
      oval([23.4,24.66,s*1.35],[.48,.21,.13],'Skull',ink)
      for (let i = 0; i < 7; i++) {
        const x = 18.9 + i * .79
        filament([[x,23.19,s*(1.68-i*.061)],[x-.12,22.84,s*(1.64-i*.06)],[x-.28,22.53,s*(1.62-i*.06)]],
          [.19,.14,.018],'Skull','#f0dfb6')
      }
    }
    // Only this little crown takes on the clan colour; flank barring and wing fans stay natural.
    for (let i = 0; i < 7; i++) {
      const t = (i - 3) / 3
      plume([13.5-Math.abs(t)*.5,26.3-Math.abs(t)*.45,t*1.75],
        [6.2-Math.abs(t)*.9,30.1-Math.abs(t)*2.1,t*3.75], 1.04, [0,.35,1], 'Skull',
        ['#ddd9cb','#fff2c9','#665c50'], true)
    }
  }

  // An embedded UV painting: individually placed, tapered chevrons, a pale flank line
  // and countershading. Both flanks meet along the underside seam.
  function hidePng(pigment) {
    const w = pigment ? 256 : 512, h = w/2, data = Buffer.alloc(h * (w * 3 + 1))
    const bars = [[.075,.44],[.15,.55],[.23,.58],[.305,.65],[.38,.56],[.46,.63],[.535,.57],[.61,.62],[.68,.7],[.73,.67]]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / (w - 1), v = y / (h - 1), level = .5 - .5 * Math.cos(TAU * v)
      const warm = smooth(.16,.55,level), ridge = smooth(.59,.99,level)
      let c = (pigment?.belly ?? [240,219,169]).map((k,i) =>
        mix(mix(k,(pigment?.flank ?? [188,128,73])[i],warm),(pigment?.back ?? [128,69,45])[i],ridge))
      const seam = .48 + .045 * Math.sin(TAU * (2*u+.13)) - .08 * smooth(.65,.91,u)
      const buff = 1 - smooth(.012,.035, Math.abs(level-seam))
      c = c.map((k,i) => mix(k,[242,206,140][i], buff*.9))
      for (const [center, bottom] of pigment?.bars ?? bars) {
        const tip = smooth(bottom-.02,bottom+.1,level)
        const distance = Math.abs(u-center-(1-level)*.083-.006*Math.sin(level*12+center*10))
        const bar = tip * (1-smooth(.002+.009*tip,.006+.012*tip,distance))
        c = c.map((k,i) => mix(k,(pigment?.mark ?? [58,62,59])[i],bar*.93))
      }
      const brush = 2.8*Math.sin(161*u+9*level)*Math.sin(79*level-20*u) + 1.3*Math.sin(x*1.14+y*.63)
      const ix = y*(w*3+1) + 1 + x*3
      for (let i=0;i<3;i++) data[ix+i] = Math.round(c[i]+brush)
    }
    const chunk = (name, payload) => {
      const tag = Buffer.from(name), size = Buffer.alloc(4), checksum = Buffer.alloc(4)
      size.writeUInt32BE(payload.length); checksum.writeUInt32BE(crc32(Buffer.concat([tag,payload])))
      return Buffer.concat([size,tag,payload,checksum])
    }
    const header = Buffer.alloc(13)
    header.writeUInt32BE(w); header.writeUInt32BE(h,4); header[8]=8; header[9]=2
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(data,{level:9})),chunk('IEND',Buffer.alloc(0))])
  }

  let motion
  if (type === 'raptor') {
    raptorSkeleton()
    raptorSculpt()
    motion = raptorMotions()
  } else {
    const socket = (name, bone) => {
      const mount = new T.Group()
      mount.name = name
      mount.scale.setScalar(M)
      bones[joints.get(bone)].add(mount)
      return mount
    }
    motion = sculptAnimal(type, { joint, loft, oval, filament, append, socket, clip, rest })
  }
  scene.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  let triangles = 0
  for (const [name, data] of Object.entries(surfaces)) {
    const g = new T.BufferGeometry()
    for (const [key, values, n] of [['position',data.pos,3],['normal',data.norm,3],['skinWeight',data.weights,4]]) {
      g.setAttribute(key, new T.Float32BufferAttribute(values,n))
    }
    if (name === 'PaintedHide') g.setAttribute('uv', new T.Float32BufferAttribute(data.uv,2))
    else g.setAttribute('color', new T.Uint8BufferAttribute(data.color.map((c) => Math.round(c * 255)),3,true))
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(data.joints,4))
    g.setIndex(data.index)
    const mat = new T.MeshStandardMaterial({ vertexColors:name !== 'PaintedHide', roughness:.82, side:name === 'PaintedHide' ? T.FrontSide : T.DoubleSide })
    mat.name = name
    const mesh = new T.SkinnedMesh(g,mat)
    mesh.name = name + 'Mesh'
    scene.add(mesh); mesh.bind(skeleton)
    triangles += data.index.length / 3
  }

  function clip(name, duration, poses, density) {
    const samples = Array.from({length:density+1}, (_,i) => poses(i / density))
    const times = samples.map((_,i) => i * duration / density)
    const tracks = Object.keys(samples[0]).map((bone) => {
      if (bone === 'lift') {
        return new T.VectorKeyframeTrack('Pelvis.position',times,samples.flatMap(({lift}) => {
          const p = rest.get('Pelvis')
          return [p.x*M,(p.y+lift)*M,p.z*M]
        }))
      }
      return new T.QuaternionKeyframeTrack(bone+'.quaternion',times,samples.flatMap((pose) =>
        new T.Quaternion().setFromEuler(new T.Euler(...pose[bone].map(T.MathUtils.degToRad),'YXZ')).toArray()))
    })
    return new T.AnimationClip(name,duration,tracks)
  }
  function raptorMotions() {
    const rad = T.MathUtils.degToRad
    const idle = clip('Idle',2.8,(t) => {
      const a = Math.sin(t*TAU), b = Math.sin(t*TAU+.8)
      return { Breast:[0,0,1.3*a], Throat:[0,1.7*b,1.8*a], Skull:[0,3*b,-1.2*a],
        TailBase:[0,2.8*a,1.2*b], TailMid:[0,4*b,.8*a], TailTip:[0,5*Math.sin(t*TAU+1.6),0],
        WingL:[-2*a,0,-1.5*b], WingR:[2*a,0,-1.5*b] }
    },20)

    // Two-link IK baked to clip keys. During stance the foot moves backwards at
    // exactly one stride per cycle; playback rate follows the unit's ground speed.
    const stride = 40, stance = .34
    const run = clip('Run',.64,(t) => {
      const a = Math.sin(t*TAU), bounce = .7 - 1.15*Math.cos(t*TAU*2-.5)
      const pose = { lift:bounce, Breast:[1.5*a,1.9*a,-6+1.2*a], Throat:[0,0,-3-1.6*a],
        Skull:[0,-2*a,4+1.5*a], TailBase:[0,6*a,3], TailMid:[0,5*Math.sin(t*TAU-.75),-1],
        TailTip:[0,5*Math.sin(t*TAU-1.4),-2], WingL:[-5,0,5*a], WingR:[5,0,-5*a] }
      for (const [n, off] of [['L',0],['R',.5]]) {
        const p = (t + off) % 1, returning = p >= stance, f = returning ? (p-stance)/(1-stance) : p/stance
        const ankleX = -2 + stride*stance*(returning ? smooth(0,1,f)-.5 : .5-f)
        const ankleY = 1.15 + (returning ? 6.4*Math.sin(Math.PI*f)**1.35 : 0)
        const origin=rest.get('Hip'+n), knee=rest.get('Knee'+n), hock=rest.get('Hock'+n), foot=rest.get('Foot'+n)
        const a0=Math.atan2(knee.y-origin.y,knee.x-origin.x), b0=Math.atan2(hock.y-knee.y,hock.x-knee.x)
        const dx = ankleX + hock.x-foot.x-origin.x, dy = ankleY + hock.y-foot.y-origin.y-bounce
        const l1=Math.hypot(knee.x-origin.x,knee.y-origin.y), l2=Math.hypot(hock.x-knee.x,hock.y-knee.y)
        const bend=-Math.acos(T.MathUtils.clamp((dx*dx+dy*dy-l1*l1-l2*l2)/(2*l1*l2),-1,1))
        const femur=Math.atan2(dy,dx)-Math.atan2(l2*Math.sin(bend),l1+l2*Math.cos(bend))
        const hipAngle=femur-a0, kneeAngle=bend-(b0-a0)
        pose['Hip'+n]=[0,0,hipAngle/rad(1)]
        pose['Knee'+n]=[0,0,kneeAngle/rad(1)]
        pose['Hock'+n]=[0,0,-(hipAngle+kneeAngle)/rad(1)]
        pose['Foot'+n]=[0,0,returning ? -20*Math.sin(TAU*f) : 0]
      }
      return pose
    },40)
    const bite = clip('Bite',.36,(t) => {
      const snap = Math.sin(Math.PI*t)**2
      return { Breast:[0,0,-5*snap], Throat:[0,0,-17*snap], Nape:[0,0,12*snap],
        Skull:[0,0,-7*snap], Mandible:[0,0,-27*Math.sin(Math.PI*Math.min(1,t/.66))**2],
        TailBase:[0,0,-6*snap], TailTip:[0,0,5*snap] }
    },16)
    return { animations:[idle,run,bite], stride }
  }
  scene.userData.strideMetres = motion.stride * M

  // Check the art against the display collider at bake time, including lifted wings,
  // extended horns, loaded baskets and tail tips. No game simulation is involved.
  const mixer = new T.AnimationMixer(scene), point = new T.Vector3(), meshes = []
  scene.traverse((part) => { if (part.isMesh) meshes.push(part) })
  let radius = 0, lowest = Infinity, highest = -Infinity
  for (const anim of motion.animations) {
    const action = mixer.clipAction(anim).setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.reset().play()
    const times = [...new Set(anim.tracks.flatMap((track) => [...track.times]))].sort((a,b) => a-b)
    for (const t of times) {
      mixer.setTime(t)
      scene.updateMatrixWorld(true)
      for (const mesh of meshes) for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
        mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).multiplyScalar(UNIT_VISUAL_SCALE / M)
        radius = Math.max(radius,Math.hypot(point.x,point.z))
        lowest = Math.min(lowest,point.y)
        highest = Math.max(highest,point.y)
      }
    }
    action.stop()
  }
  mixer.uncacheRoot(scene)
  scene.updateMatrixWorld(true)
  const heightNeeded = type === 'pteranodon' ? 2 * Math.max(Math.abs(lowest),highest) : highest
  if (!Number.isFinite(radius+heightNeeded) || radius > specimen.radius || heightNeeded > specimen.height) {
    throw new Error(`${specimen.plate} exceeds lobby envelope: radius ${radius.toFixed(2)}, height ${heightNeeded.toFixed(2)}`)
  }

  // GLTFExporter normally uses browser FileReader. Its binary path only needs Blob.arrayBuffer().
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend() }
  }
  const exporter = new GLTFExporter().register((writer) => ({
    async writeMaterialAsync(material, def) {
      if (material.name !== 'PaintedHide') return
      const bufferView = await writer.processBufferViewImage(new Blob([hidePng(motion.pigment)], {type:'image/png'}))
      const name = type === 'raptor' ? 'Ochre flank painting' : `${specimen.plate} flank painting`
      writer.json.images = [{ name, bufferView, mimeType:'image/png' }]
      writer.json.textures = [{ source:0 }]
      def.pbrMetallicRoughness.baseColorTexture = { index:0 }
    },
  }))
  const glb = await exporter.parseAsync(scene,{ binary:true, animations:motion.animations, copyright:'Original ParaGame artwork' })
  const dir = new URL('../src/assets/models/',import.meta.url)
  await mkdir(dir,{recursive:true})
  await writeFile(new URL(`${specimen.file}.glb`,dir),new Uint8Array(glb))
  console.log(`${specimen.plate}: ${triangles} skinned triangles, ${bones.length} joints, ${(glb.byteLength/1024).toFixed(0)} KiB; posed radius ${radius.toFixed(1)}/${specimen.radius}, height ${heightNeeded.toFixed(1)}/${specimen.height}`)
}

for (const type of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SPECIMENS)) {
  if (!Object.hasOwn(SPECIMENS, type)) throw new Error(`Unknown species: ${type}`)
  await exportAnimal(type)
}
