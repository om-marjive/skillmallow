import test from 'node:test'
import assert from 'node:assert/strict'
import {cachedBoard,fresh,installedKeys,installText,loadBoard,rankBoard,searchBoard} from '../src/market.mjs'

const row={source:'org/skills',slug:'review',rank:1,installs:4281,stars:130}
const another={...row,rank:2,slug:'fix-tests'}
const namesake={...row,rank:7,source:'team/repo'}
const rows=[row,another,namesake]

test('copy the GitHub root and select exactly one skill from a multi-skill repo',()=>{
  assert.deepEqual(installText(row),{
    repo:'https://github.com/org/skills',
    command:'npx skills add https://github.com/org/skills --skill review'
  })
  assert.equal(installText(another).repo,installText(row).repo)
  assert.match(installText(another).command,/--skill fix-tests$/)
  assert.equal(installText(namesake).repo,'https://github.com/team/repo')
})

test('reject malformed rows and shell metacharacters including cached input',()=>{
  for(const source of ['a/b/c','https://github.com/a/b','org/..','o/r?token=1','a/b;exit','a/b\n','a/b && whoami'])
    assert.equal(installText({...row,source}),null)
  for(const slug of ['--all','*','x $(touch)','weird/slug','x\n','"quoted"',''])
    assert.equal(installText({...row,slug}),null)
  for(const bad of [{rank:0},{installs:-1},{source:null},{slug:[]},{installs:NaN}])
    assert.equal(installText({...row,...bad}),null)
})

test('local marketplace search preserves ranks, supports repo URLs and multiple words',()=>{
  assert.deepEqual(searchBoard(rows,'REVIEW').map(r=>r.rank),[1,7])
  assert.deepEqual(searchBoard(rows,'tests org'),[another])
  assert.deepEqual(searchBoard(rows,'https://github.com/org/skills'),[row,another])
  assert.deepEqual(searchBoard(rows,'no-results'),[])
})

test('In library requires a matching name and repository, including linked folder URLs',()=>{
  const installed=installedKeys([{locations:[
    {name:'Review',origin:{url:'https://github.com/ORG/skills.git'}},
    {name:'Fix-tests',origin:{url:'https://github.com/org/skills/tree/main/skills/fix-tests'}},
    {name:'review',origin:{url:'https://example.org/team/repo'}},
    {name:'unknown'}
  ]}])
  assert.deepEqual([...installed],['org/skills/review','org/skills/fix-tests'])
})

test('cache is separated by ranking, retained on failure and expires after 15 minutes',async t=>{
  const saved=new Map()
  globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
  t.after(()=>{delete globalThis.localStorage})
  assert.equal(cachedBoard('trending'),null)
  const result=await loadBoard('trending',async ranking=>{
    assert.equal(ranking,'trending')
    return [{...row,ignored:'omit extra keys'}]
  })
  assert.deepEqual(result.rows,[row])
  assert.equal(fresh(result),true)
  assert.equal(fresh({...result,time:Date.now()-900000}),false)
  assert.equal(cachedBoard('all-time'),null)
  await assert.rejects(loadBoard('trending',async()=>{throw Error('offline')}))
  await assert.rejects(loadBoard('trending',async()=>[]))
  assert.deepEqual(cachedBoard('trending'),result)
  const key=[...saved.keys()][0]
  saved.set(key,JSON.stringify({...result,rows:[{...row,slug:'--all'}]}))
  assert.equal(cachedBoard('trending'),null)
  saved.set(key,'broken JSON')
  assert.equal(cachedBoard('trending'),null)
  globalThis.localStorage.setItem=()=>{throw Error('no storage')}
  assert.deepEqual((await loadBoard('trending',async()=>rows)).rows,rows)
})

test('star order is numeric across the entire board with install rank breaking ties',()=>{
  const listings=[row,another,{...namesake,stars:2000},{...row,slug:'last',rank:22,stars:9}]
  const ranked=rankBoard(listings,true)
  assert.deepEqual(ranked.map(r=>r.rank),[7,1,2,22])
  assert.deepEqual(ranked.map(r=>r.starRank),[1,2,3,4])
  assert.deepEqual(searchBoard(ranked,'org').map(r=>r.starRank),[2,3,4])
  assert.deepEqual(rankBoard(listings,false).map(r=>r.rank),[1,2,7,22])
  assert.equal(installText(ranked[0]).repo,'https://github.com/team/repo')
})

test('unavailable stars stay below zero and unranked skills still support copying',()=>{
  const ranked=rankBoard([{...row,stars:null},{...another,stars:0},{...namesake,stars:45}],true)
  assert.deepEqual(ranked.map(r=>r.stars),[45,0,null])
  assert.deepEqual(ranked.map(r=>r.starRank),[1,2,null])
  assert.equal(installText(ranked.at(-1)).repo,'https://github.com/org/skills')
  for(const stars of [-1,0.5,'10',NaN])assert.equal(installText({...row,stars}),null)
})

test('refresh upgrades pre-star caches and retains known stars during a GitHub outage',async t=>{
  let stored
  globalThis.localStorage={getItem:()=>stored,setItem:(_,v)=>{stored=v}}
  t.after(()=>{delete globalThis.localStorage})
  const old={...row}
  delete old.stars
  await loadBoard('trending',async()=>[old])
  assert.equal(fresh(cachedBoard('trending')),false)
  await loadBoard('trending',async()=>[row])
  assert.equal(cachedBoard('trending').rows[0].stars,130)
  await assert.rejects(loadBoard('trending',async()=>[{...row,stars:null}]))
  assert.equal(cachedBoard('trending').rows[0].stars,130)
})
