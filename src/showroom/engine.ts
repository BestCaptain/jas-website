// The showroom stage: one hoodie on a podium under a spot lamp. React writes the
// wanted state into `engine.want`; the loop eases toward it every frame.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CanvasTexture,
  RingGeometry,
  Box3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SpotLight,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Fit } from '../../shared/catalog'
import { BOX, TIME, createParcel, phase } from './box'
import { createFoldRig, type FoldRig } from './foldrig'
import type { Quad } from './label'

type RGB = [number, number, number]
// sRGB 0-255, matching the colorways baked by the JAS 3d hoodie build script.
// The women's model ships once (white) and is recolored here.
const INK: RGB = [11, 11, 11],
  CHALK: RGB = [240, 240, 238]
const fabrics: Record<string, { body: RGB; logo: RGB; metal: RGB; tip: RGB }> = {
  white: { body: [236, 236, 233], logo: INK, metal: [150, 150, 152], tip: [210, 210, 206] },
  black: { body: [31, 31, 33], logo: CHALK, metal: [70, 70, 74], tip: [40, 40, 42] },
  obsidian: { body: [21, 25, 34], logo: CHALK, metal: [62, 66, 76], tip: [30, 34, 44] },
  red: { body: [118, 14, 24], logo: CHALK, metal: [90, 90, 94], tip: [110, 16, 24] },
  grey: { body: [104, 105, 108], logo: INK, metal: [90, 90, 94], tip: [120, 121, 123] },
  pink: { body: [218, 150, 170], logo: INK, metal: [170, 160, 164], tip: [200, 150, 165] },
  purple: { body: [64, 34, 104], logo: CHALK, metal: [90, 90, 94], tip: [64, 36, 100] },
}
// Chest logo centre in each source model's own coordinates (metres).
const logos: Record<Fit, { x: number; y: number }> = {
  women: { x: 0.08, y: 0.541 },
  men: { x: 0.143, y: 1.29 },
}
const srgb = (c: RGB) => new Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, SRGBColorSpace)

export type Want = {
  url: string
  fit: Fit
  color: string
  /** 1 = hero, smaller in the story. Multiplied by zoom. */
  scale: number
  zoom: number
  /** Hoodie centre offset as a fraction of the viewport. */
  x: number
  y: number
  /** Lamp brightness, 0 (dim) to 1 (full). */
  light: number
  /** Degrees per second while no yaw is held. */
  spin: number
  /** Hold this yaw in degrees, or null to spin. */
  yaw: number | null
  pitch: number
  logo: boolean
  /** Podium presence, 0 (hidden) to 1. */
  podium: number
  /** Backlight behind the hoodie, 0 to 1. */
  halo: number
  /** Finale: 0 on the podium, 1 packed with the camera on the label. */
  pack: number
  /** Where the order form rests, in canvas pixels. The final shot matches it. */
  form: { x: number; y: number; w: number; h: number } | null
}
export type Bounds = {
  x: number
  y: number
  r: number
  light: number
  pack: number
  /** The label's corners on screen while the box is up, clockwise from the top left. */
  label: Quad | null
}

type Loaded = { root: Group; holder: Group; raw: Object3D; logo: Vector3; width: number }
const cache = new Map<string, Promise<Loaded>>()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
// Runs work when the page has nothing better to do. Safari has no idle callback.
const idle = (run: () => void, wait = 1200) =>
  'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: wait }) : setTimeout(run, 120)

async function fetchModel(url: string, fit: Fit): Promise<Loaded> {
  const gltf = await loader.loadAsync(url)
  const raw = gltf.scene
  raw.updateMatrixWorld(true)
  const box = new Box3().setFromObject(raw, true)
  const size = box.getSize(new Vector3())
  const scale = 1 / size.y
  const center = box.getCenter(new Vector3())
  const root = new Group()
  raw.position.set(-center.x, -box.min.y, -center.z)
  const holder = new Group()
  holder.add(raw)
  holder.scale.setScalar(scale)
  root.add(holder)
  raw.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.receiveShadow = true
    // The logo is a thin print layer lying on the fabric.
    const print = o.material.name === 'JAS_Logo'
    o.castShadow = !print
    if (print) {
      Object.assign(o.material, {
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      })
      o.material.map.anisotropy = 8
    }
  })
  const l = logos[fit]
  const logo = new Vector3(
    (l.x - center.x) * scale,
    (l.y - box.min.y) * scale,
    (box.max.z - center.z) * scale,
  )
  return { root, holder, raw, logo, width: size.x * scale }
}
function load(url: string, fit: Fit) {
  if (!cache.has(url))
    cache.set(
      url,
      fetchModel(url, fit).catch((e) => {
        cache.delete(url)
        throw e
      }),
    )
  return cache.get(url)!
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const ease = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt))

