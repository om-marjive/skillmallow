// Public rankings are the only data in this cache. Treat persisted rows as
// untrusted and reconstruct HTTPS clone links exclusively from safe tokens.
const cacheKey=ranking=>'ss-market-v1-'+ranking
const maxAge=15*60*1000

function validSource(source) {
  return typeof source==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[a-z0-9_.-]{1,100}$/i.test(source)&&
    !/\/\.{0,2}(?:\.git)?$/i.test(source)
}

function valid(row) {
  return validSource(row?.source)&&typeof row.slug==='string'&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(row.slug)&&
    Number.isSafeInteger(row.rank)&&row.rank>0&&row.rank<=1000&&
    Number.isSafeInteger(row.installs)&&row.installs>=0&&
    (row.stars==null||(Number.isSafeInteger(row.stars)&&row.stars>=0))
}

function snapshot(value,ranking) {
  if(!Number.isSafeInteger(value?.time)||value.time<=0||value.time>Date.now()||
     !Array.isArray(value.rows)||value.rows.length>1000||!value.rows.every(valid))return null
  const board={time:value.time,rows:value.rows.map(({rank,source,slug,installs,stars})=>
    stars===undefined?{rank,source,slug,installs}:{rank,source,slug,installs,stars})}
  const apps=ranking.startsWith('apps-')
  if(!apps&&ranking!=='catalog')return board.rows.length?board:null
  if(!apps&&(typeof value.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value.date)))return null
  if(!Array.isArray(value.repos)||!value.repos.length||value.repos.length>3000||
    !value.repos.every(r=>validSource(r?.source)&&
      Number.isSafeInteger(r.stars)&&r.stars>=0&&(r.gain==null||Number.isSafeInteger(r.gain))&&
      typeof r.description==='string'&&r.description.length<=720&&typeof r.estimated==='boolean'))return null
  if(apps&&(value.period!==ranking.slice(5)||value.rows.length||
    value.repos.some(r=>value.period==='global'?r.gain!=null:!(r.gain>0))))return null
  const repos=value.repos.map(({source,stars,gain,estimated,description})=>({source,stars,gain,estimated,description}))
  return apps?{...board,repos,period:value.period}:{...board,repos,date:value.date}
}

export function cachedBoard(ranking) {
  try {return snapshot(JSON.parse(localStorage.getItem(cacheKey(ranking))),ranking)} catch {return null}
}

export function fresh(board) {
  // A pre-star cache remains readable offline but needs a refresh on upgrade.
  return !!board&&(!!board.repos||board.rows?.some(row=>row.stars!=null))&&Date.now()-board.time<maxAge
}

export async function loadBoard(ranking,fetchBoard) {
  const data=await fetchBoard(ranking)
  const payload=ranking.startsWith('apps-')?{rows:[],repos:data,period:ranking.slice(5)}:ranking==='catalog'?data:{rows:data}
  const board=snapshot({...payload,time:Date.now()},ranking)
  if(!board)throw new Error('The ranking data is unavailable.')
  if(!board.repos&&!board.rows.some(row=>row.stars!=null)&&cachedBoard(ranking)?.rows.some(row=>row.stars!=null))
    throw 'GitHub star counts are unavailable. Try again later.'
  try {localStorage.setItem(cacheKey(ranking),JSON.stringify(board))} catch {}
  return board
}

export function repoUrl(row) {
  if(!validSource(row?.source)||('slug' in row&&!valid(row)))return null
  return 'https://github.com/'+row.source.replace(/\.git$/i,'')
}

export function cloneUrl(row) {
  const page=repoUrl(row)
  return page?page+'.git':null
}

export function installedKeys(items) {
  const keys=new Set()
  for(const item of items)for(const loc of item.locations) {
    const repo=/^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([^/]+\/[^/]+)/i.exec(loc.origin?.url||'')
    if(repo) {
      const prefix=repo[1].replace(/\.git$/i,'').toLowerCase()+'/'
      keys.add(prefix+loc.name.trim().toLowerCase())
      const folder=loc.path?.split(/[\\/]/).at(-2)
      if(folder)keys.add(prefix+folder.toLowerCase())
    }
  }
  return keys
}

// Group the entire feed before ranking, filtering or paging. The first skill
// in each repository is its best skills.sh result, even during a search.
export function groupBoard(rows) {
  const repos=new Map()
  for(const row of [...rows].sort((a,b)=>a.rank-b.rank)) {
    const key=row.source.toLowerCase()
    if(!repos.has(key))repos.set(key,{key,source:row.source,stars:null,skills:[]})
    const repo=repos.get(key)
    repo.stars??=row.stars??null
    repo.skills.push(row)
  }
  return [...repos.values()]
}

export function rankBoard(repos,byStars) {
  // Stable sort retains install order for ties. Unknown counts trail zeroes.
  const ordered=byStars?[...repos].sort((a,b)=>(b.stars??-1)-(a.stars??-1)):repos
  return ordered.map((repo,i)=>({...repo,rank:byStars&&repo.stars==null?null:i+1}))
}

// The two long-range views share one dated catalog. Rank before searching.
export function catalogRanking(board,period) {
  const groups=groupBoard(board.rows)
  const byRepo=new Map(groups.map(group=>[group.key,group.skills]))
  const merged=new Map()
  for(const entry of board.repos) {
    const key=entry.source.toLowerCase()
    if(!merged.has(key))merged.set(key,{...entry,key,skills:byRepo.get(key)||[]})
  }
  const repos=[...merged.values()]
  if(period==='global')return rankBoard(repos,true).slice(0,30)
  return repos.filter(r=>r.gain>0).sort((a,b)=>b.gain-a.gain||b.stars-a.stars)
    .map((repo,i)=>({...repo,rank:i+1}))
}

export function searchBoard(repos,query) {
  const words=query.trim().toLowerCase().split(/\s+/)
  return repos.flatMap(repo=>{
    const text=(cloneUrl(repo)+' '+(repo.description||'')).toLowerCase()
    const terms=words.filter(word=>!text.includes(word))
    const matches=terms.length?repo.skills.filter(row=>{
      const slug=row.slug.toLowerCase()
      return terms.every(term=>slug.includes(term))
    }):repo.skills
    return matches.length||!terms.length?[{...repo,matches}]:[]
  })
}

// Global search has no installation counts or ranking positions. Keep these
// rows out of the persistent leaderboard cache and preserve GitHub's casing.
export function githubResults(rows) {
  if(!Array.isArray(rows)||rows.length>100)throw new Error('Invalid search response')
  const seen=new Set()
  const results=[]
  for(const row of rows) {
    if(!validSource(row?.source)||!Number.isSafeInteger(row.stars)||row.stars<0||
      typeof row.suggested!=='boolean'||(row.description!=null&&
      (typeof row.description!=='string'||row.description.length>720)))throw new Error('Invalid repository')
    const key=row.source.toLowerCase()
    if(seen.has(key))continue
    seen.add(key)
    results.push({key,source:row.source,stars:row.stars,suggested:row.suggested,
      description:row.description||'No description provided.',skills:[],matches:[]})
  }
  return results
}
