import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {sceneAt,tint,bindFabric,resolveVariant} from '../shared/collection.mjs'
const catalog=JSON.parse(readFileSync(new URL('../shared/catalog.demo.json',import.meta.url)))
const item=catalog.products[0]
const glb=readFileSync(new URL('../public/assets/models/JAS_001_Obsidian.glb',import.meta.url))
const model=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
test('native scroll forward and reverse',()=>{
  for(const [x,angle] of [[0,0],[.22,90],[.38,180],[.54,270],[.70,360],[.82,360],[.91,360],[1,0]].reverse()){
    const f=sceneAt(x*1000,1000,3)
    assert(Math.abs(f.degrees-angle)<1e-6)
    assert.equal(f.active,x>=.91?1:0)
  }
  assert.equal(sceneAt(0,1000,0),null)
  assert.equal(sceneAt(1000,1000,1).wipe,0)
  assert.equal(sceneAt(99999,1000,4).active,3)
  assert.equal(sceneAt(-5,1000,3).degrees,0)
})
test('every catalog asset resolves and every SKU is unique',()=>{
  const keys=new Set()
  for(const p of catalog.products){
    for(const path of [p.model,...p.colors.flatMap(c=>Object.values(c.posters))])assert(existsSync(new URL('../public'+path,import.meta.url)),path)
    for(const c of p.colors)for(const v of c.variants){assert(!keys.has(v.sku));keys.add(v.sku)}
  }
  assert.equal(keys.size,32)
  for(const chapter of catalog.chapters)assert(catalog.products.find(p=>p.id===chapter.productId).colors.some(c=>c.id===chapter.colorId))
})
test('mesh colors agree with the catalog',()=>{
  assert.equal(glb.readUInt32LE(8),glb.length)
  assert.equal(model.meshes.length,52)
  for(const [i,c] of item.colors.entries()){
    assert.equal(c.name,model.extensions.KHR_materials_variants.variants[i].name)
    const t=tint(c.hex)
    for(const [j,arr] of [t.fleece,t.rib,t.logo].entries()){
      const actual=model.materials[i*3+j].pbrMetallicRoughness.baseColorFactor
      assert(arr.every((val,k)=>Math.abs(actual[k]-val)<1e-6))
    }
  }
  assert.throws(()=>tint('invalid'))
})
test('per-viewer edits preserve metal and leave the shared material untouched',()=>{
  const metal={name:'Brushed gunmetal'},cloth={name:'Fleece | Obsidian',clone(){return {color:{setRGB(...rgb){this.rgb=rgb}},dispose(){}}}}
  const mesh={isMesh:true,material:[cloth,metal]}
  const handle=bindFabric({traverse:fn=>fn(mesh)})
  handle.apply('#FFFFFF')
  assert.equal(mesh.material[1],metal)
  assert.notEqual(mesh.material[0],cloth)
  assert.deepEqual(mesh.material[0].color.rgb,[1,1,1])
  handle.dispose()
})
test('order eligibility, unavailable size, custom colors and live exclusion',()=>{
 const match=(hex,size,live=false)=>resolveVariant(catalog,item.id,hex,size,live)
 assert.equal(match('F4F1EA','M').sku,'DEMO-001-CHALK-M')
 assert.equal(match('F4F1EA','XL'),null)
 assert.equal(match('123456','M'),null)
 assert.equal(match('F4F1EA','M',true),null)
})
