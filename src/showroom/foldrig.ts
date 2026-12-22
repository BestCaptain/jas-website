// Folds a hoodie on the graphics card. fold.js measures the garment once, in a worker.
// After that a frame only sends a few numbers, however many points the fabric has.
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InterleavedBufferAttribute,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  RGBADepthPacking,
  Vector2,
  Vector3,
  Vector4,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { T, attitude, phase, prepareFold } from './fold.js'

type Flat = {
  array: ArrayLike<number>
  stride: number
  offset: number
  size: number
  count: number
  normalized: boolean
}
export type Garment = {
  fit: 'female' | 'male'
  meshes: {
    position: Flat
    normal: Flat
    uv: Flat
    index: ArrayLike<number>
    matrix: number[]
    normalMatrix: number[]
    logo: boolean
  }[]
}
type Fold = ReturnType<typeof prepareFold>
const during = (t: number, range: number[]) => phase(t, range as [number, number])

function flat(a: BufferAttribute | InterleavedBufferAttribute): Flat {
  const mixed = a instanceof InterleavedBufferAttribute
  return {
    array: mixed ? a.data.array : a.array,
    stride: mixed ? a.data.stride : a.itemSize,
    offset: mixed ? a.offset : 0,
    size: a.itemSize,
    count: a.count,
    normalized: a.normalized,
  }
}
const meshesOf = (model: Object3D) => {
  const list: Mesh<BufferGeometry, MeshStandardMaterial>[] = []
  model.traverse((o) => o instanceof Mesh && list.push(o))
  return list
}

/** Measure `model` in the space of `holder`. */
function measure(holder: Object3D, model: Object3D, fit: Garment['fit']): Promise<Fold> {
  holder.updateWorldMatrix(true, true)
  const back = holder.matrixWorld.clone().invert()
  const garment: Garment = {
    fit,
    meshes: meshesOf(model).map((o) => {
      const matrix = new Matrix4().multiplyMatrices(back, o.matrixWorld)
      const { position, normal, uv } = o.geometry.attributes as Record<string, BufferAttribute>
      return {
        position: flat(position),
        normal: flat(normal),
        uv: flat(uv),
        index: o.geometry.index!.array,
        matrix: matrix.toArray(),
        normalMatrix: new Matrix3().getNormalMatrix(matrix).toArray(),
        logo: o.material.name === 'JAS_Logo',
      }
    }),
  }
  return new Promise<Fold>((resolve, reject) => {
    const worker = new Worker(new URL('./fold.worker.ts', import.meta.url), { type: 'module' })
    const end = () => worker.terminate()
    worker.onmessage = (e: MessageEvent<Fold>) => {
      end()
      resolve(e.data)
    }
    worker.onerror = (e) => {
      end()
      reject(e)
    }
    worker.postMessage(garment)
    // Without workers the page does it itself.
  }).catch(() => prepareFold(garment.meshes, fit))
}

const declarations = `
uniform vec3 foldPose;
uniform vec4 foldTurns;
uniform vec4 foldCreases[4];
uniform vec2 foldPress;
#ifdef FOLD_FITTED
attribute vec4 fitted;
#endif
void foldBend(inout float a, inout float z, inout float na, inout float nz, vec4 f, float p) {
  if (p < 1e-4) return;
  float theta = p * 3.141592653589793;
  float band = 3.141592653589793 * (f.z - f.y) + 0.13 * sin(theta);
  float R = band / theta, cz = f.z - R, d = a * f.w - f.x;
  if (d <= 0.0) return;
  float r = z - cz, along = max(0.0, d - band), turn = min(d / R, theta);
  float s = sin(turn), c = cos(turn), n = na * f.w, m = nz;
  a = f.w * (f.x + r * s + along * c);
  z = cz + r * c - along * s;
  na = f.w * (n * c + m * s);
  nz = -n * s + m * c;
}
void foldFabric(inout vec3 P, inout vec3 N) {
#ifdef FOLD_FITTED
  float side = sign(P.x), sway = -0.68 * fitted.z * foldPose.y;
  P.x += fitted.x * foldPose.x + fitted.y * foldPose.z;
  if (sway < 0.0) {
    float c = cos(sway), s = sin(sway);
    vec2 q = vec2(P.x * side - 0.19, P.y - 0.56), n = vec2(N.x * side, N.y);
    P.xy = vec2(side * (0.19 + q.x * c - q.y * s), 0.56 + q.x * s + q.y * c);
    N.xy = vec2(side * (n.x * c - n.y * s), n.x * s + n.y * c);
  }
#endif
  P.z *= 1.0 + (foldPress.x - 1.0) * foldPose.z;
  N.xy *= 1.0 + (foldPress.y - 1.0) * foldPose.z;
#ifdef FOLD_FITTED
  N.z += fitted.w * foldPose.z;
#endif
  foldBend(P.x, P.z, N.x, N.z, foldCreases[0], foldTurns.x);
  foldBend(P.x, P.z, N.x, N.z, foldCreases[1], foldTurns.y);
  foldBend(P.y, P.z, N.y, N.z, foldCreases[2], foldTurns.z);
  foldBend(P.y, P.z, N.y, N.z, foldCreases[3], foldTurns.w);
}
`

