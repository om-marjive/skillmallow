// Public rankings are the only data in this cache. Treat persisted rows as
// untrusted and reconstruct links and commands exclusively from safe tokens.
const cacheKey=ranking=>'ss-market-v1-'+ranking
const maxAge=15*60*1000

function valid(row) {
  return typeof row?.source==='string'&&typeof row.slug==='string'&&
    /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/[a-z0-9_.-]{1,100}$/i.test(row.source)&&
    !/\/\.{1,2}$/.test(row.source)&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(row.slug)&&
    Number.isSafeInteger(row.rank)&&row.rank>0&&row.rank<=1000&&
    Number.isSafeInteger(row.installs)&&row.installs>=0&&
    (row.stars==null||(Number.isSafeInteger(row.stars)&&row.stars>=0))
}

function snapshot(value) {
  if(!Number.isSafeInteger(value?.time)||value.time<=0||value.time>Date.now()||
     !Array.isArray(value.rows)||!value.rows.length||value.rows.length>1000||!value.rows.every(valid))return null
  return {time:value.time,rows:value.rows.map(({rank,source,slug,installs,stars})=>
    stars===undefined?{rank,source,slug,installs}:{rank,source,slug,installs,stars})}
}

export function cachedBoard(ranking) {
  try {return snapshot(JSON.parse(localStorage.getItem(cacheKey(ranking))))} catch {return null}
}

export function fresh(board) {
  // A pre-star cache remains readable offline but needs a refresh on upgrade.
  return !!board&&board.rows?.some(row=>row.stars!=null)&&Date.now()-board.time<maxAge
}

export async function loadBoard(ranking,fetchBoard) {
  const rows=await fetchBoard(ranking)
  const board=snapshot({rows,time:Date.now()})
  if(!board)throw new Error('The ranking data is unavailable.')
  if(!board.rows.some(row=>row.stars!=null)&&cachedBoard(ranking)?.rows.some(row=>row.stars!=null))
    throw 'GitHub star counts are unavailable. Try again later.'
  try {localStorage.setItem(cacheKey(ranking),JSON.stringify(board))} catch {}
  return board
}

export function installText(row) {
  if(!valid(row))return null
  const repo='https://github.com/'+row.source
  return {repo,command:'npx skills add '+repo+' --skill '+row.slug}
}

export function installedKeys(items) {
  const keys=new Set()
  for(const item of items)for(const loc of item.locations) {
    const repo=/^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([^/]+\/[^/]+)/i.exec(loc.origin?.url||'')
    if(repo)keys.add(repo[1].replace(/\.git$/i,'').toLowerCase()+'/'+loc.name.trim().toLowerCase())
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

export function searchBoard(repos,query) {
  const words=query.trim().toLowerCase().split(/\s+/)
  return repos.flatMap(repo=>{
    const url='https://github.com/'+repo.key
    const terms=words.filter(word=>!url.includes(word))
    const matches=terms.length?repo.skills.filter(row=>{
      const slug=row.slug.toLowerCase()
      return terms.every(term=>slug.includes(term))
    }):repo.skills
    return matches.length?[{...repo,matches}]:[]
  })
}
