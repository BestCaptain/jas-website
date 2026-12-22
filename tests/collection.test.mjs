import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {storyAt,tint,resolveVariant} from '../shared/collection.mjs'
const catalog=JSON.parse(readFileSync(new URL('../shared/catalog.demo.json',import.meta.url)))
const gltf=path=>{
  const glb=readFileSync(new URL('../public'+path,import.meta.url))
  assert.equal(glb.toString('ascii',0,4),'glTF')
  assert.equal(glb.readUInt32LE(8),glb.length)
  return JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
}
test('story runs forward and in reverse with one chapter at a time',()=>{
  const seen=[]
  for(let d=0;d<=8000;d+=50){
    const s=storyAt(d,1000,4)
    assert(s.hero>=0&&s.hero<=1&&s.light>=0.24-1e-9&&s.light<=1)
    assert(s.text.filter(o=>o>0).length<=1,'two chapter texts at '+d)
    seen.push(s.active)
  }
  assert.deepEqual([...new Set(seen)],[0,1,2,3])
  assert.deepEqual(storyAt(2050,1000,4),storyAt(2050,1000,4))
  assert.equal(storyAt(0,1000,0),null)
  assert.equal(storyAt(NaN,1000,3),null)
  assert(storyAt(400,1000,3).hero<storyAt(200,1000,3).hero)
})
test('every catalog asset resolves and every SKU is unique',()=>{
  const keys=new Set()
  for(const p of catalog.products){
    for(const path of [p.model,...p.colors.flatMap(c=>[c.model,...Object.values(c.posters)])])assert(existsSync(new URL('../public'+path,import.meta.url)),path)
    for(const c of p.colors)for(const v of c.variants){assert(!keys.has(v.sku));keys.add(v.sku)}
  }
  assert.equal(keys.size,52)
  assert.deepEqual(catalog.products.map(p=>p.fit),['men','women'])
  for(const chapter of catalog.chapters)assert(catalog.products.find(p=>p.id===chapter.productId).colors.some(c=>c.id===chapter.colorId))
})
test('models carry the materials the stage expects',()=>{
  const [men,women]=catalog.products
  for(const c of men.colors){
    const m=gltf(c.model)
    assert.deepEqual(m.materials.map(x=>x.name),['JAS_Fleece_'+c.id,'JAS_Logo'])
    // Only this color's texture and the logo, or a phone downloads all six.
    assert.equal(m.images.length,2)
  }
  // One women's model is recolored in the browser, so every color shares it.
  assert.equal(new Set(women.colors.map(c=>c.model)).size,1)
  const w=gltf(women.model)
  assert.deepEqual(w.materials.map(x=>x.name),['JAS_Fleece_white','JAS_Eyelet_Metal','JAS_Cord_Tip','JAS_Logo'])
  // The fabric takes a plain color. The logo is its own print layer.
  assert.equal(w.materials[0].pbrMetallicRoughness.baseColorTexture,undefined)
  assert.ok(w.materials[3].pbrMetallicRoughness.baseColorTexture)
  assert.throws(()=>tint('invalid'))
})
test('order eligibility, unavailable size, unknown colors and live exclusion',()=>{
 const [men,women]=catalog.products
 assert.equal(resolveVariant(catalog,men.id,'#1F1F21','M').sku,'DEMO-M01-BLACK-M')
 assert.equal(resolveVariant(catalog,men.id,'F0F0ED','XL'),null)
 assert.equal(resolveVariant(catalog,women.id,'EAB9C8','XL').sku,'DEMO-W01-PINK-XL')
 assert.equal(resolveVariant(catalog,men.id,'EAB9C8','M'),null)
 assert.equal(resolveVariant(catalog,men.id,'123456','M'),null)
 assert.equal(resolveVariant(catalog,men.id,'#1F1F21','M',true),null)
})
