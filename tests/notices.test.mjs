import test from 'node:test'
import assert from 'node:assert/strict'
import { renderNotices, rustLibraries } from '../scripts/notices.mjs'

test('notice collection keeps transitive runtime crates once and omits build and test edges', () => {
  const edge = (pkg, kind = null) => ({pkg, dep_kinds:[{kind}]})
  const packages = ['app','a','b','compiler','fixture'].map(id => ({id}))
  const nodes = [
    {id:'app', deps:[edge('a'), edge('compiler','build'), edge('fixture','dev')]},
    {id:'a', deps:[edge('b')]},
    {id:'b', deps:[edge('a')]}
  ]
  const libraries = rustLibraries({packages, resolve:{root:'app', nodes}})
  assert.deepEqual(libraries.map(p => p.id), ['a','b'])
})

test('notices keep source links and deduplicate shared text without exposing build paths', () => {
  const pkg = {name:'example', version:'1.2.3', license:'MIT', source:'https://example.org/source',
    manifest_path:'/test/private-builder/manifest', notices:['Example permission text']}
  const output = renderNotices([pkg, {...pkg, name:'another'}])
  assert.match(output, /example 1\.2\.3 \(MIT\) \[1\]/)
  assert.match(output, /another 1\.2\.3 \(MIT\) \[1\]/)
  assert.ok(output.includes(pkg.source))
  assert.ok(!output.includes('private-builder'))
  assert.equal(output.split('Example permission text').length, 2)
  assert.throws(() => renderNotices([{...pkg, notices:[]}]), /Missing license/)
  assert.throws(() => renderNotices([{...pkg, license:null}]), /Missing license/)
})
