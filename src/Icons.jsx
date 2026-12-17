import React from 'react'

const lines = {
  external: <path d="M14 4h6v6m0-6L10 14M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>,
  store: <><path d="M4 11v9h16v-9M9 20v-6h6v6M5 3h14l3 6a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0z"/><path d="m7 9 1-6m4 6V3m5 6-1-6"/></>,
  trend: <path d="m3 17 6-6 4 4 8-9m-7 0h7v7"/>,
  document: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></>,
  folder: <path d="M3 8V6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Zm0 2h18"/>,
  drive: <><path d="m3 12 2.7-7.2A2 2 0 0 1 7.6 3.5h8.8a2 2 0 0 1 1.9 1.3L21 12"/><rect x="2.5" y="11" width="19" height="9" rx="3"/><path d="M6.5 15.5h.1m3 0h.1m5 0h3"/></>,
  descending: <path d="M4 6h11M4 11h8M4 16h5M18 6v13m-3.5-3.5L18 19l3.5-3.5"/>,
  fork: <><circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="12" cy="19" r="2.5"/><path d="M6 7.5v2A2.5 2.5 0 0 0 8.5 12h7a2.5 2.5 0 0 0 2.5-2.5v-2M12 12v4.5"/></>,
  unlink: <path d="M9 16l-2 2a4 4 0 0 1-6-5l4-4m10-1 2-2a4 4 0 0 1 6 5l-4 4M4 3l17 18M8 2v2m8 16v2"/> ,
  checklist: <><rect x="3" y="3" width="18" height="18" rx="5"/><path d="m7 12 3 3 7-7"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/></>,
  search: <><circle cx="10.6" cy="10.6" r="7.4"/><path d="m16 16 5 5"/></>,
  star: <path d="M11 3Q12 1 13 3L15.45 8l5.35.75q2.1.4.6 2l-3.9 3.8.95 5.3q.4 2-1.55 1L12 18.25l-4.9 2.6q-1.95 1-1.55-1l.95-5.3-3.9-3.8q-1.5-1.6.6-2L8.55 8Z"/>,
  refresh: <><path d="M20 5v5h-5M4 19v-5h5"/><path d="M4.8 8.2a8 8 0 0 1 15 1.5M19.2 15.8a8 8 0 0 1-15-1.5"/></>,
  grid: <>{[4,14].flatMap(x=>[4,14].map(y=><rect key={x*100+y} x={x} y={y} width="6" height="6" rx="1.3"/>))}</>,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5"/>,
  filter: <><path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></>,
  tick: <path d="m4 12 5 5L20 6"/>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  arrow: <path d="M19 12H5m6-6-6 6 6 6"/>,
  more: <path d="m7 10 5 5 5-5"/>,
  right: <path d="m10 6 6 6-6 6"/>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16q-2 0-2-2V6q0-3 3-3h8q2 0 2 2"/></>,
}
export function Icon({ name, size=18, filled=false, ...props }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={filled?'currentColor':'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{lines[name]}</svg>
}

const marks={
  codex: <><path fill="#499ae8" d="M4 19C-1 18-1 10 3 8Q4 1 12 2Q19 1 21 8C26 12 23 20 18 20L6 21Z"/><path stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="m7 9 3 3-3 3m6 0h4"/></>,
  claude: <g stroke="#e7613b" strokeWidth="2.4" strokeLinecap="round">{Array.from({length:12},(_,i)=><path key={i} d={i%2?'M12 12V2':'M12 12V3'} transform={`rotate(${i*30+7} 12 12)`}/>)}</g>,
  antigravity: <><path d="M2 19Q7 15 10 6" stroke="#537ae9" strokeWidth="4" strokeLinecap="round"/><path d="M10 6Q12 1 14 6" stroke="#e66054" strokeWidth="4" strokeLinecap="round"/><path d="M14 6Q17 15 22 19" stroke="#35ae84" strokeWidth="4" strokeLinecap="round"/><path d="m12 4 1 .4" stroke="#ffbe3c" strokeWidth="3" strokeLinecap="round"/></>,
  openbot: <><path d="M12 7V4" stroke="#20846e" strokeWidth="2.3"/><circle cx="12" cy="3" r="2" fill="#20846e"/><rect x="1" y="7" width="22" height="14" rx="6" fill="#279e84"/><path d="M8 13v2m8-2v2" stroke="white" strokeWidth="2.5" strokeLinecap="round"/></>
}
export function Mark({ id, size=20 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none">{marks[id]}</svg>
}

// Small illustrations are picked by the skill's name, never by its provider.
const art = {
  web: ['#d9efff','#8cccff','#385593',<><circle cx="24" cy="24" r="15"/><ellipse cx="24" cy="24" rx="7" ry="15" fill="none"/><path d="M9 24H39M12 16Q24 22 36 16M12 32Q24 26 36 32" fill="none"/></>],
  graph: ['#eae1ff','#b69aff','#57328c',<><path fill="none" d="m13 33 10-20 12 16Z"/><circle cx="23" cy="13" r="6"/><circle cx="13" cy="33" r="6" fill="#fffdf8"/><circle cx="35" cy="29" r="6"/></>],
  docs: ['#d3f5e9','#72dfbc','#176b5a',<><path d="M9 11Q13 9 24 14Q33 9 39 11V35Q34 33 24 38Q15 33 9 35Z"/><path fill="none" d="M24 14V38m-10-20 5 1m-5 5 5 1m10-6 5-1m-5 7 5-1"/></>],
  code: ['#ffdfd3','#ff9d79','#9a3d27',<><rect x="7" y="10" width="34" height="28" rx="6"/><path d="M8 18H40m-27-4h.1m4 .1h.1M15 23l5 4-5 4m10 0h7" fill="none"/></>],
  magic: ['#fce1f1','#fe99c9','#9f3872',<><path d="m10 33 19-19 5 5-19 19q-4 3-6-1Q8 35 10 33"/><path d="m24 19 5 5"/><path d="M14 7q0 7 6 7-6 1-6 7-1-7-7-7 7 0 7-7m21 18q0 7 6 7-6 0-6 7-1-7-7-7 7 0 7-7" fill="#fef9e0"/></>],
  pen: ['#fff0be','#ffcc5c','#854b21',<><path d="m10 30 21-21q2-2 5 1l3 3q2 2 0 5L18 39l-10 1Z"/><path d="m10 30 8 9m9-26 8 9M14 34l17-17M10 36l2 3"/></>],
  find: ['#ffedbc','#ffc962','#855323',<><path d="m28 33 8 8q2 1 4-1t1-4l-8-8"/><circle cx="21" cy="21" r="14"/><path d="M13 20q1-6 7-7" stroke="white" strokeWidth="3" fill="none"/></>],
  app: ['#e8dfff','#bc9aff','#57328c',<><rect x="8" y="8" width="32" height="32" rx="9"/><path d="M19 31l9-15M20 16l9 15M15 27h18" strokeWidth="3" fill="none"/></>],
  folder: ['#ffedc2','#ffd266','#825127',<><path d="M7 15q0-5 5-5h8l5 5h11q5 0 5 5v13q0 5-5 5H12q-5 0-5-5Z"/><path d="M7 21h34" fill="none"/></>]
}
function category(name){
  const s=name.toLowerCase()
  for(const [pattern,key] of [[/reach|browser|web|obscura|search|github/,'web'],[/graph|swarm|team/,'graph'],[/design|logo|theme|image/,'app'],[/rust|code|build|mcp|dev|audit|plugin/,'code'],[/find|check|review|verify/,'find'],[/doc|guide|report|data|readme|book/,'docs'],[/writ|prompt|template|brag/,'pen'],[/creat|skill|agent|generat/,'magic']]) if(pattern.test(s)) return key
  return 'folder'
}
export function Artwork({name}){
  const [bg,fill,stroke,graphic]=art[category(name)]
  return <span className="ss-art" style={{backgroundColor:bg}}>
    <svg aria-hidden="true" viewBox="0 0 48 48" width="38" height="38" fill={fill} stroke={stroke} strokeWidth="2.35" strokeLinejoin="round" strokeLinecap="round">{graphic}</svg>
  </span>
}