/** Resolves to a rig that is posed with `update(t)`, t = 0 (standing) to 1 (folded). */
export async function createFoldRig(holder: Object3D, model: Object3D, fit: Garment['fit']) {
  const data = await measure(holder, model, fit)
  const uniforms = {
    foldPose: { value: new Vector3() },
    foldTurns: { value: new Vector4() },
    foldCreases: {
      value: data.creases.map((c) => new Vector4(...(c as [number, number, number, number]))),
    },
    foldPress: { value: new Vector2(data.press[0], data.press[1]) },
  }
  function bendable<M extends Material>(m: M) {
    if (data.extra) m.defines = { ...m.defines, FOLD_FITTED: '' }
    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms)
      const start = 'vec3 foldP = position, foldN = normal;\nfoldFabric(foldP, foldN);\n'
      shader.vertexShader = (declarations + shader.vertexShader)
        .replace('void main() {', 'void main() {\n' + start)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = foldN;')
        .replace('#include <begin_vertex>', 'vec3 transformed = foldP;')
    }
    m.customProgramCacheKey = () => 'fold'
    return m
  }

  const group = new Group()
  const depth = bendable(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }))
  const parts = data.parts.map(({ start, count, logo, index }) => {
    const g = new BufferGeometry()
    const add = (name: string, all: Float32Array, n: number) =>
      g.setAttribute(name, new BufferAttribute(all.subarray(start * n, (start + count) * n), n))
    add('position', data.position, 3)
    add('normal', data.normal, 3)
    add('uv', data.uv, 2)
    if (data.extra) add('fitted', data.extra, 4)
    g.setIndex(new BufferAttribute(count < 65536 ? new Uint16Array(index) : index, 1))
    const mesh = new Mesh<BufferGeometry, Material>(g)
    mesh.customDepthMaterial = depth
    mesh.castShadow = !logo
    mesh.receiveShadow = true
    // The shader moves the fabric away from where its points say it is.
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  })

  // One bendable twin per material. It shares the color, so repainting reaches both.
  const twins = new WeakMap<Material, Material>()
  function setMaterials(from: Object3D) {
    meshesOf(from).forEach((o, i) => {
      let twin = twins.get(o.material)
      if (!twin) {
        const copy = bendable(o.material.clone())
        copy.color = o.material.color
        twins.set(o.material, (twin = copy))
      }
      parts[i].material = twin
    })
  }

  const steps = data.low.length - 1
  function update(t: number) {
    uniforms.foldPose.value.set(during(t, T.zip), during(t, T.arms), during(t, T.flatten))
    uniforms.foldTurns.value.fromArray(T.folds.map((r) => during(t, r)))
    // Turn away, lie down head-first away from the camera, then roll over so the logo faces up.
    const { flip, turn, lie } = attitude(t)
    group.rotation.set(-lie, turn, 0)
    const k = during(t, [T.folds[2][0], T.folds[3][1]])
    const y = MathUtils.lerp(data.startY, data.endY, k),
      z = data.endZ * k
    const at = t * steps,
      j = Math.min(steps - 1, Math.floor(at))
    const low = MathUtils.lerp(data.low[j], data.low[j + 1], at - j)
    pivot.set(0, y, z).applyQuaternion(group.quaternion)
    group.position.set(
      -pivot.x,
      -low + (0.002 * lie * 2) / Math.PI + 0.07 * Math.sin(Math.PI * flip),
      -pivot.z,
    )
  }
  const pivot = new Vector3()
  setMaterials(model)
  update(0)
  return { group, update, setMaterials }
}
export type FoldRig = Awaited<ReturnType<typeof createFoldRig>>
