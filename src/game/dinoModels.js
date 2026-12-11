import { AnimationMixer, AnimationUtils, Group, LoopOnce, MathUtils } from 'three'
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js'
import { PTERANODON_ALTITUDE, SPECIMENS } from './specimens.js'

const modelUrls = import.meta.glob('../assets/models/*.glb', { eager: true, query: '?url', import: 'default' })
const FIELD_UNITS_PER_METRE = 30
const requests = new Map()

// One immutable decoded asset per species per tab. Instances share its geometry and atlas,
// never its skeleton, action state or renderer-specific materials.
function loadAsset(type) {
  if (!requests.has(type)) {
    const spec = SPECIMENS[type]
    const pending = import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
      const url = modelUrls[`../assets/models/${spec.file}.glb`]
      if (!url) throw new Error(`Missing ${spec.plate} model`)
      const { scene, animations } = await new GLTFLoader().loadAsync(url)
      const [idle, move, action] = spec.clips.map((name) => animations.find((clip) => clip.name === name))
      const requiredNodes = type === 'pteranodon' ? ['Pelvis'] : ['Pelvis', 'TailBase']
      if (type === 'forager') requiredNodes.push('CargoFood', 'CargoWood', 'CargoStone')
      if (!idle || !move || !action || !(scene.userData.strideMetres > 0) || requiredNodes.some((n) => !scene.getObjectByName(n))) {
        throw new Error(`${spec.plate} is missing its rig, stride length or animation clips.`)
      }
      const clips = { idle, move, action: AnimationUtils.makeClipAdditive(action.clone()) }
      const resources = new Set()
      scene.traverse((part) => {
        if (!part.isMesh) return
        resources.add(part.geometry)
        if (part.material.map) resources.add(part.material.map)
      })
      return { scene, clips, resources, users: 0 }
    }).catch((error) => { requests.delete(type); throw error })
    requests.set(type, pending)
  }
  return requests.get(type)
}

export class DinoModels {
  constructor(onStatus, prepareMaterial) {
    this.onStatus = onStatus
    this.prepareMaterial = prepareMaterial
    this.materials = new Map()
    this.instances = new Set()
    this.looks = {}
    this.assets = new Map()
    this.states = new Map()
    this.disposed = false
  }

  setLooks(looks = {}) {
    if (this.looks === looks) return
    for (const [type, state] of this.states) {
      if (state === 'error' && this.looks[type] === 'classic' && looks[type] !== 'classic') this.states.delete(type)
    }
    this.looks = looks
  }

  request(type) {
    if (this.states.has(type) || this.disposed) return
    this.states.set(type, 'loading')
    this.onStatus(type, 'loading')
    loadAsset(type).then((asset) => {
      if (this.disposed) return
      this.states.set(type, 'ready')
      this.assets.set(type, asset)
      asset.users++
      this.onStatus(type, 'ready')
    }, (error) => {
      if (this.disposed) return
      this.states.set(type, 'error')
      console.error(`Cannot load ${SPECIMENS[type].plate}; showing its classic model.`, error)
      this.onStatus(type, 'error')
    })
  }