export function createEngine(
  canvas: HTMLCanvasElement,
  hooks: { frame: (b: Bounds) => void; ready: () => void; fail: () => void },
) {
  const gl = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  gl.setClearColor(0x000000, 0)
  gl.outputColorSpace = SRGBColorSpace
  gl.toneMapping = ACESFilmicToneMapping
  gl.shadowMap.enabled = true
  gl.shadowMap.type = PCFShadowMap
  gl.shadowMap.autoUpdate = false
  // Reading shader logs back makes the page wait for the graphics card.
  gl.debug.checkShaderErrors = import.meta.env.DEV
  const small = matchMedia('(max-width: 800px)').matches
  let ratio = Math.min(devicePixelRatio || 1, small ? 1.75 : 2)

  const scene = new Scene()
  // Room reflections, in a turn of their own so a tap or scroll can get in between.
  const lit = new Promise<void>((done) =>
    setTimeout(() => {
      if (alive) {
        const pmrem = new PMREMGenerator(gl)
        const room = new RoomEnvironment()
        scene.environment = pmrem.fromScene(room, 0.04).texture
        room.dispose()
        pmrem.dispose()
      }
      done()
    }),
  )

  const camera = new PerspectiveCamera(30, 1, 0.05, 40)
  const lamp = new SpotLight(0xfff6ea, 0, 9, 0.42, 0.85, 1.2)
  lamp.position.set(0.4, 3.6, 2.2)
  lamp.target.position.set(0, 0.45, 0)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024)
  lamp.shadow.bias = -0.0005
  lamp.shadow.normalBias = 0.02
  lamp.shadow.radius = 6
  const rim = new DirectionalLight(0xdfe6ff, 0)
  rim.position.set(-2.4, 2, -2.6)
  const fill = new HemisphereLight(0xffffff, 0x1a1a1c, 0)
  scene.add(lamp, lamp.target, rim, fill)

  // Two lights behind the hoodie make its edges glow as if the halo were real.
  const backs = [-1, 1].map((side) => {
    const light = new DirectionalLight(0xfff4e6, 0)
    light.position.set(side * 1.7, 1.5, -1.8)
    scene.add(light)
    return light
  })
  // The halo is a wall of light far behind the hoodie. It falls off like a real
  // lamp, wide and without an edge, so gaps show the same light as the surroundings.
  const haloLight = { value: 0 }
  const backdrop = new Mesh(
    new PlaneGeometry(12, 9),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: { amount: haloLight },
      vertexShader: `varying vec2 at;
void main() {
  at = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: `uniform float amount;
varying vec2 at;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec2 p = at * vec2(0.8, 1.0);
  float r2 = dot(p, p);
  // Bright core plus the wide spill of light in the air.
  float light = 1.05 / pow(1.0 + r2 / 0.34, 2.2) + 0.075 / pow(1.0 + r2 / 1.5, 2.0);
  light *= amount * smoothstep(4.4, 1.6, length(at));
  vec3 warm = mix(vec3(1.0, 0.93, 0.85), vec3(1.0, 0.985, 0.96), clamp(light * 2.0, 0.0, 1.0));
  // Encode for the screen. The noise hides banding in the soft falloff.
  float a = pow(light, 1.0 / 2.2) + (noise(gl_FragCoord.xy) - 0.5) / 110.0 * step(0.0001, light);
  gl_FragColor = vec4(warm, clamp(a, 0.0, 1.0));
}`,
    }),
  )
  backdrop.position.set(0, 0.72, -1.5)
  backdrop.renderOrder = -1
  scene.add(backdrop)

  const podium = new Group()
  const stone = new MeshStandardMaterial({
    color: 0x141416,
    roughness: 0.38,
    metalness: 0.25,
    transparent: true,
  })
  const slab = new MeshStandardMaterial({
    color: 0x1c1c1f,
    roughness: 0.55,
    metalness: 0.1,
    transparent: true,
  })
  const base = new Mesh(new CylinderGeometry(0.62, 0.66, 0.16, 96), stone)
  base.position.y = -0.08
  base.receiveShadow = true
  const top = new Mesh(new CircleGeometry(0.6, 96), slab)
  top.rotation.x = -Math.PI / 2
  top.position.y = 0.001
  top.receiveShadow = true
  // A dim neon tube on the rim, its glow on the top and spilling down the side.
  const glow = (draw: (g: CanvasRenderingContext2D) => void, w: number, h: number) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  }
  const haloMap = glow(
    (g) => {
      const grad = g.createRadialGradient(256, 256, 256 * (0.5 / 0.76), 256, 256, 256)
      const at = (radius: number) => (radius - 0.5) / 0.26
      grad.addColorStop(0, 'rgba(255,255,255,0)')
      grad.addColorStop(at(0.585), 'rgba(255,255,255,0.12)')
      grad.addColorStop(at(0.615), 'rgba(255,255,255,1)')
      grad.addColorStop(at(0.64), 'rgba(255,255,255,0.18)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.arc(256, 256, 256, 0, Math.PI * 2)
      g.fill()
    },
    512,
    512,
  )
  const spillMap = glow(
    (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 64)
      grad.addColorStop(0, 'rgba(255,255,255,0.9)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 4, 64)
    },
    4,
    64,
  )
  const neonColor = new Color(0xdbe6ff)
  const additive = {
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: AdditiveBlending,
  }
  const tubeMaterial = new MeshBasicMaterial({ color: neonColor, transparent: true, toneMapped: false })
  const haloMaterial = new MeshBasicMaterial({ map: haloMap, color: neonColor, ...additive })
  const spillMaterial = new MeshBasicMaterial({ map: spillMap, color: neonColor, side: 2, ...additive })
  const tube = new Mesh(new TorusGeometry(0.615, 0.0055, 10, 220), tubeMaterial)
  tube.rotation.x = Math.PI / 2
  tube.position.y = 0.004
  const halo = new Mesh(new RingGeometry(0.5, 0.76, 220, 1), haloMaterial)
  halo.rotation.x = -Math.PI / 2
  halo.position.y = 0.003
  const spill = new Mesh(new CylinderGeometry(0.6215, 0.6395, 0.07, 96, 1, true), spillMaterial)
  spill.position.y = -0.036
  podium.add(base, top, tube, halo, spill)
  scene.add(podium)

  // packer moves the hoodie into the box; turntable spins it on the podium.
  const packer = new Group()
  const turntable = new Group()
  packer.add(turntable)
  scene.add(packer)
  // The box is made once the hoodie is on screen, or when the finale asks for it.
  let made: ReturnType<typeof createParcel> | null = null
  function box() {
    if (!made) {
      made = createParcel(() => (stale = true))
      made.pose(0)
      scene.add(made.root)
    }
    return made
  }

  const want: Want = {
    url: '',
    fit: 'men',
    color: 'black',
    scale: 1,
    zoom: 1,
    x: 0,
    y: 0,
    light: 1,
    spin: 0,
    yaw: null,
    pitch: 0,
    logo: false,
    podium: 1,
    halo: 0,
    pack: 0,
    form: null,
  }
  const now = {
    scale: 1,
    zoom: 1,
    x: 0,
    y: 0,
    light: 1,
    yaw: 0,
    pitch: 0,
    logo: 0,
    pop: 1,
    podium: 1,
    halo: 0,
    pack: 0,
  }
  let model: Loaded | null = null,
    shown = '',
    request = 0,
    parts: MeshStandardMaterial[] = [],
    painted = '',
    pending = ''

  // One fold rig per fit. Colors only swap its materials.
  const rigs: Partial<Record<Fit, FoldRig>> = {}
  const measuring = new Set<Fit>()
  let preparing = 0
  /** The rig for the mounted model, or null while it is still being measured. */
  function rig() {
    if (!model) return null
    const ready = rigs[mounted]
    if (!ready) {
      const fit = mounted,
        { holder, raw } = model
      if (!measuring.has(fit)) {
        measuring.add(fit)
        void createFoldRig(holder, raw, fit === 'women' ? 'female' : 'male').then((r) => {
          rigs[fit] = r
          if (alive && mounted === fit && rig()) warm()
        })
      }
      return null
    }
    if (ready.group.parent !== model.holder) {
      ready.setMaterials(model.raw)
      model.holder.add(ready.group)
      ready.group.visible = false
    }
    return ready
  }
  /** Fold progress 0 to 1. At 0 the plain model shows. */
  function fold(k: number) {
    if (!model) return
    const r = k > 0 ? rig() : rigs[mounted]
    if (r?.group.parent === model.holder) r.group.visible = k > 0
    model.raw.visible = !(k > 0 && r)
    if (k > 0) r?.update(k)
  }
  /** Build the shaders of everything in the scene in the background. */
  const warm = () => gl.compileAsync(scene, camera).catch(() => {})

  let mounted: Fit = 'men'
  function mount(next: Loaded, url: string, fit: Fit) {
    if (model) {
      turntable.remove(model.root)
      model.raw.visible = true
      rigs[mounted]?.group.removeFromParent()
    }
    model = next
    mounted = fit
    turntable.add(next.root)
    shown = url
    painted = ''
    parts = []
    next.raw.traverse((o: Object3D) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) parts.push(o.material)
    })
    stale = true
    settled = performance.now() + 2500
    // Have the box and the fold ready before the finale, once this model has settled.
    clearTimeout(preparing)
    preparing = window.setTimeout(
      () =>
        idle(() => {
          if (!alive) return
          if (!made) {
            box()
            void warm()
          }
          idle(() => alive && rig())
        }),
      700,
    )
    now.pop = 0.9
  }
  // The women's model ships once and is painted here. Men's colors are baked.
  function paint() {
    const key = mounted + want.color
    if (painted === key || mounted !== 'women' || want.fit !== 'women') return
    const c = fabrics[want.color] || fabrics.white
    for (const m of parts)
      m.color.copy(
        srgb(
          m.name === 'JAS_Logo'
            ? c.logo
            : m.name.includes('Eyelet')
              ? c.metal
              : m.name.includes('Tip')
                ? c.tip
                : c.body,
        ),
      )
    painted = key
    stale = true
  }
  function sync() {
    // One request per wanted model. A failed model is not retried each frame.
    if (want.url === shown || want.url === pending || !want.url) return
    const url = want.url,
      fit = want.fit,
      my = ++request
    pending = url
    load(url, fit)
      .then(async (m) => {
        if (my !== request) return
        await lit
        // Build its shaders first, so the page keeps scrolling meanwhile.
        await gl.compileAsync(m.root, camera, scene).catch(() => {})
        if (my !== request || !alive) return
        pending = ''
        mount(m, url, fit)
        hooks.ready()
      })
      .catch(() => my === request && hooks.fail())
  }

  let width = 0,
    height = 0,
    last = performance.now(),
    raf = 0,
    slow = 0,
    alive = true,
    boost = 0,
    // Something changed that the pose does not show, such as a new color or image.
    stale = true,
    drawn = '',
    moving = false,
    settled = Infinity,
    odd = false
  const look = new Vector3(),
    centre = new Vector3(),
    probe = new Vector3(),
    focusA = new Vector3(),
    focusB = new Vector3()

  // The observer reports size changes. Asking every frame would lay the page out again.
  let w = canvas.clientWidth,
    h = canvas.clientHeight
  const watch = new ResizeObserver(() => {
    w = canvas.clientWidth
    h = canvas.clientHeight
  })
  watch.observe(canvas)
  function resize() {
    if (w === width && h === height && gl.getPixelRatio() === ratio) return
    width = w
    height = h
    gl.setPixelRatio(ratio)
    gl.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    stale = true
  }

  function frame(time: number) {
    raf = requestAnimationFrame(frame)
    if (document.hidden || !alive) return
    const dt = Math.min(0.05, (time - last) / 1000)
    // Lower the resolution only when drawing itself stays slow, not while things load.
    if (dt > 0.034 && moving && time > settled && ++slow > 40 && ratio > 1) {
      ratio = Math.max(1, ratio * 0.8)
      slow = 0
    } else if (dt < 0.02) slow = Math.max(0, slow - 1)
    last = time
    sync()
    paint()
    resize()
    if (!width || !height) return

    now.scale = ease(now.scale, want.scale, 5, dt)
    now.zoom = ease(now.zoom, want.zoom, 5, dt)
    now.x = ease(now.x, want.x, 5, dt)
    now.y = ease(now.y, want.y, 5, dt)
    now.light = ease(now.light, want.light, 4, dt)
    now.pitch = ease(now.pitch, want.pitch, 7, dt)
    now.logo = ease(now.logo, want.logo ? 1 : 0, 4, dt)
    now.pop = ease(now.pop, 1, 9, dt)
    now.podium = ease(now.podium, want.podium, 6, dt)
    now.halo = ease(now.halo, want.halo, 5, dt)
    // Wait on the podium for the few moments a fold can still be measuring.
    const pack = want.pack > 0 && model && !rig() ? 0 : want.pack
    now.pack = ease(now.pack, pack, 9, dt)
    if (Math.abs(now.pack - pack) < 0.0005) now.pack = pack
    const pk = now.pack
    boost *= Math.exp(-2.2 * dt)
    if (pk > 0.0005) {
      // Face the front before going into the box.
      const home = Math.round(now.yaw / 360) * 360
      now.yaw += (home - now.yaw) * (1 - Math.exp(-6 * dt))
      now.pitch *= Math.exp(-6 * dt)
    } else if (want.yaw === null) now.yaw += (want.spin + boost) * dt
    else {
      // Turn the short way round.
      const delta = ((((want.yaw - now.yaw) % 360) + 540) % 360) - 180
      now.yaw += delta * (1 - Math.exp(-8 * dt))
    }
    turntable.rotation.set(MathUtils.degToRad(now.pitch), MathUtils.degToRad(now.yaw), 0)
    turntable.scale.setScalar(now.pop)

    // Lamp and lens. Light 0 keeps the hoodie readable but moody.
    const L = now.light
    lamp.intensity = 6 + 46 * L
    fill.intensity = 0.12 + 0.5 * L
    scene.environmentIntensity = 0.12 + 0.5 * L
    gl.toneMappingExposure = 0.78 + 0.5 * L
    rim.intensity = 0.35 + 1.1 * L
    haloLight.value = now.halo
    backdrop.visible = now.halo > 0.004
    for (const light of backs) light.intensity = 0.5 + 6 * now.halo
    const P = now.podium
    const hum = 0.55 + 0.04 * Math.sin(time / 900)
    tubeMaterial.opacity = Math.min(1, 0.75 * hum * 1.6) * P
    haloMaterial.opacity = 0.5 * hum * P
    spillMaterial.opacity = 0.32 * hum * P
    stone.opacity = slab.opacity = P
    podium.position.y = -0.25 * (1 - P)
    stone.emissive.setScalar(0.02 * L)

    // Finale: fold on the podium, rise, and drop into the box as it slides in.
    const reachX = model ? Math.max(0.62, model.width) : 0.8
    const parcel = pk > 0 ? box() : made
    parcel?.pose(pk)
    fold(clamp01((pk - TIME.fold[0]) / (TIME.fold[1] - TIME.fold[0])))
    // Folded layers lie millimetres apart. Keep them from shadowing each other in specks.
    lamp.shadow.bias = MathUtils.lerp(-0.0005, -0.0016, phase(pk, [0.03, 0.12]))
    const drop = phase(pk, TIME.drop)
    packer.rotation.y = (parcel?.root.rotation.y ?? 0) * drop
    packer.position.y = MathUtils.lerp((BOX.h + 0.24) * phase(pk, TIME.rise), BOX.t + 0.05, drop)
    packer.visible = pk < TIME.long[1]

    // Frame: fill a share of the height, or of the width when narrow.
    const fill01 = 0.8 * now.scale * now.zoom
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2))
    // Portrait screens let spread sleeves run a little past the edge.
    const reach = camera.aspect < 0.8 ? 2.5 : 1.9
    let tall = 1.12 / fill01,
      wide = (2 * reachX) / (fill01 * reach)
    centre.set(0, 0.5, 0)
    look.copy(centre)
    if (model && now.logo > 0.001) {
      look.lerp(model.logo, now.logo)
      tall = MathUtils.lerp(tall, 0.44, now.logo)
      wide = MathUtils.lerp(wide, 0.44, now.logo)
    }
    let elevation = 1.6
    let ox = now.x,
      oy = now.y
    const form = want.form
    if (form) parcel?.fit(form.w, form.h, height)
    if (parcel && pk > 0) {
      // Look down on the fold, pull back for the box, then go straight at the label.
      const k1 = phase(pk, [0.02, 0.13]),
        k2 = phase(pk, [0.44, 0.56]),
        k3 = phase(pk, TIME.zoom)
      parcel.root.updateMatrixWorld(true)
      const label = parcel.label.getWorldPosition(probe)
      look
        .lerp(focusA.set(0, 0.04, 0), k1)
        .lerp(focusB.set(0, 0.34, 0), k2)
        .lerp(label, k3)
      const { x: lw, y: lh } = parcel.label.scale
      const mix = (a: number, b: number, c: number, d: number) =>
        MathUtils.lerp(MathUtils.lerp(MathUtils.lerp(a, b, k1), c, k2), d, k3)
      // At the end one label pixel is one form pixel.
      tall = mix(tall, 1.32, 1.55, form ? (lh * height) / form.h : lh * 1.3)
      wide = mix(wide, Math.min(1.35, reachX), 1.35, form ? (lw * width) / form.w : lw * 1.2)
      elevation = mix(elevation, 50, MathUtils.lerp(42, 27, phase(pk, TIME.long)), 0)
      if (form) {
        ox = MathUtils.lerp(ox, (form.x + form.w / 2) / width - 0.5, k3)
        oy = MathUtils.lerp(oy, (form.y + form.h / 2) / height - 0.5, k3)
      }
    }
    const distance = Math.max(tall / (2 * tan), wide / (2 * tan * camera.aspect))
    const e = MathUtils.degToRad(elevation)
    camera.position.set(
      look.x + 0.04 * now.logo,
      look.y + Math.sin(e) * distance,
      look.z + Math.cos(e) * distance,
    )
    camera.lookAt(look)
    camera.setViewOffset(width, height, -ox * width, -oy * height, width, height)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    podium.visible = now.logo < 0.98 && P > 0.01
    // Draw only what differs from the last picture. A still phone stays cool.
    const p = podium.visible && pk < 1 ? hum * P : 0
    const pose = [
      L,
      now.halo,
      P,
      p,
      pk,
      pk < 1 ? now.yaw : 0,
      now.pitch,
      now.pop,
      ...camera.position,
      ox,
      oy,
    ]
      .map((v) => v.toFixed(4))
      .join()
    moving = pose !== drawn || stale
    if (moving) {
      // The soft shadow may trail a slow turn by one frame. Nobody can see that.
      odd = !odd
      lamp.shadow.needsUpdate = gl.shadowMap.needsUpdate = stale || pk > 0 || odd
      drawn = pose
      stale = false
      gl.render(scene, camera)
    }

    // Report the hoodie's screen circle for hover, glow and the grab area.
    probe.set(0, 0.5, 0).project(camera)
    const cx = (probe.x * 0.5 + 0.5) * width,
      cy = (-probe.y * 0.5 + 0.5) * height
    probe.set(0, 1, 0).project(camera)
    const topY = (-probe.y * 0.5 + 0.5) * height
    let label: Quad | null = null
    if (parcel && pk >= TIME.zoom[0]) {
      label = parcel.corners.flatMap((corner) => {
        parcel.label.localToWorld(probe.copy(corner)).project(camera)
        return [(probe.x * 0.5 + 0.5) * width, (-probe.y * 0.5 + 0.5) * height]
      }) as Quad
    }
    hooks.frame({
      x: cx,
      y: cy,
      r: Math.max(24, (cy - topY) * 1.02),
      light: now.light,
      pack: pk,
      label,
    })
  }
  raf = requestAnimationFrame(frame)
  const lost = (e: Event) => {
    e.preventDefault()
    hooks.fail()
  }
  canvas.addEventListener('webglcontextlost', lost)

  return {
    want,
    yaw: () => now.yaw,
    /** Jump straight to the wanted pose, for stills and reduced motion. */
    snap() {
      Object.assign(now, {
        scale: want.scale,
        zoom: want.zoom,
        x: want.x,
        y: want.y,
        light: want.light,
        pitch: want.pitch,
        logo: want.logo ? 1 : 0,
        pop: 1,
        podium: want.podium,
        halo: want.halo,
        pack: want.pack,
      })
      if (want.yaw !== null) now.yaw = want.yaw
    },
    /** Get a model ready ahead of its chapter: download, shaders and textures. */
    async prepare(url: string, fit: Fit) {
      try {
        const m = await load(url, fit)
        await lit
        if (!alive) return
        await gl.compileAsync(m.root, camera, scene)
        m.raw.traverse((o) => {
          if (!alive || !(o instanceof Mesh)) return
          for (const map of [o.material.map, o.material.normalMap]) if (map) gl.initTexture(map)
        })
      } catch {
        // The chapter tries again and reports the failure.
      }
    },
    /** Add spin from scrolling, in degrees per second. */
    nudge(amount: number) {
      boost = Math.min(150, boost + amount)
    },
    dispose() {
      alive = false
      clearTimeout(preparing)
      watch.disconnect()
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', lost)
      made?.dispose()
      haloMap.dispose()
      spillMap.dispose()
      gl.dispose()
    },
  }
}
export type Engine = ReturnType<typeof createEngine>
