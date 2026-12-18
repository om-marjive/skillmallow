// Use the installed, locked dependencies. Never put the raw Cargo metadata
// (which contains local paths) in the application.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trim()

export function rustLibraries({ packages, resolve }) {
  const nodes = new Map(resolve.nodes.map(node => [node.id, node]))
  const seen = new Set([resolve.root])
  for (const id of seen) {
    for (const edge of nodes.get(id).deps) {
      if (edge.dep_kinds.some(dep => dep.kind === null)) seen.add(edge.pkg)
    }
  }
  seen.delete(resolve.root)
  return packages.filter(pkg => seen.has(pkg.id))
}

function noticesIn(dir) {
  return readdirSync(dir, {withFileTypes:true})
    .filter(f => f.isFile() && /^(licen[cs]e|copying|copyright|notice|unlicense)([._-]|$)/i.test(f.name))
    .map(f => f.name).sort().map(name => read(join(dir, name))).filter(Boolean)
}

export function renderNotices(libraries) {
  const texts = new Map()
  const index = libraries.map(({name, version, license, source, notices}) => {
    if (!license || !notices.length) throw new Error('Missing license or notices for ' + name)
    const references = notices.map(text => {
      if (!texts.has(text)) texts.set(text, texts.size + 1)
      return '[' + texts.get(text) + ']'
    })
    return name + ' ' + version + ' (' + license + ') ' + references.join(' ') + '\n' + source
  })
  return [
    'Third-party software',
    'The links below provide the source for the listed versions. Dependencies covered by the Mozilla Public License 2.0 are unmodified and available under that license from their source links.',
    ...index,
    ...Array.from(texts, ([text, id]) => '[' + id + ']\n' + text)
  ].join('\n\n') + '\n'
}

export function buildNotices(root, target) {
  const run = (cmd, args) => execFileSync(cmd, args, {cwd:root, encoding:'utf8', maxBuffer:32*1024*1024})
  const host = target || run('rustc', ['-vV']).match(/^host: (\S+)/m)[1]
  const packages = rustLibraries(JSON.parse(run('cargo', [
    'metadata', '--locked', '--manifest-path', 'src-tauri/Cargo.toml',
    '--format-version', '1', '--filter-platform', host, '--features', 'custom-protocol'
  ])))
  const crateFiles = pkg => noticesIn(dirname(pkg.manifest_path))
  const rust = packages.map(pkg => {
    if (pkg.source !== 'registry+https://github.com/rust-lang/crates.io-index') {
      throw new Error('Review the source of ' + pkg.name)
    }
    let notices = crateFiles(pkg)
    // These workspace crates omit the common license file from their archive.
    if (!notices.length && pkg.repository === 'https://github.com/wravery/webview2-rs' && pkg.license === 'MIT') {
      notices = [read(join(root,'scripts/licenses/webview2-rs.txt'))]
    }
    if (!notices.length && pkg.name === 'tiktoken-rs' && pkg.license === 'MIT') {
      notices = ['tiktoken-rs','tiktoken'].map(name => read(join(root,'scripts/licenses',name+'.txt')))
    }
    if (!notices.length && pkg.name === 'alloc-stdlib') {
      notices = crateFiles(packages.find(p => p.name === 'alloc-no-stdlib'))
    }
    if (!notices.length && pkg.name === 'selectors' && pkg.license === 'MPL-2.0') {
      notices = crateFiles(packages.find(p => p.name === 'cssparser'))
    }
    if (!notices.length && pkg.repository === 'https://github.com/madsmtm/objc2' && pkg.license.includes('MIT')) {
      const permission = read(join(root, 'LICENSE')).split('\n\n').slice(2).join('\n\n')
      notices = ['objc2 contributors · MIT License\nhttps://github.com/madsmtm/objc2/blob/d7d2fa23ceaa5e6096c923b081040e5d81b3b9df/LICENSE.md\n\n' + permission]
    }
    return {...pkg, notices, source:'https://crates.io/api/v1/crates/' + pkg.name + '/' + pkg.version + '/download'}
  })
  const lock = JSON.parse(read(join(root, 'package-lock.json')))
  const frontend = Object.entries(lock.packages).filter(([path, pkg]) => path && !pkg.dev).map(([path, pkg]) => {
    const dir = join(root, path)
    const {name, version, license} = JSON.parse(read(join(dir, 'package.json')))
    if (version !== pkg.version) throw new Error('Run npm ci before packaging ' + name)
    return {name, version, license, notices:noticesIn(dir), source:'https://www.npmjs.com/package/' + name + '/v/' + version}
  })
  return renderNotices([...rust, ...frontend])
}
