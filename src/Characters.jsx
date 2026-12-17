import React from 'react'
import Magnet from './react-bits/Magnet'
import { agents } from './inventory.mjs'

// Each character has its own outline, catchlights and expression. Views are
// cropped by the edge of the shelf, leaving room to bounce when selected.
const cast = {
  codex: {
    colors: ['#c6f2ff', '#74ceff', '#5094e9'],
    contour: 'M11 135 C-2 108 9 76 24 62 C34 52 35 27 51 18 Q78 2 105 20 C120 31 121 44 135 56 Q164 81 151 131Z',
    gleam: 'M40 49 Q48 22 73 22 M86 22 l2 1',
    tilt: -8, x: 82, y: 73, eye: 21
  },
  claude: {
    colors: ['#ffcc9d', '#ff8b6c', '#ef5644'],
    contour: 'M17 138 Q-7 114 13 92 C-5 83 -2 53 20 49 C11 26 40 11 55 23 C62 1 99 -1 106 23 C124 11 151 30 140 51 C163 57 166 82 148 94 Q168 124 141 141Z',
    gleam: 'M27 41 Q28 28 42 30 M64 23 Q74 11 88 16',
    tilt: 8, x: 82, y: 71, eye: 18
  },
  antigravity: {
    colors: ['#eddaff', '#c49aff', '#9254e5'],
    contour: 'M8 136 C-1 115 12 95 16 77 C19 58 16 14 31 10 Q43 4 65 28 Q87 22 109 29 Q128 6 139 15 C148 22 140 58 145 77 Q163 123 149 137Z',
    gleam: 'M26 54 Q25 28 33 21 M52 44 Q69 34 88 36 M99 38 l2 .4',
    tilt: -4, x: 80, y: 80, eye: 21
  },
  openbot: {
    colors: ['#ceffda', '#69e4b6', '#2fb495'],
    contour: 'M10 132 Q0 114 5 77 C10 41 37 33 72 31 Q135 26 150 68 Q162 96 149 133Z',
    gleam: 'M17 78 Q21 52 46 48 M55 46 l4 -1',
    tilt: 9, x: 79, y: 81, eye: 19
  }
}

function Face({ id, spec }) {
  const { x, y, tilt, eye } = spec
  return <g transform={`translate(${x} ${y}) rotate(${tilt})`} fill="#2d124a">
    <g className="ss-eyes">{[-eye, eye].map(dx =>
      id === 'openbot' && dx > 0
        ? <path key={dx} d="M13 1 Q20 -9 27 0" fill="none" stroke="#291445" strokeWidth="4" strokeLinecap="round"/>
        : <g key={dx}>
          <ellipse cx={dx} cy="0" rx="6.7" ry="10.6"/>
          <circle cx={dx-1.7} cy="-3.8" r="2.35" fill="#fff"/>
        </g>)}</g>
    <g opacity=".76" fill={id==='claude'?'#fa5257':'#ff8bb0'}>
      <ellipse cx={-eye-9} cy="12" rx="8.5" ry="4.2"/><ellipse cx={eye+9} cy="12" rx="8.5" ry="4.2"/>
    </g>
    {id==='claude' ?
      <><path d="M-8 6 Q-9 20 0 20 Q9 20 8 6Z"/><path d="M-5 16Q0 11 5 16Q1 22 -5 16" fill="#ff899b"/></> :
      <path d={id==='antigravity'?'M-10 6 Q-5 15 0 7 Q5 15 10 6':'M-7 6 Q0 15 7 6'} fill="none" stroke="#2d124a" strokeWidth="3.6" strokeLinecap="round"/>}
  </g>
}

export function Character({ id }) {
  const s=cast[id]
  const grad='ss-jelly-'+id
  return <svg className="ss-character" viewBox="0 0 160 146" aria-hidden="true">
    <defs><radialGradient id={grad} cx=".37" cy=".12" r=".94">
      <stop stopColor={s.colors[0]}/><stop offset=".52" stopColor={s.colors[1]}/><stop offset="1" stopColor={s.colors[2]}/>
    </radialGradient></defs>
    {id==='openbot'&&<g><path d="M84 38 Q93 17 105 16" stroke="#246655" strokeWidth="4" fill="none"/>
      <circle cx="106" cy="14" r="10" fill={`url(#${grad})`}/><circle cx="103" cy="11" r="3" fill="#ebfff0"/></g>}
    <path d={s.contour} fill={`url(#${grad})`}/>
    <path d={s.gleam} stroke="white" strokeWidth="6" strokeLinecap="round" opacity=".67" fill="none"/>
    {id==='antigravity'&&<path d="M117 40 L124 48 L134 47 Q138 47 135 52 L130 58 L132 68 L121 64 L113 69 L113 58 L105 52 L115 50Z" fill="#ffdf5e" stroke="#ffef9d" strokeWidth="1.6"/>}
    <Face id={id} spec={s}/>
  </svg>
}

export default function Characters({ active, choose, reduced }) {
  return <div className="ss-cast" role="group" aria-label="Choose an agent">
    <svg viewBox="0 0 480 172" className="ss-doodles" aria-hidden="true" fill="#fff9dc">
      <path d="M37 29Q39 46 55 48Q39 51 37 67Q35 51 19 48Q35 46 37 29 M56 20Q58 29 65 30Q58 32 56 40Q54 32 47 30Q55 29 56 20 M434 12Q435 28 450 30Q435 32 434 48Q431 31 418 30Q432 28 434 12"/>
      <path d="M137 28l-7 -13m20 9 1 -16m10 19 9 -10 M456 67l9 -11m-5 21 13 -3" fill="none" stroke="#3b1756" strokeWidth="4.5" strokeLinecap="round"/>
    </svg>
    {Object.entries(agents).map(([id, label])=>
      <Magnet key={id} wrapperClassName={`ss-friend ss-${id}`} padding={14} magnetStrength={8} maxOffset={5} tilt={5} disabled={reduced}>
        <button type="button" aria-label={`Show ${label} skills`} aria-pressed={active===id} onClick={()=>choose(id)}>
          <Character id={id}/>
        </button>
      </Magnet>)}
  </div>
}
