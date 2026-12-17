export const agents = { codex:'Codex', claude:'Claude Code', antigravity:'Antigravity', openbot:'OpenBot' }
export function library(records, builtIns) {
  const byContent = new Map()
  for (const entry of records) {
    if (!builtIns && entry.source === 'Built-in') continue
    let variants = byContent.get(entry.hash)
    if (!variants) byContent.set(entry.hash, variants = [])
    let item = variants.find(v=> !v.id || !entry.skill_id || v.id===entry.skill_id)
    if (!item) {
      item={key:entry.hash+(variants.length ? ':'+entry.skill_id : ''), name:entry.name,
            description:entry.description, excerpt:entry.excerpt, providers:[], locations:[]}
      variants.push(item)
    }
    if (entry.skill_id) item.id=entry.skill_id
    if (!item.providers.includes(entry.provider)) item.providers.push(entry.provider)
    item.locations.push(entry)
  }
  return Array.from(byContent.values()).flat().sort((a,b)=>a.name.localeCompare(b.name))
}

export function filtered(items, { agent, shared, disabled, starred, stars, query }) {
  const terms=query.toLowerCase().trim().split(/\s+/)
  return items.filter(item=>{
    if(agent!=='all' && !item.providers.includes(agent)) return false
    if(shared && item.providers.length<2) return false
    if(disabled && !item.locations.some(l=>l.disabled && (agent==='all'||l.provider===agent))) return false
    if(starred && !stars.includes(item.key)) return false
    const search=[item.name,item.description,...item.providers.map(p=>agents[p]),
      ...item.locations.map(l=>l.workspace)].join(' ').toLowerCase()
    return terms.every(term=>search.includes(term))
  })
}
