// Keep Rust file!() diagnostics usable without embedding the builder's home.
// Cargo's encoded form keeps paths containing whitespace in a single argument.
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const separator = '\u001f'

export function rustFlags(env, home, project) {
  const existing = env.CARGO_ENCODED_RUSTFLAGS ??
    (env.RUSTFLAGS || '').split(/\s+/).filter(Boolean).join(separator)
  const flags = [existing]
  // Rust uses the last matching prefix, so the repo-specific rule goes last.
  for (const [from, to] of [[home, '/builder'], [project, '/skill-shelf']]) {
    flags.push('--remap-path-prefix=' + resolve(from) + '=' + to)
  }
  // Apple's linker can also embed absolute paths to precompiled Rust archives.
  // Omit that debug map before signing instead of modifying the signed app.
  flags.push('-C', 'link-arg=-Wl,-S')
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
  const build = spawnSync('tauri', ['build', '--bundles', 'app'], { cwd: root, env, stdio: 'inherit' })
  if (build.error) throw build.error
  if (build.status !== 0) process.exit(build.status || 1)
  const target = resolve(root, env.CARGO_TARGET_DIR || 'src-tauri/target')
  const bundle = join(target, 'release/bundle/macos/Skill Shelf.app')
  try {
    checkBundle(bundle, [homedir() + '/', root, '/var/folders/'])
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
  const signature = spawnSync('/usr/bin/codesign', ['--verify', '--strict', bundle], { stdio: 'inherit' })
  if (signature.status !== 0) process.exit(1)
  console.log('App bundle checked for local home, project and temporary build paths.')
}
