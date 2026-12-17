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

// Ignore common spelling differences while preserving prereleases and builds.
function versionKey(label) {
  const value=String(label??'').trim()
  const match=/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?([-+].+)?$/i.exec(value)
  if(!match)return value
  const [,major,minor='0',patch='0',suffix='']=match
  return [major,minor,patch].join('.')+suffix
}

function repository(loc) {
  const url=loc.origin?.url
  if(!url)return ''
  const github=/^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([^/]+\/[^/]+)/i.exec(url)
  return (github?github[1].toLowerCase():url).replace(/\.git$/i,'')
}

const nameKey=loc=>loc.name.trim().toLowerCase().replace(/\s+/g,' ')
const differs=(rows,get)=>new Set(rows.map(get).filter(Boolean)).size>1

function byKey(rows,get) {
  const groups=new Map()
  for(const row of rows) {
    const key=get(row)
    if(!key)continue
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(row)
  }
  return groups
}

export function conflicts(items) {
  const rows=items.flatMap(item=>item.locations.map(loc=>({...loc,itemKey:item.key})))
  const byName=byKey(rows,nameKey)
  // Join old and new names of one library item in a single finding.
  for(const group of byKey(rows,loc=>loc.skill_id).values()) {
    const variants=new Set(group.map(loc=>byName.get(nameKey(loc))))
    if(variants.size<2)continue
    const merged=[...variants].flat()
    for(const loc of merged)byName.set(nameKey(loc),merged)
  }
  const result=[]
  function compare(key,locations) {
    if(locations.length<2)return
    // The OpenBot lock counts local assignments independently of SKILL.md.
    const assignment=[...byKey(locations,loc=>loc.skill_id).values()]
      .some(group=>differs(group,loc=>versionKey(loc.assignment_version)))
    const version=differs(locations,loc=>versionKey(loc.version))
    const content=differs(locations,loc=>loc.hash)
    if(!assignment&&!version&&!content)return
    const kind=assignment?'assignment':differs(locations,repository)?'source':version?'version':'content'
    result.push({
      key,kind,locations,
      name:[...byKey(locations,nameKey).values()].map(group=>group[0].name.trim()).join(' / '),
      providers:[...new Set(locations.map(loc=>loc.provider))]
    })
  }
  for(const group of new Set(byName.values()))compare('name:'+nameKey(group[0]),group)
  return result
}

export function supportedSource(url) {
  try {
    const link=new URL(url)
    return link.protocol==='https:' && !link.port && !link.username && !link.password && !link.search && !link.hash &&
      ['github.com','gitlab.com','bitbucket.org','skills.sh','raw.githubusercontent.com'].includes(link.hostname)
  } catch { return false }
}

export function sourceStatus(code) {
  if (code==='pending') return 'Checking…'
  if (code===404) return 'Not found or private (404)'
  if (code===410) return 'Gone (410)'
  if (code===401||code===403) return 'Access restricted'
  if (code>=200&&code<300) return 'Reachable'
  if (code>=300&&code<400) return 'Redirected · destination unchecked'
  return 'Could not verify'
}

export function linkFindings(broken,items,builtIns,statuses) {
  const results=new Map()
  function add(entry) {
    const key=JSON.stringify([entry.path,entry.target,entry.reason])
    if(!results.has(key)) results.set(key,{...entry,key,providers:[]})
    const group=results.get(key)
    if(!group.providers.includes(entry.provider)) group.providers.push(entry.provider)
  }
  for(const entry of broken||[]) if(builtIns || entry.source!=='Built-in')add(entry)
  for(const item of items) {
    for (const loc of item.locations) {
      const url=loc.origin?.url
      const code=statuses[url]
      if(code===404 || code===410) add({...loc,reason:sourceStatus(code),target:url,web:true})
    }
  }
  return [...results.values()]
}
