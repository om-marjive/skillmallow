import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Tauri's bundler can patch the type tag when wrapping a raw executable in NSIS.
// All other bytes must match, including the embedded UI and the executable headers.
export function verifyWindows(raw, installed) {
  if(raw.equals(installed))return 'Identical executable'
  const marker='__TAURI_BUNDLE_TYPE_VAR_UNK'
  const offset=raw.indexOf(marker)
  if(offset>=0 && raw.lastIndexOf(marker)===offset) {
    const nsis=Buffer.from(raw)
    nsis.write('__TAURI_BUNDLE_TYPE_VAR_NSS',offset,'ascii')
    if(nsis.equals(installed))return 'Verified NSIS bundle type marker and all remaining bytes'
  }
  throw new Error('Unexpected changes in the installed executable')
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  console.log(verifyWindows(readFileSync(process.argv[2]),readFileSync(process.argv[3])))
}
