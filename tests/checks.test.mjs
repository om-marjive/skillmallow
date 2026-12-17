import test from 'node:test'
import assert from 'node:assert/strict'
import {library} from '../src/inventory.mjs'
import {duplicates,conflicts,forAgent,linkFindings,supportedSource} from '../src/checks.mjs'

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

test('show orphaned links without inventing installations and respect built-ins',()=>{
  const a={name:'missing',path:'~/.agents/skills/missing',provider:'codex',target:'gone',reason:'Broken folder link'}
  const broken=[a,{...a,provider:'openbot'},{...a,path:'system',source:'Built-in'}]
  const visible=linkFindings(broken,[],false,{})
  assert.equal(visible.length,1)
  assert.deepEqual(visible[0].providers,['codex','openbot'])
  assert.equal(linkFindings(broken,[],true,{}).length,2)
})

test('explicit website checks avoid classifying restricted or transient errors as broken',()=>{
  const url='https://github.com/example/demo'
  assert.equal(supportedSource(url),true)
  assert.equal(supportedSource('https://github.com.other.invalid'),false)
  const item=skill('codex','a',{origin:{url}})
  const result=code=>linkFindings([],library([item],false),false,{[url]:code})
  for(const code of [undefined,'pending',200,301,403,429,503,0])assert.equal(result(code).length,0)
  assert.match(result(404)[0].reason,/private/)
  assert.equal(result(410)[0].target,url)
})

const compare=(...records)=>conflicts(library(records,false))
test('conflicting releases retain both cards and all providers when filtered',()=>{
  const a=skill('codex','a',{version:'v1.10',origin:{url:'https://github.com/org/project.git'}})
  const b=skill('claude','b',{name:' Demo ',hash:'def',version:'1.1',origin:{url:'https://github.com/Org/project/tree/main'}})
  const groups=compare(a,b)
  assert.equal(groups.length,1)
  assert.equal(groups[0].kind,'version')
  assert.deepEqual(forAgent(groups,'claude')[0].locations.map(l=>l.itemKey).sort(),['abc','def'])
  assert.deepEqual(forAgent(groups,'antigravity'),[])
  assert.deepEqual(compare(a,{...b,source:'Built-in'}),[])
  assert.equal(conflicts(library([a,{...b,source:'Built-in'}],true)).length,1)
  assert.deepEqual(compare(a,{...b,name:'other'}),[])
})

test('equivalent releases, identical files and unknown labels do not imply a version conflict',()=>{
  const a=skill('codex','a',{version:'v1.0'})
  for(const version of ['1.0.0','1',undefined,'']) {
    const b=skill('antigravity','b',{version})
    assert.deepEqual(compare(a,b),[])
    assert.equal(compare(a,{...b,hash:'changed'})[0].kind,'content')
  }
  assert.equal(compare(a,skill('antigravity','b',{version:'1.0.0-beta.1',hash:'other'}))[0].kind,'version')
  assert.equal(compare(skill('codex','a'),skill('claude','b',{hash:'different'}))[0].kind,'content')
})

test('two upstream projects with the same name are flagged for source review',()=>{
  const a=skill('codex','a',{version:'1',origin:{url:'https://github.com/one/project'}})
  const b=skill('claude','b',{version:'2',hash:'def',origin:{url:'https://github.com/two/project'}})
  assert.equal(compare(a,b)[0].kind,'source')
})

test('OpenBot assignment numbers are scoped to one library ID and separate from releases',()=>{
  const a=skill('openbot','x',{skill_id:'a',assignment_version:'1',version:'3.5'})
  const b=skill('openbot','y',{skill_id:'a',assignment_version:'2',version:'3.5',disabled:true})
  assert.deepEqual(compare(a,skill('codex','z',{version:'3.5'})),[])
  assert.deepEqual(compare(a,{...b,skill_id:'b'}),[])
  assert.equal(compare(a,b)[0].kind,'assignment')
  assert.equal(compare(a,{...b,name:'renamed'})[0].kind,'assignment')
  assert.equal(compare(a,b,{...b,name:'renamed',path:'third'}).length,1)
  assert.equal(compare(a,{...b,assignment_version:'1',version:'3.6',hash:'new'})[0].kind,'version')
})
