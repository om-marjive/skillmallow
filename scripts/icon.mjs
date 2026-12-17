import { Resvg } from '@resvg/resvg-js'
import { readFileSync,writeFileSync } from 'node:fs'
const svg = readFileSync(new URL('./icon.svg',import.meta.url))
writeFileSync(new URL('../src-tauri/icons/icon.png',import.meta.url),new Resvg(svg).render().asPng())
