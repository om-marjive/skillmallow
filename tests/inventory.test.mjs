import test from 'node:test'
import assert from 'node:assert/strict'
import {filtered,library,sourceUrl,sourceGroups,withSources,orderedLocations} from '../src/inventory.mjs'
import {demo} from '../src/demo.mjs'

const items=library(demo.records,false)
const search=(s)=>filtered(items,{agent:'all',stars:[],query:'',...s})
test('built-ins stay separate and mirrors share one entry',()=>{
  assert.equal(items.length,8)
  assert.equal(library(demo.records,true).length,10)
  assert.equal(items.find(i=>i.name==='graphify').locations.length,2)
  assert.equal(search({shared:true}).length,4)
})
test('combines search, provider, star and status filters',()=>{
  assert.equal(search({query:'Atlas',disabled:true})[0].name,'graphify')
  assert.equal(search({disabled:true,agent:'codex'}).length,0)
  assert.equal(search({agent:'claude',query:'PORT rust',starred:true,stars:['rust-anything']}).length,1)
  assert.equal(search({query:'not-a-skill'}).length,0)
})
test('preserves distinct same-name instructions and OpenBot ids',()=>{
  const r=demo.records[0]
  assert.equal(library([r,{...r,hash:'different'}]).length,2)
  assert.equal(library([{...r,skill_id:'a'},{...r,skill_id:'b'}]).length,2)
})

test('manual origin persists by installation and keeps detected provenance',()=>{
  const records=demo.records.filter(r=>r.name==='agent-reach')
  const changed=withSources(records,{'agent-reach':'https://example.org/custom/'})
  assert.equal(sourceGroups(changed).length,1)
  assert.equal(changed[0].origin.url,'https://example.org/custom')
  assert.equal(changed[0].origin.detected,records[0].origin.url)
  assert.equal(withSources(records,{})[0].origin.url,records[0].origin.url)
  const shown=filtered(library(changed,false),{agent:'all',query:'example.org/custom'})
  assert.equal(shown.length,1)
})

test('a missing URL stays specific to the selected agent and location',()=>{
  const [a,b]=demo.records
  const copies=withSources([a,{...b,origin:{key:'different',evidence:'OpenBot workspace'}}],{})
  const data=library(copies,false)
  assert.equal(sourceGroups(copies).length,2)
  assert.equal(filtered(data,{agent:a.provider,missingSource:true,query:''}).length,0)
  assert.equal(filtered(data,{agent:b.provider,missingSource:true,query:''}).length,1)
  assert.equal(filtered(data,{agent:b.provider,query:'github.com'}).length,0)
})

test('reject unsafe links and credential-bearing URLs',()=>{
  for (const v of [null,'','javascript:alert(1)','file:///tmp/foo','https://user:token@example.org/','https://example.org/?token=x','http://localhost','https://x/#abc']) {
    assert.equal(sourceUrl(v),null)
  }
})

test('Inspect prioritizes the requested copy, then the selected agent, without reordering the library',()=>{
  const locations=[
    {provider:'openbot',path:'one'},
    {provider:'codex',path:'two'},
    {provider:'openbot',path:'three'}
  ]
  const paths=records=>records.map(loc=>loc.path)
  assert.deepEqual(paths(orderedLocations(locations,'codex','three')),['three','two','one'])
  assert.deepEqual(paths(orderedLocations(locations,'codex')),['two','one','three'])
  assert.deepEqual(paths(locations),['one','two','three'])
})
