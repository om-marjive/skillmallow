import test from 'node:test'
import assert from 'node:assert/strict'
import {library} from '../src/inventory.mjs'
import {duplicates,forAgent} from '../src/checks.mjs'

const skill=(provider,key,extra={})=>({name:'demo',provider,hash:'abc',path:key,origin:{key},...extra})
const detect=(...records)=>duplicates(library(records,false))

test('one duplicate group compares all independent copies and survives agent filtering',()=>{
  const groups=detect(skill('codex','a'),skill('claude','b'),skill('openbot','c'))
  assert.equal(groups.length,1)
  assert.equal(forAgent(groups,'claude')[0].copies.length,3)
  assert.equal(forAgent(groups,'antigravity').length,0)
})

test('alias paths, hard links and OpenBot assignments do not inflate counts',()=>{
  const linked=[skill('codex','a',{file_key:'1:2'}),skill('claude','b',{file_key:'1:2'})]
  assert.equal(detect(...linked).length,0)
  const assigned=[skill('openbot','x',{skill_id:'a'}),skill('openbot','y',{skill_id:'a',disabled:true})]
  assert.equal(detect(...assigned).length,0)
  assert.deepEqual(detect(...linked,...assigned)[0].copies.map(c=>c.length),[2,2])
  assert.equal(detect(...assigned,skill('openbot','z',{skill_id:'b'}))[0].copies.length,2)
})

test('same name alone, hidden built-ins and empty hashes do not indicate duplicates',()=>{
  assert.equal(detect(skill('codex','a'),skill('claude','b',{hash:'xyz'}),skill('openbot','c',{source:'Built-in'})).length,0)
  assert.equal(detect(skill('codex','a',{hash:''}),skill('claude','b',{hash:''})).length,0)
})
