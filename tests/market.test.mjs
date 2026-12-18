import test from 'node:test'
import assert from 'node:assert/strict'
import {cachedBoard,catalogRanking,fresh,githubResults,groupBoard,installedKeys,cloneUrl,loadBoard,rankBoard,repoUrl,searchBoard} from '../src/market.mjs'

const row={source:'org/skills',slug:'review',rank:1,installs:4281,stars:130}
const another={...row,rank:2,slug:'fix-tests'}
const namesake={...row,rank:7,source:'team/repo'}
const rows=[row,another,namesake]

test('open the GitHub page and keep the clone suffix only for copying in both views',()=>{
  const skills=groupBoard(rows)
  const apps=catalogRanking({rows:[],repos:[signal('Studio/Music.GIT',900,null)]},'global')
  for(const [repo,page] of [[skills[0],'https://github.com/org/skills'],[apps[0],'https://github.com/Studio/Music']]) {
    assert.equal(repoUrl(repo),page)
    assert.equal(cloneUrl(repo),page+'.git')
  }
  for(const source of ['file:///tmp/a','other@github.com/path','org/..git','org/repo?x','org/repo#readme','org/repo/tree/main'])
    assert.equal(repoUrl({source}),null)
})

test('copy only the HTTPS clone URL, preserving GitHub casing and one .git suffix',()=>{
  const sample={...row,source:'Nutlope/hallmark'}
  const url='https://github.com/Nutlope/hallmark.git'
  assert.equal(cloneUrl(sample),url)
  assert.equal(cloneUrl({...sample,source:'Nutlope/hallmark.git'}),url)
  assert.equal(cloneUrl(another),cloneUrl(row))
  assert.equal(cloneUrl(namesake),'https://github.com/team/repo.git')
  assert.equal(searchBoard(rankBoard(groupBoard([sample]),true),url).length,1)
})

test('reject malformed rows and shell metacharacters including cached input',()=>{
  for(const source of ['a/b/c','https://github.com/a/b','org/..','org/.git','org/..git','o/r?token=1','a/b;exit','a/b\n','a/b && whoami'])
    assert.equal(cloneUrl({...row,source}),null)
  for(const slug of ['--all','*','x $(touch)','weird/slug','x\n','"quoted"',''])
    assert.equal(cloneUrl({...row,slug}),null)
  for(const bad of [{rank:0},{installs:-1},{source:null},{slug:[]},{installs:NaN}])
    assert.equal(cloneUrl({...row,...bad}),null)
})

test('a repository appears once regardless of owner casing, rank gaps or pagination',()=>{
  const last={...another,source:'ORG/Skills',rank:90}
  const others=Array.from({length:40},(_,i)=>({...row,source:'org/skills'+i,rank:i+2}))
  const listings=[last,...others,row,namesake]
  const repos=groupBoard(listings)
  assert.equal(repos.length,42)
  assert.equal(repos[0].source,'org/skills')
  assert.deepEqual(repos[0].skills,[row,last])
  assert.equal(repos[0].stars,130)
  assert.equal(repos.slice(30).some(repo=>repo.key==='org/skills'),false)
  assert.equal(repos.flatMap(repo=>repo.skills).length,listings.length)
  assert.equal(listings[0],last)
})

test('local search preserves repo rank and top skill and keeps the same clone URL for every skill',()=>{
  const ranked=rankBoard(groupBoard(rows),true)
  assert.deepEqual(searchBoard(ranked,'REVIEW').map(repo=>repo.matches),[[row],[namesake]])
  const [hit]=searchBoard(ranked,'tests org')
  assert.deepEqual(hit.matches,[another])
  assert.deepEqual(hit.skills,[row,another])
  assert.equal(cloneUrl(hit.matches[0]),'https://github.com/org/skills.git')
  assert.equal(searchBoard(ranked,'team')[0].rank,2)
  assert.deepEqual(searchBoard(ranked,'https://github.com/ORG/skills')[0].matches,[row,another])
  assert.deepEqual(searchBoard(ranked,'review tests'),[])
  assert.deepEqual(searchBoard(ranked,'no-results'),[])
})

