import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { checkBundle, rustFlags } from '../scripts/build-app.mjs'

test('the build keeps existing compiler flags and remaps whole paths with spaces', () => {
  const home = resolve('/test/builder')
  const project = join(home,'my projects','skillmallow')
  const flags = rustFlags({ RUSTFLAGS: '-C opt-level=s' }, home, project, 'darwin')
  assert.deepEqual(flags.split('\u001f'), ['-C', 'opt-level=s',
    '--remap-path-prefix=' + home + '=/builder',
    '--remap-path-prefix=' + project + '=/skillmallow', '-C', 'link-arg=-Wl,-S'])
  assert.ok(rustFlags({ CARGO_ENCODED_RUSTFLAGS: '--cfg=sample' }, home, project, 'darwin').startsWith('--cfg=sample\u001f'))
})

test('the local path check covers nested resources and binaries without printing private paths', t => {
  const folder = mkdtempSync(join(tmpdir(), 'skillmallow-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const contents = join(folder, 'Contents')
  mkdirSync(contents)
  const path = join(contents, 'example')
  const prefix = '/test/private-user/'
  writeFileSync(path, '/builder/.cargo/src')
  checkBundle(folder, [prefix])
  for (const encoding of ['utf8', 'utf16le']) {
    writeFileSync(path, Buffer.from('prefix\0' + prefix + 'src', encoding))
    assert.throws(() => checkBundle(folder, [prefix]),
      err => err.message.includes('Do not distribute') && !err.message.includes(prefix))
  }
})

test('Windows installer may patch only the Tauri NSIS type marker',async()=>{
  const {verifyWindows}=await import('../scripts/verify-windows.mjs')
  const binary=type=>Buffer.from('MZ--__TAURI_BUNDLE_TYPE_VAR_'+type+'--payload')
  assert.match(verifyWindows(binary('UNK'),binary('NSS')),/NSIS/)
  assert.match(verifyWindows(binary('UNK'),binary('UNK')),/Identical/)
  assert.throws(()=>verifyWindows(binary('UNK'),binary('MSI')))
  const changed=binary('NSS')
  changed[1]=0
  assert.throws(()=>verifyWindows(binary('UNK'),changed))
})
