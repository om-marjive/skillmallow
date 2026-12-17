import test from 'node:test'
import assert from 'node:assert/strict'
import {storageMeter,storageView,formatBytes,diskLabel} from '../src/storage.mjs'
import {filtered,library} from '../src/inventory.mjs'
import {demo} from '../src/demo.mjs'

const folders=(...keys)=>keys.map(id=>({id}))
const measure=storageMeter([
  {folders:[0],bytes:4096,logical:1200,files:1},
  {folders:[1],bytes:8192,logical:6800,files:2},
  {folders:[0,1],bytes:4096,logical:200,files:1},
  {folders:[2],bytes:4096,logical:1200,files:1}
])

test('shared folders, mirrors and files shared by independent directories are counted once',()=>{
  assert.deepEqual(measure(folders(0,0,1)),{bytes:16384,logical:8200,files:4,folders:2,partial:false})
  assert.equal(measure(folders(0)).bytes,8192)
  assert.equal(measure(folders(1)).bytes,12288)
  assert.equal(measure(folders(1,2)).files,4)
  assert.equal(measure([]).bytes,0)
})

test('filtered totals and card sizes use the same locations and sort by allocated bytes',()=>{
  const items=library([
    {name:'A',hash:'a',provider:'codex',folders:folders(0),origin:{url:'https://example.org'}},
    {name:'A',hash:'a',provider:'openbot',folders:folders(2),disabled:true},
    {name:'B',hash:'b',provider:'openbot',folders:folders(0,1)},
    {name:'C',hash:'c',provider:'claude',source:'Built-in',folders:folders(2)}
  ],false)
  const view=overrides=>{
    const state={agent:'all',query:'',largest:true,...overrides}
    return storageView(filtered(items,state),measure,state)
  }
  assert.deepEqual(view().showing.map(skill=>skill.name),['B','A'])
  assert.equal(view().total.bytes,20480)
  assert.equal(view({largest:false}).showing[0].name,'A')
  assert.equal(view({agent:'codex'}).total.bytes,8192)
  assert.equal(view({agent:'openbot'}).showing[1].usage.bytes,4096)
  assert.equal(view({query:'A'}).total.bytes,12288)
  assert.equal(view({disabled:true}).total.bytes,4096)
  assert.equal(view({missingSource:true}).showing[1].usage.bytes,4096)
  assert.equal(view({agent:'claude'}).total.files,0)
  assert.deepEqual(items.map(i=>i.name),['A','B'])
})

test('partial and unavailable measurements are distinct from a complete empty folder',()=>{
  assert.equal(diskLabel(measure([{id:0,partial:true}])),'≥ 8.19 KB')
  assert.equal(diskLabel(measure([{id:42,partial:true}])),'Size unavailable')
  assert.equal(diskLabel(measure([])),'0 B')
})

test('decimal labels distinguish bytes, kilobytes, megabytes and larger sizes',()=>{
  for(const [n,label] of [[1,'1 B'],[999,'999 B'],[4096,'4.1 KB'],[999999,'1 MB'],[12345678,'12.35 MB'],[1e9,'1 GB'],[2e12,'2 TB']])
    assert.equal(formatBytes(n),label)
})

test('the preview contains sizes for every card and shares agent-reach across three agents',()=>{
  const {showing}=storageView(library(demo.records,true),storageMeter(demo.storage),{agent:'all',largest:true})
  assert.ok(showing.every(item=>item.usage.files>0))
  assert.equal(showing[0].name,'graphify')
  assert.equal(showing.find(i=>i.name==='agent-reach').usage.folders,1)
})
