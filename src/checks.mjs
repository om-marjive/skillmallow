// A library card can represent more than one installation, and distinct
// OpenBot IDs can occupy separate cards even when their instructions match.
export function duplicates(items) {
  const byHash = new Map()
  for (const item of items) {
    for (const loc of item.locations) {
      if (!loc.hash) continue
      if (!byHash.has(loc.hash)) byHash.set(loc.hash, new Map())
      const copies = byHash.get(loc.hash)
      // OpenBot deliberately materializes a library item in many workspaces.
      const key = loc.skill_id ? 'openbot:'+loc.skill_id : loc.file_key || loc.origin?.key || loc.path
      if (!copies.has(key)) copies.set(key, [])
      copies.get(key).push({...loc, itemKey:item.key})
    }
  }
  const groups = []
  for (const [hash, copies] of byHash) {
    if (copies.size < 2) continue
    const members = [...copies.values()]
    groups.push({
      key:hash,
      name:[...new Set(members.flat().map(loc=>loc.name))].join(' / '),
      copies:members,
      providers:[...new Set(members.flat().map(loc=>loc.provider))]
    })
  }
  return groups
}

export function forAgent(groups, agent) {
  return agent==='all' ? groups : groups.filter(group=>group.providers.includes(agent))
}
