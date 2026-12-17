// Render once for each Finder scale. Finder draws the draggable icons and labels.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { Character } from '../../src/Characters.jsx'

const folder = 'src-tauri/gen/installer/'
// On current macOS, Finder can reserve 32 pt for the title and another
// 56 pt for the optional path and status bars. Keep faces above that edge.
const width = 700, height = 554
const ink = '#351454'
const left = 178, right = width-left, centerY = 211
const layout = {
  window_rect: [[160, 120], [width, height]],
  icon_size: 112, text_size: 14,
  icon_locations: { 'SkillMallow.app': [left, centerY], Applications: [right, centerY] }
}

// resvg reads SFNT fonts. Unpack the app's existing WOFF without downloading
// fonts or relying on a locally installed copy of Bagel Fat One.
function unpackFont(woff) {
  if (woff.toString('ascii', 0, 4) !== 'wOFF') throw new Error('Expected a WOFF font')
  const count = woff.readUInt16BE(12)
  const sfnt = Buffer.alloc(woff.readUInt32BE(16))
  woff.copy(sfnt, 0, 4, 8)
  const power = Math.floor(Math.log2(count))
  const header = [count, 16 << power, power, 16 * count - (16 << power)]
  header.forEach((n, i) => sfnt.writeUInt16BE(n, 4 + 2*i))
  let offset = 12 + count*16
  for (let i=0; i<count; i++) {
    const entry = 44 + 20*i, dest = 12 + 16*i
    const start = woff.readUInt32BE(entry+4)
    const size = woff.readUInt32BE(entry+8)
    const length = woff.readUInt32BE(entry+12)
    const bytes = woff.subarray(start, start+size)
    woff.copy(sfnt, dest, entry, entry+4)
    woff.copy(sfnt, dest+4, entry+16, entry+20)
    sfnt.writeUInt32BE(offset, dest+8)
    sfnt.writeUInt32BE(length, dest+12)
    const table = size < length ? inflateSync(bytes) : bytes
    table.copy(sfnt, offset)
    offset += (length+3) & ~3
  }
  return sfnt
}

function Friend({id, x, y, size, tilt}) {
  return <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size/160}) translate(-80 -73)`}>
    <svg width="160" height="146"><Character id={id}/></svg>
  </g>
}

function Art() {
  return <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
    <defs>
      <radialGradient id="sky" cx=".5" cy=".38" r=".69">
        <stop stopColor="#fff2b2"/><stop offset=".64" stopColor="#ffdb69"/><stop offset="1" stopColor="#ffbf39"/>
      </radialGradient>
      <linearGradient id="halo" x2="0" y2="1">
        <stop stopColor="#fffdf0" stopOpacity=".87"/><stop offset="1" stopColor="#fff8da" stopOpacity=".25"/>
      </linearGradient>
      <path id="spark" d="M0 -17 Q2 -2 14 0 Q2 2 0 17 Q-2 2 -14 0 Q-2 -2 0 -17" fill="#fffdf0"/>
    </defs>
    <rect width={width} height={height} fill="url(#sky)"/>
    <path fill="#fff3bc" opacity=".64" d="M0 315Q40 307 69 341Q119 323 145 364Q174 355 210 375L500 394Q531 330 593 350Q615 307 665 314Q679 288 700 286V554H0Z"/>
    <g textAnchor="middle" fontFamily="Bagel Fat One" fontSize="57" letterSpacing="-1.25">
      <text x="350" y="82" fill="#fff7cb">SkillMallow</text>
      <text x="350" y="79" fill={ink}>SkillMallow</text>
    </g>
    <text x="350" y="113" textAnchor="middle" fontFamily="Avenir Next" fontSize="17" fontWeight="600" fill={ink}>
      Drag SkillMallow into Applications
    </text>
    {[left,right].map(x=><circle key={x} cx={x} cy={centerY} r="64" fill="url(#halo)" stroke="#fff5c4" strokeWidth="1.5"/>)}
    <g stroke={ink} fill="none" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M278 219C325 244 364 193 343 187C316 179 327 247 421 205"/>
      <path d="M400 198 Q406 201 423 204 Q414 214 412 225"/>
    </g>
    <g stroke={ink} strokeWidth="4.5" strokeLinecap="round" fill="none">
      <path d="M225 328l-9 -12m23 5 -3 -14m17 15 4 -10M508 348l3 -11m10 17 10 -9"/>
    </g>
    <g>
      {[[93,68,1.1],[114,49,.48],[582,70,.67],[607,50,1.25],[52,218,.74],[649,242,.94],
        [307,280,.58],[391,162,.48],[429,304,.91],[127,320,.63],[577,308,.58]].map(([x,y,s])=>
        <use key={x} href="#spark" transform={`translate(${x} ${y}) scale(${s})`}/>)}
    </g>
    <Friend id="codex" x={131} y={406} size={178} tilt={-10}/>
    <Friend id="openbot" x={574} y={400} size={182} tilt={9}/>
    <Friend id="claude" x={270} y={409} size={177} tilt={4}/>
    <Friend id="antigravity" x={426} y={405} size={191} tilt={-3}/>
    <path fill="#fff9e9" d="M0 396Q42 385 73 437Q118 423 157 459Q187 437 222 453Q274 443 298 460Q326 444 362 459Q411 435 454 457Q494 435 536 454Q567 436 595 450Q610 425 645 430Q668 397 700 399V554H0Z"/>
    <g fill="#ffc64e">
      {[[95,477,0.63],[113,487,0.31],[342,490,0.49],[360,481,0.75],[597,478,0.47],[614,486,0.35]].map(([x,y,s])=>
        <path key={x} transform={`translate(${x} ${y}) scale(${s})`} d="M0 -17 Q2 -2 14 0 Q2 2 0 17 Q-2 2 -14 0 Q-2 -2 0 -17"/>)}
    </g>
  </svg>
}

const fontPath = folder + 'title.ttf'
writeFileSync(fontPath, unpackFont(readFileSync('node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff')))
const source = renderToStaticMarkup(<Art/>)
for (const scale of [1, 2]) {
  const image = new Resvg(source, {
    font:{loadSystemFonts:false, fontFiles:[fontPath, '/System/Library/Fonts/Avenir Next.ttc']},
    fitTo:{mode:'zoom', value:scale}
  }).render()
  writeFileSync(folder + (scale === 1 ? 'sky.png' : 'sky@2x.png'), image.asPng())
}
writeFileSync(folder + 'layout.json', JSON.stringify(layout))
