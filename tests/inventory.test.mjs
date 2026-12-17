import test from 'node:test'
import assert from 'node:assert/strict'
import {filtered,library} from '../src/inventory.mjs'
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