test('search reaches skills beyond the first page of a large group',()=>{
  const large=Array.from({length:85},(_,i)=>({...row,slug:'entry-'+i,rank:i+1}))
  const repos=rankBoard(groupBoard(large),true)
  assert.deepEqual(searchBoard(repos,'')[0].matches,large)
  assert.deepEqual(searchBoard(repos,'entry-84')[0].matches,[large[84]])
  assert.equal(repos[0].skills.length,85)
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

test('rank repos numerically by stars, using their best skill to break ties or order by installs',()=>{
  const listings=[row,another,{...namesake,stars:2000},{...row,source:'org/last',rank:22,stars:9},
    {...row,source:'team/tied',rank:25}]
  const groups=groupBoard(listings)
  const ranked=rankBoard(groups,true)
  assert.deepEqual(ranked.map(r=>r.source),['team/repo','org/skills','team/tied','org/last'])
  assert.deepEqual(ranked.map(r=>r.rank),[1,2,3,4])
  assert.deepEqual(searchBoard(ranked,'org').map(r=>r.rank),[2,4])
  assert.deepEqual(rankBoard(groups,false).map(r=>r.skills[0].rank),[1,7,22,25])
  assert.equal(cloneUrl(ranked[0].skills[0]),'https://github.com/team/repo.git')
})

test('one known star count applies to the whole repo without summing repeated counts',()=>{
  const [repo]=groupBoard([{...row,stars:null},another,{...row,slug:'third',rank:3}])
  assert.equal(repo.stars,130)
  assert.equal(repo.skills.length,3)
})

test('unavailable stars stay below zero and unranked skills still support copying',()=>{
  const ranked=rankBoard(groupBoard([{...row,stars:null},{...another,source:'org/new',stars:0},{...namesake,stars:45}]),true)
  assert.deepEqual(ranked.map(r=>r.stars),[45,0,null])
  assert.deepEqual(ranked.map(r=>r.rank),[1,2,null])
  assert.equal(cloneUrl(ranked.at(-1).skills[0]),'https://github.com/org/skills.git')
  assert.equal(searchBoard(ranked,'org/skills')[0].rank,null)
  for(const stars of [-1,0.5,'10',NaN])assert.equal(cloneUrl({...row,stars}),null)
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

const signal=(source,stars,gain)=>({source,stars,gain,estimated:false,description:'A useful tool'})

test('Global Top 30 caps distinct repos before search and ranks by lifetime stars',()=>{
  const repos=Array.from({length:34},(_,i)=>signal('owner/project-'+i,i,34-i))
  const ranked=catalogRanking({rows:[],repos:[...repos,signal('OWNER/project-33',33,1)]},'global')
  assert.equal(ranked.length,30)
  assert.deepEqual(ranked.map(r=>r.stars),Array.from({length:30},(_,i)=>33-i))
  assert.equal(searchBoard(ranked,'owner/project-0').length,0)
  assert.equal(searchBoard(ranked,'project-33')[0].rank,1)
})

test('monthly ranks use positive 30-day gains, preserve estimates, and join grouped skills by source',()=>{
  const repos=[signal('org/skills',400,10),signal('org/stale',7000,null),signal('org/down',100,-4),
    signal('org/flat',90,0),{...signal('Other/Repo',70,40),estimated:true},signal('org/tie',3,10)]
  const ranked=catalogRanking({rows,repos},'monthly')
  assert.deepEqual(ranked.map(r=>r.source),['Other/Repo','org/skills','org/tie'])
  assert.equal(ranked[0].estimated,true)
  assert.equal(cloneUrl(ranked[0]),'https://github.com/Other/Repo.git')
  assert.deepEqual(ranked[1].skills,[row,another])
  assert.equal(searchBoard(ranked,'fix-tests')[0].rank,2)
  assert.equal(searchBoard(ranked,'useful tool').length,3)
})

test('cache keeps dated star data separate from 24-hour installs and rejects malformed signals',async t=>{
  const saved=new Map()
  globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}
  t.after(()=>{delete globalThis.localStorage})
  const repo=signal('Nutlope/hallmark',72000,5100)
  const data={date:'2026-12-17',repos:[repo],rows:[]}
  const result=await loadBoard('catalog',async()=>data)
  assert.ok(fresh(result))
  assert.equal(cachedBoard('trending'),null)
  for(const bad of [{source:'malicious/repo?cmd'},{gain:'300'},{description:[]},{estimated:1},{stars:-1}])
    await assert.rejects(loadBoard('catalog',async()=>({...data,repos:[{...repo,...bad}]})))
  assert.deepEqual(cachedBoard('catalog'),result)
})

test('app rankings use distinct time windows and keep full clone links on search',async t=>{
  const saved=new Map()
  globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}
  t.after(()=>{delete globalThis.localStorage})
  const game=signal('studio/Game',1000,10)
  const editor={...signal('Mac/Notes',800,50),description:'An offline notes editor'}
  const daily=await loadBoard('apps-daily',async()=>[game,editor])
  const monthly=await loadBoard('apps-monthly',async()=>[{...game,gain:300},editor])
  const global=await loadBoard('apps-global',async()=>[game,editor].map(r=>({...r,gain:null})))
  assert.deepEqual(cachedBoard('apps-daily'),daily)
  assert.deepEqual(cachedBoard('apps-global'),global)
  assert.deepEqual(cachedBoard('apps-monthly'),monthly)
  assert.equal(cachedBoard('catalog'),null)
  assert.equal(cachedBoard('trending'),null)
  assert.equal(catalogRanking(global,'global')[0].source,'studio/Game')
  assert.equal(catalogRanking(monthly,'monthly')[0].gain,300)
  const ranked=catalogRanking(daily,'daily')
  assert.equal(ranked[0].source,'Mac/Notes')
  assert.equal(cloneUrl(searchBoard(ranked,'offline editor')[0]),'https://github.com/Mac/Notes.git')
  assert.equal(searchBoard(ranked,'studio/Game')[0].rank,2)
  assert.deepEqual(ranked[0].skills,[])
  saved.set('ss-market-v1-apps-daily',JSON.stringify(monthly))
  assert.equal(cachedBoard('apps-daily'),null)
})

test('a failed app refresh preserves the previous board and rejects missing trend data',async t=>{
  let stored
  globalThis.localStorage={getItem:()=>stored,setItem:(_,v)=>{stored=v}}
  t.after(()=>{delete globalThis.localStorage})
  const repo=signal('org/editor',120,32)
  const loaded=await loadBoard('apps-monthly',async()=>[repo])
  for(const bad of [{gain:null},{source:'https://example.org/x'},{gain:-1},{description:[]}])
    await assert.rejects(loadBoard('apps-monthly',async()=>[{...repo,...bad}]))
  assert.deepEqual(cachedBoard('apps-monthly'),loaded)
})

test('global search reaches unranked repositories and keeps copy and open actions distinct',()=>{
  const ecc={source:'affaan-m/ECC',description:'Skills and tools',stars:190000,suggested:true}
  const app={source:'zed-industries/zed',stars:0,description:null,suggested:false}
  const results=githubResults([ecc,{...ecc,source:'AFFAAN-M/ecc'},app])
  assert.deepEqual(results.map(r=>r.source),['affaan-m/ECC','zed-industries/zed'])
  assert.equal(results[0].key,'affaan-m/ecc')
  assert.equal(results[0].rank,undefined)
  assert.equal(results[1].stars,0)
  assert.equal(results[1].suggested,false)
  assert.deepEqual(results[0].skills,[])
  for(const result of results) {
    assert.equal(repoUrl(result),'https://github.com/'+result.source)
    assert.equal(cloneUrl(result),'https://github.com/'+result.source+'.git')
  }
  assert.deepEqual(githubResults([]),[])
})

test('reject invalid GitHub search rows before rendering repository actions',()=>{
  const repo={source:'org/repo',description:'Example',stars:1,suggested:true}
  for(const bad of [{source:'org/a?x=1'},{source:'https://evil.com/org/a'},{source:'org/..'},
    {description:[]},{stars:-1},{stars:2.1},{suggested:'true'}]) {
    assert.throws(()=>githubResults([{...repo,...bad}]))
  }
  assert.throws(()=>githubResults({items:[]}))
  assert.throws(()=>githubResults(Array(101).fill(repo)))
})

test('an installed skill can have a different display name and repository folder',()=>{
  const keys=installedKeys([{locations:[{name:'Review code',path:'~/.claude/skills/review/SKILL.md',
    origin:{url:'https://github.com/org/skills'}}]}])
  assert.ok(keys.has('org/skills/review'))
  assert.ok(keys.has('org/skills/review code'))
  assert.ok(!keys.has('org/other/review'))
})

test('Windows skill directories match the marketplace folder name', () => {
  const keys=installedKeys([{locations:[{name:'My skill',path:'C:\\Example\\.codex\\skills\\example\\SKILL.md',origin:{url:'https://github.com/org/skills'}}]}])
  assert.ok(keys.has('org/skills/example'))
})
