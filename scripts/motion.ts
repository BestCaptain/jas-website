// Generate an optional movement-only index stream. Positions, normals, vertex
// occlusion, materials, and lettering still come from the original GLB.
import { MeshoptSimplifier } from 'meshoptimizer'
import { readFileSync, writeFileSync } from 'node:fs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Mesh } from 'three'
import { createHash } from 'node:crypto'
await MeshoptSimplifier.ready
const file = 'dist/assets/models/JAS_001_Obsidian.glb'
const bytes = readFileSync(file)
const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
const parts = [createHash('sha256').update(bytes).digest()]
let triangles = 0
gltf.scene.traverse((obj) => {
  if (!(obj instanceof Mesh)) return
  const g = obj.geometry
  const original = Uint32Array.from(g.index.array as Uint16Array)
  const skip = /^JAS/.test(obj.material.name) || original.length < 500
  const [indices] = skip
    ? [original]
    : MeshoptSimplifier.simplify(
        original,
        g.attributes.position.array,
        3,
        Math.ceil((original.length * 0.09) / 3) * 3,
        0.008,
      )
  const data = Uint16Array.from(indices)
  if (data.length >= 65535 || indices.some((i) => i > 65535))
    throw Error('Expected a compact JAS 001 mesh')
  const count = Buffer.alloc(2)
  count.writeUInt16LE(data.length)
  parts.push(count, Buffer.from(data.buffer))
  triangles += indices.length / 3
})
writeFileSync(file + '.idx', Buffer.concat(parts))
console.log(triangles, 'triangles in motion')
