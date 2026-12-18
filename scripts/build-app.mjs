// Keep Rust file!() diagnostics usable without embedding the builder's home.
// Cargo's encoded form keeps paths containing whitespace in a single argument.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildNotices } from './notices.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const separator = '\u001f'

export function rustFlags(env, home, project, platform=process.platform) {
  const existing = env.CARGO_ENCODED_RUSTFLAGS ??
    (env.RUSTFLAGS || '').split(/\s+/).filter(Boolean).join(separator)
  const flags = [existing]
  // Rust uses the last matching prefix, so the repo-specific rule goes last.
  for (const [from, to] of [[home, '/builder'], [project, '/skillmallow']]) {
    flags.push('--remap-path-prefix=' + resolve(from) + '=' + to)
  }
  // Apple's linker can also embed absolute paths to precompiled Rust archives.
  // Omit that debug map before signing instead of modifying the signed app.
  if(platform==='darwin')flags.push('-C', 'link-arg=-Wl,-S')
  return flags.filter(Boolean).join(separator)
}

export function checkBundle(folder, prefixes) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) {
      checkBundle(path, prefixes)
    } else if (entry.isFile()) {
      const bytes = readFileSync(path)
      if (prefixes.some(prefix => bytes.includes(prefix) || bytes.includes(Buffer.from(prefix, 'utf16le')))) {
        throw new Error('Local build path detected in the app bundle. Do not distribute this build.')
      }
    } else {
      throw new Error('Unexpected bundle entry. Review this build before distribution.')
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = { ...process.env, CARGO_PROFILE_RELEASE_STRIP: 'none',
    CARGO_ENCODED_RUSTFLAGS: rustFlags(process.env, homedir(), root) }
  // This is a local build. Never trigger a notarization upload from inherited credentials.
  for (const name of Object.keys(env)) {
    if (name.startsWith('APPLE_')) delete env[name]
  }
  const config = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'))
  const noticeFile = 'gen/Third-Party-Notices.txt'
  const notices = buildNotices(root)
  mkdirSync(join(root, 'src-tauri/gen'), {recursive:true})
  writeFileSync(join(root, 'src-tauri', noticeFile), notices)
  const resources = [...config.bundle.resources, noticeFile]
  const win=process.platform==='win32'
  const build = spawnSync(process.execPath, [join(root,'node_modules/@tauri-apps/cli/tauri.js'),'build', '--bundles', win?'nsis':'app', '--config',
    JSON.stringify({bundle:{resources}})], { cwd: root, env, stdio: 'inherit' })
  if (build.error) throw build.error
  if (build.status !== 0) process.exit(build.status || 1)
  const target = resolve(root, env.CARGO_TARGET_DIR || 'src-tauri/target')
  if(win){
    const setup=join(target,'release/bundle/nsis')
    const prefixes=[homedir()+'\\', resolve(root)+'\\']
    checkBundle(setup,prefixes)
    const binary=readFileSync(join(target,'release/skillmallow.exe'))
    if(prefixes.some(p=>binary.includes(p)||binary.includes(Buffer.from(p,'utf16le'))))
      throw new Error('Local path found in Windows build.')
    console.log('Checked Windows executable and installer for local paths.')
    process.exit(0)
  }
  const bundle = join(target, 'release/bundle/macos', config.productName + '.app')
  try {
    checkBundle(bundle, [homedir() + '/', root, '/var/folders/'])
    const resources = join(bundle, 'Contents/Resources')
    if (readFileSync(join(resources, noticeFile), 'utf8') !== notices ||
        !readFileSync(join(resources, '_up_/LICENSE')).equals(readFileSync(join(root, 'LICENSE')))) {
      throw new Error('License notices in the Mac bundle do not match the build.')
    }
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  const signature = spawnSync('/usr/bin/codesign', ['--verify', '--strict', bundle], { stdio: 'inherit' })
  if (signature.status !== 0) process.exit(1)
  console.log('App bundle checked for local home, project and temporary build paths.')
}