  instantiate(type, tint, scale) {
    const { scene, clips } = this.assets.get(type)
    const model = cloneRig(scene)
    const skeletons = new Set()
    model.scale.setScalar(FIELD_UNITS_PER_METRE * scale)
    const flying = type === 'pteranodon'
    if (flying) model.position.y = PTERANODON_ALTITUDE * scale
    model.traverse((part) => {
      if (!part.isMesh) return
      part.castShadow = part.receiveShadow = true
      if (part.isSkinnedMesh) skeletons.add(part.skeleton)
      const source = part.material
      const crest = source.name === 'CrestPigment'
      const key = crest ? `${source.uuid}:${tint}` : source.uuid
      if (!this.materials.has(key)) {
        const material = source.clone()
        if (crest) material.color.set(tint)
        this.prepareMaterial?.(material)
        this.materials.set(key, material)
      }
      part.material = this.materials.get(key)
    })
    const cargo = type === 'forager' ? {
      food: model.getObjectByName('CargoFood'), wood: model.getObjectByName('CargoWood'), stone: model.getObjectByName('CargoStone'),
    } : null
    const mixer = new AnimationMixer(model)
    const idle = mixer.clipAction(clips.idle).play()
    const run = mixer.clipAction(clips.move).setEffectiveWeight(0).play()
    const action = mixer.clipAction(clips.action).setLoop(LoopOnce, 1)
    const pivot = model.getObjectByName(flying ? 'Pelvis' : 'TailBase')
    const bankAxis = flying ? 'rotateX' : 'rotateY'
    const stride = scene.userData.strideMetres * FIELD_UNITS_PER_METRE * scale
    let blend = 0, lastAttack = 0, heading = null, bank = 0, lastX, lastY
    return {
      model,
      update(unit, dt) {
        if (heading === null) {
          idle.time = (unit.animPhase || 0) % clips.idle.duration
          run.time = (unit.animPhase || 0) % clips.move.duration
          heading = unit.angle
        }
        const speed = Number.isFinite(lastX) && Number.isFinite(unit.x) && dt > 0
          ? Math.hypot(unit.x - lastX, unit.y - lastY) / dt : Math.hypot(unit.vx, unit.vy)
        lastX = unit.x; lastY = unit.y
        const ease = 1 - Math.exp(-14 * dt)
        const walking = unit.displayWalking ?? (speed > 5)
        blend += ((walking ? 1 : 0) - blend) * ease
        idle.setEffectiveWeight(1 - blend)
        run.setEffectiveWeight(blend).setEffectiveTimeScale(MathUtils.clamp(speed * clips.move.duration / stride, flying ? .75 : .07, 3))
        const attack = unit.attackAnim || 0
        const working = cargo && speed <= 5 && (unit.orderType === 'gather' || unit.orderType === 'build')
        if (attack > lastAttack + .15 || (working && !action.isRunning())) action.reset().play()
        lastAttack = attack
        if (cargo) for (const key of Object.keys(cargo)) cargo[key].visible = unit.carryAmount > 0 && unit.carryType === key

        pivot[bankAxis](-bank)
        mixer.update(dt)
        const delta = unit.angle - heading
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(dt, .001)
        heading = unit.angle
        bank += (MathUtils.clamp(turn * .09, -.38, .38) * blend - bank) * ease
        pivot[bankAxis](bank)
      },
      dispose() {
        model.removeFromParent()
        mixer.stopAllAction()
        mixer.uncacheRoot(model)
        for (const skeleton of skeletons) skeleton.dispose()
      },
    }
  }

  wrap(type, makeClassic, tint, scale) {
    const rig = new Group()
    let animated, classic
    const view = {
      get classic() { return classic },
      update: (unit, dt) => {
        const wantsModel = this.looks[type] !== 'classic'
        if (wantsModel) this.request(type)
        const show = wantsModel && this.assets.has(type)
        if (!show && !classic) {
          classic = makeClassic()
          if (this.prepareMaterial) {
            classic.rig.traverse((part) => { if (part.isMesh) this.prepareMaterial(part.material) })
          }
          rig.add(classic.rig)
        }
        if (show && !animated) {
          animated = this.instantiate(type, tint, scale)
          rig.add(animated.model)
        }
        if (classic) classic.rig.visible = !show
        if (animated) animated.model.visible = show
        if (show) animated.update(unit, dt)
        return show
      },
      dispose: () => {
        animated?.dispose()
        classic?.dispose?.()
        this.instances.delete(view)
      },
    }
    this.instances.add(view)
    return { rig, parts: { specimen: view } }
  }

  dispose() {
    this.disposed = true
    for (const view of this.instances) view.dispose()
    for (const material of this.materials.values()) material.dispose()
    this.materials.clear()
    // Keep the decoded CPU atlas/mesh for the next screen, but release GPU allocations.
    for (const asset of this.assets.values()) {
      if (--asset.users === 0) for (const resource of asset.resources) resource.dispose()
    }
    this.assets.clear()
  }
}
