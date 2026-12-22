// Takes the optimized models from the "JAS 3d hoodie" folder into public/assets/models.
// Usage: node scripts/models.mjs "<path to JAS 3d hoodie>/web/models"
// Each source file holds every color as a material variant. The men's colors have their own
// textures, so each becomes a small file and a visitor only downloads the colors they see.
// Women's colors are plain numbers, painted by the stage, so one file serves them all.
// Mesh and texture bytes are copied as they are. Nothing is compressed again.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = process.argv[2]
if (!source) throw Error('Pass the folder with the optimized models')
const out = 'public/assets/models'
mkdirSync(out, { recursive: true })

function read(file) {
  const glb = readFileSync(join(source, file)),
    size = glb.readUInt32LE(12)
  return { json: JSON.parse(glb.subarray(20, 20 + size)), bin: glb.subarray(28 + size) }
}
const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])

/** One color of a packed model, with only the parts that color uses. */
function pick({ json, bin }, color) {
  const g = structuredClone(json)
  const variant = g.extensions.KHR_materials_variants.variants.findIndex((v) => v.name === color)
  if (variant < 0) throw Error('No color ' + color)
  delete g.extensions
  // Keep the used entries of a list and return where each one went.
  const keep = (list, used) => {
    const order = [...new Set(used)]
    return [order.map((i) => list[i]), (i) => order.indexOf(i)]
  }
  const prims = g.meshes.flatMap((m) => m.primitives)
  for (const p of prims) {
    const { mappings } = p.extensions.KHR_materials_variants
    p.material = mappings.find((m) => m.variants.includes(variant)).material
    delete p.extensions
  }
  let to
  ;[g.materials, to] = keep(
    g.materials,
    prims.map((p) => p.material),
  )
  for (const p of prims) p.material = to(p.material)
  const maps = g.materials.flatMap((m) =>
    [m.normalTexture, m.pbrMetallicRoughness.baseColorTexture].filter(Boolean),
  )
  ;[g.textures, to] = keep(
    g.textures,
    maps.map((m) => m.index),
  )
  for (const m of maps) m.index = to(m.index)
  const webp = g.textures.map((x) => x.extensions.EXT_texture_webp)
  ;[g.images, to] = keep(
    g.images,
    webp.map((x) => x.source),
  )
  for (const x of webp) x.source = to(x.source)
  ;[g.bufferViews, to] = keep(g.bufferViews, [
    ...g.images.map((x) => x.bufferView),
    ...g.accessors.map((x) => x.bufferView),
  ])
  for (const x of [...g.images, ...g.accessors]) x.bufferView = to(x.bufferView)
  let end = 0
  const chunks = g.bufferViews.map((v) => {
    const at = v.extensions?.EXT_meshopt_compression ?? v
    const chunk = pad(bin.subarray(at.byteOffset ?? 0, (at.byteOffset ?? 0) + at.byteLength), 0)
    at.byteOffset = end
    end += chunk.length
    return chunk
  })
  g.buffers[0].byteLength = end
  g.extensionsUsed = g.extensionsUsed.filter((x) => x !== 'KHR_materials_variants')
  const text = pad(Buffer.from(JSON.stringify(g)), 0x20),
    body = Buffer.concat(chunks),
    head = Buffer.alloc(20),
    mid = Buffer.alloc(8)
  head.write('glTF')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + text.length + body.length, 8)
  head.writeUInt32LE(text.length, 12)
  head.write('JSON', 16)
  mid.writeUInt32LE(body.length)
  mid.write('BIN\0', 4)
  return Buffer.concat([head, text, mid, body])
}
function save(name, glb) {
  writeFileSync(join(out, name), glb)
  console.log(name, Math.round(glb.length / 1024) + ' KB')
}
const men = read('male-hoodie.glb')
for (const { name } of men.json.extensions.KHR_materials_variants.variants)
  save(`male-hoodie-${name}.glb`, pick(men, name))
save('female-hoodie.glb', pick(read('female-hoodie.glb'), 'white'))
