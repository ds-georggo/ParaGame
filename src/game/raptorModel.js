import { AnimationMixer, AnimationUtils, Group, LoopOnce, MathUtils } from 'three'
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js'

const modelUrl = new URL('../assets/models/ochre-raptor.glb', import.meta.url)
const FIELD_UNITS_PER_METRE = 30
let assetRequest

// One immutable decoded asset per tab. Instances share its geometry and atlas,
// never its skeleton, action state or renderer-specific materials.
function loadAsset() {
  if (!assetRequest) {
    assetRequest = import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
      const { scene, animations } = await new GLTFLoader().loadAsync(modelUrl.href)
      const clips = Object.fromEntries(animations.map((clip) => [clip.name, clip]))
      if (!clips.Idle || !clips.Run || !clips.Bite || !(scene.userData.strideMetres > 0) || !scene.getObjectByName('TailBase')) {
        throw new Error('The Velociraptor asset is missing its rig, stride length or animation clips.')
      }
      clips.Bite = AnimationUtils.makeClipAdditive(clips.Bite.clone())
      const resources = new Set()
      scene.traverse((part) => {
        if (!part.isMesh) return
        resources.add(part.geometry)
        if (part.material.map) resources.add(part.material.map)
      })
      return { scene, clips, resources, users: 0 }
    }).catch((error) => { assetRequest = undefined; throw error })
  }
  return assetRequest
}

export class RaptorModels {
  constructor(onStatus, prepareMaterial) {
    this.onStatus = onStatus
    this.prepareMaterial = prepareMaterial
    this.materials = new Map()
    this.instances = new Set()
    this.look = null
    this.disposed = false
  }

  setLook(look) {
    if (this.look === look || this.disposed) return
    this.look = look
    if (look !== 'feathered' || this.asset || this.loading) return
    this.loading = true
    this.onStatus('loading')
    loadAsset().then((asset) => {
      if (this.disposed) return
      this.loading = false
      this.asset = asset
      asset.users++
      this.onStatus('ready')
    }, (error) => {
      if (this.disposed) return
      this.loading = false
      console.error('Cannot load the feathered Velociraptor; showing the classic model.', error)
      this.onStatus('error')
    })
  }

  instantiate(tint, scale) {
    const { scene, clips } = this.asset
    const model = cloneRig(scene)
    const skeletons = new Set()
    model.scale.setScalar(FIELD_UNITS_PER_METRE * scale)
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
    const mixer = new AnimationMixer(model)
    const idle = mixer.clipAction(clips.Idle).play()
    const run = mixer.clipAction(clips.Run).setEffectiveWeight(0).play()
    const bite = mixer.clipAction(clips.Bite).setLoop(LoopOnce, 1)
    const tail = model.getObjectByName('TailBase')
    const stride = scene.userData.strideMetres * FIELD_UNITS_PER_METRE * scale
    let blend = 0, lastAttack = 0, heading = null, bank = 0
    return {
      model,
      update(unit, dt) {
        if (heading === null) {
          idle.time = (unit.animPhase || 0) % clips.Idle.duration
          run.time = (unit.animPhase || 0) % clips.Run.duration
          heading = unit.angle
        }
        const speed = Math.hypot(unit.vx, unit.vy)
        const ease = 1 - Math.exp(-14 * dt)
        blend += ((speed > 5 ? 1 : 0) - blend) * ease
        idle.setEffectiveWeight(1 - blend)
        run.setEffectiveWeight(blend).setEffectiveTimeScale(MathUtils.clamp(speed * clips.Run.duration / stride, .35, 3))
        const attack = unit.attackAnim || 0
        if (attack > lastAttack + .15) bite.reset().play()
        lastAttack = attack

        tail.rotateY(-bank)
        mixer.update(dt)
        const delta = unit.angle - heading
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(dt, .001)
        heading = unit.angle
        bank += (MathUtils.clamp(turn * .09, -.38, .38) * blend - bank) * ease
        tail.rotateY(bank)
      },
      dispose() {
        model.removeFromParent()
        mixer.stopAllAction()
        mixer.uncacheRoot(model)
        for (const skeleton of skeletons) skeleton.dispose()
      },
    }
  }

  wrap(makeClassic, tint, scale) {
    const rig = new Group()
    let animated, classic
    const view = {
      get classic() { return classic },
      update: (unit, dt) => {
        const show = this.look === 'feathered' && Boolean(this.asset)
        if (!show && !classic) {
          classic = makeClassic()
          if (this.prepareMaterial) {
            classic.rig.traverse((part) => { if (part.isMesh) this.prepareMaterial(part.material) })
          }
          rig.add(classic.rig)
        }
        if (show && !animated) {
          animated = this.instantiate(tint, scale)
          rig.add(animated.model)
        }
        if (classic) classic.rig.visible = !show
        if (animated) animated.model.visible = show
        if (show) animated.update(unit, dt)
        return show
      },
      dispose: () => {
        animated?.dispose()
        classic?.dispose()
        this.instances.delete(view)
      },
    }
    this.instances.add(view)
    return { rig, parts: { raptor: view } }
  }

  dispose() {
    this.disposed = true
    for (const view of this.instances) view.dispose()
    for (const material of this.materials.values()) material.dispose()
    this.materials.clear()
    // Keep the decoded CPU atlas/mesh for the next screen, but release GPU allocations.
    if (this.asset && --this.asset.users === 0) {
      for (const resource of this.asset.resources) resource.dispose()
    }
  }
}
