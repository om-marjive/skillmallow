export const agents = { codex:'Codex', claude:'Claude Code', antigravity:'Antigravity', openbot:'OpenBot' }

// Inspecting a finding should put the exact installation before other copies.
export function orderedLocations(locations,agent,preferredPath) {
  const priority=loc=>loc.path===preferredPath?0:loc.provider===agent?1:2
  return [...locations].sort((a,b)=>priority(a)-priority(b))
}

export function library(records, builtIns) {
  const byContent = new Map()
  for (const entry of records) {
    if (!builtIns && entry.source === 'Built-in') continue
    let variants = byContent.get(entry.hash)
    if (!variants) byContent.set(entry.hash, variants = [])
    let item = variants.find(v=> !v.id || !entry.skill_id || v.id===entry.skill_id)
    if (!item) {
      item={tokens:entry.tokens,key:entry.hash+(variants.length ? ':'+entry.skill_id : ''), name:entry.name,
            description:entry.description, excerpt:entry.excerpt, providers:[], locations:[]}
      variants.push(item)
    }
    if (entry.skill_id) item.id=entry.skill_id
    if (!item.providers.includes(entry.provider)) item.providers.push(entry.provider)
    item.locations.push(entry)
  }
  return Array.from(byContent.values()).flat().sort((a,b)=>a.name.localeCompare(b.name))
}

export function filtered(items, { agent, shared, disabled, starred, stars, query, missingSource }) {
  const terms=query.toLowerCase().trim().split(/\s+/)
  return items.filter(item=>{
    if(agent!=='all' && !item.providers.includes(agent)) return false
    if(shared && item.providers.length<2) return false
    if(disabled && !item.locations.some(l=>l.disabled && (agent==='all'||l.provider===agent))) return false
    if(starred && !stars.includes(item.key)) return false
    const relevant=item.locations.filter(l=>agent==='all'||l.provider===agent)
    if(missingSource && !relevant.some(l=>(!disabled||l.disabled)&&!l.origin?.url))return false
    const search=[item.name,item.description,...relevant.flatMap(l=>[
      agents[l.provider],l.workspace,l.source,l.origin?.url,l.origin?.detected,l.origin?.author,
      l.origin?.evidence,l.origin?.revision,l.skill_id
    ])].join(' ').toLowerCase()
    return terms.every(term=>search.includes(term))
  })
}

// User-saved links are local to SkillMallow, keyed by physical folder or OpenBot ID.
export function sourceUrl(text) {
  if (typeof text !== 'string') return null
  const value=text.trim()
  if (!/^https:\/\//i.test(value) || /[\s\\?#]/.test(value) || value.length>1024) return null
  try {
    const url=new URL(value)
    if (!url.hostname || url.username || url.password) return null
    return url.href.replace(/\/$/,'')
  } catch { return null }
}

export function withSources(records, links) {
  return records.map(record=>{
    const origin=record.origin ?? {key:record.path,evidence:'No source link recorded'}
    const saved=sourceUrl(links[origin.key])
    const detected=sourceUrl(origin.url)
    return {...record, origin:{...origin,detected,saved,url:saved||detected}}
  })
}

export function sourceGroups(places) {
  const groups=new Map()
  for (const loc of places) {
    const {key, detected, evidence, revision, installed_at, author}=loc.origin
    const identity=JSON.stringify([key,detected,evidence,revision,installed_at,author])
    if (!groups.has(identity)) groups.set(identity,{...loc.origin, members:[]})
    groups.get(identity).members.push(loc)
  }
  return Array.from(groups.values())
}
