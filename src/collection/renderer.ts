import {
  BufferGeometry,
  BufferAttribute,
  Box3,
  Vector3,
  Group,
  Scene,
  OrthographicCamera,
  WebGLRenderer,
  Mesh,
  MeshStandardMaterial,
  MathUtils,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { bindFabric } from '../../shared/collection.mjs'
const cache = new Map<string, Promise<Group>>()
const motion = new WeakMap<BufferGeometry, BufferGeometry>()
async function prepareMotion(item: Group, url: string, bytes: ArrayBuffer) {
  if (!url.endsWith('/JAS_001_Obsidian.glb') || !crypto.subtle) return
  const result = await fetch(url + '.idx')
  if (!result.ok) return
  const data = await result.arrayBuffer()
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const expected = new Uint8Array(data, 0, 32)
  if (!actual.every((x, i) => x === expected[i])) return
  const indices = new Uint16Array(data, 32)
  let offset = 0
  item.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const count = indices[offset++]
    const geometry = child.geometry.clone()
    geometry.setIndex(new BufferAttribute(indices.subarray(offset, offset + count), 1))
    motion.set(child.geometry, geometry)
    offset += count
  })
}
async function source(url: string) {
  const res = await fetch(url)
  if (!res.ok) throw Error('Missing model')
  const bytes = await res.arrayBuffer()
  const { scene } = await new GLTFLoader().parseAsync(bytes, new URL('.', res.url).href)
  void prepareMotion(scene, url, bytes).catch(() => {}) // original geometry remains usable
  return scene
}
function load(url: string) {
  if (!cache.has(url))
    cache.set(
      url,
      source(url).catch((error) => {
        cache.delete(url)
        throw error
      }),
    )
  return cache.get(url)!
}
// Preserve the studio's key, rim, fabric grain and baked occlusion. The tint
// helper sets diffuse in linear space. The source studio shades in display space.
function studio(material: MeshStandardMaterial) {
  const kind = material.name.startsWith('JAS') ? 2 : material.name.startsWith('Brushed') ? 3 : 1
  material.customProgramCacheKey = () => 'jas-' + kind
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
 varying vec3 N,local; varying float ao;
 void main(){
 local=position;N=normalMatrix*normal;ao=color.r;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`
    shader.fragmentShader = `
 uniform vec3 diffuse; varying vec3 N,local;varying float ao;
 void main(){
 vec3 base=sRGBTransferOETF(vec4(diffuse,1.)).rgb;
 vec3 n=normalize(N);float k=max(dot(n,normalize(vec3(-.66,.91,.67))),0.);
 float rim=max(dot(n,normalize(vec3(.9,.7,-.55))),0.);
 float a=pow(ao,.55);float light=(.39+.61*k+.24*rim+.11*n.y+.12*n.z)*a;
 float fres=pow(clamp(1.-abs(n.z),0.,1.),3.);
 float spec=(.125*fres+.18*pow(rim,3.)+.035*pow(k,6.))*a;
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 float fibers=sin(2850.*(local.x+.22*local.y+local.z))*.004;
 vec3 c=base*light+spec*(1.-.75*base)+.046*light*(1.-base)+(.036*grain+fibers)*a;
 if(${kind}==2)c=base*(.8+.2*light);
 if(${kind}==3)c=base*(.45+.55*light)+.64*pow(k,16.)+.14*fres;
 gl_FragColor=vec4(c,1.);
 }`
  }
}
function instance(model: Group) {
  const root = model.clone(),
    pivot = new Group(),
    scene = new Scene()
  const fabric = bindFabric(root)
  const bounds = new Box3().setFromObject(root, true)
  const center = bounds.getCenter(new Vector3()),
    size = bounds.getSize(new Vector3())
  root.position.sub(center)
  pivot.add(root)
  scene.add(pivot)
  root.updateMatrixWorld(true)
  let radius = 0
  const v = new Vector3()
  const geometry = new Map<Mesh, BufferGeometry>()
  const hardware = new Set<MeshStandardMaterial>()
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return
    if (mesh.material.name.startsWith('Brushed')) {
      mesh.material = mesh.material.clone()
      hardware.add(mesh.material)
    }
    geometry.set(mesh, mesh.geometry)
    studio(mesh.material)
    const pos = mesh.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      radius = Math.max(radius, Math.hypot(v.x, v.z))
    }
  })
  const edge = Math.max(radius / 0.445, size.y / 0.81) / 2
  const camera = new OrthographicCamera(-edge, edge, edge, -edge, 0.01, 10)
  camera.position.set(0, 0.21, 3)
  camera.lookAt(0, 0, 0)
  let applied = ''
  return {
    scene,
    camera,
    pose(hex: string, yaw: number, pitch: number, zoom: number, moving: boolean) {
      for (const [mesh, full] of geometry) mesh.geometry = moving ? (motion.get(full) ?? full) : full
      if (hex !== applied) {
        fabric.apply(hex)
        applied = hex
      }
      pivot.rotation.set(MathUtils.degToRad(pitch), MathUtils.degToRad(yaw), 0, 'XYZ')
      if (camera.zoom !== zoom) {
        camera.zoom = zoom
        camera.updateProjectionMatrix()
      }
    },
    dispose() {
      fabric.dispose()
      hardware.forEach((m) => m.dispose())
    },
  }
}
export type Pose = { url: string; hex: string; yaw: number; pitch?: number; zoom?: number }
export async function renderer(canvas: HTMLCanvasElement, urls: string[]) {
  const sources = new Map(
    await Promise.all([...new Set(urls)].map(async (url) => [url, await load(url)] as const)),
  )
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  gl.setClearColor(0x000000, 0)
  gl.autoClear = false
  let ratio = Math.min(devicePixelRatio || 1, matchMedia('(max-width:800px)').matches ? 1.65 : 2)
  const instances = new Map<number, { url: string; model: ReturnType<typeof instance> }>()
  function render(p: Pose, index: number, y: number, h: number, width: number) {
    if (h <= 0) return
    let current = instances.get(index)
    if (current?.url !== p.url) {
      current?.model.dispose()
      current = { url: p.url, model: instance(sources.get(p.url)!) }
      instances.set(index, current)
    }
    const { model } = current
    gl.setScissor(0, y, width, h)
    model.pose(p.hex, p.yaw, p.pitch || 0, p.zoom || 1, moving)
    gl.render(model.scene, model.camera)
  }
  let last = 0,
    slow = 0,
    moving = false,
    idle = 0,
    previous = '',
    angle = 0
  return {
    draw(out: Pose, incoming?: Pose, seam = 0) {
      const rect = canvas.getBoundingClientRect()
      if (document.hidden || rect.bottom < 0 || rect.top > innerHeight || rect.width === 0) return
      const signature = JSON.stringify([out, incoming, seam, rect.width])
      if (signature === previous) return
      previous = signature
      const start = performance.now()
      moving = (out.yaw !== angle || !!incoming) && !out.zoom
      angle = out.yaw
      clearTimeout(idle)
      if (moving)
        idle = window.setTimeout(() => {
          if (document.hidden || !canvas.isConnected) {
            previous = ''
            return
          }
          const w = canvas.width
          moving = false
          gl.setScissorTest(false)
          gl.clear()
          gl.setScissorTest(true)
          render(out, 0, line, w - line, w)
          if (incoming) render(incoming, 1, 0, line, w)
        }, 320)

      if (start - last < 110 && start - last > 42 && ++slow > 8) {
        ratio = Math.max(1, ratio * 0.75)
        slow = 0
      }
      last = start
      const w = Math.round(rect.width * ratio)
      if (canvas.width !== w || canvas.height !== w) gl.setSize(w, w, false)
      gl.setScissorTest(false)
      gl.clear()
      gl.setScissorTest(true)
      const line = incoming
        ? Math.min(w, Math.max(0, Math.round(((rect.bottom - seam) * w) / rect.width)))
        : 0
      render(out, 0, line, w - line, w)
      if (incoming) render(incoming, 1, 0, line, w)
      else if (instances.has(1)) {
        instances.get(1)?.model.dispose()
        instances.delete(1)
      }
    },
    dispose() {
      clearTimeout(idle)
      instances.forEach((i) => i.model.dispose())
      gl.dispose()
    },
  }
}
