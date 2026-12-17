// Rust groups files shared by the same set of folders. Count each group
// once in a selection, even when multiple paths refer to the same bytes.
export function storageMeter(groups=[]) {
  const byFolder=new Map()
  for(const group of groups)for(const id of group.folders) {
    if(!byFolder.has(id))byFolder.set(id,[])
    byFolder.get(id).push(group)
  }
  return folders=>{
    const roots=new Set(),seen=new Set()
    let bytes=0,logical=0,files=0,partial=false
    for(const folder of folders) {
      if(folder.partial)partial=true
      if(roots.has(folder.id))continue
      roots.add(folder.id)
      for(const group of byFolder.get(folder.id)||[]) {
        if(seen.has(group))continue
        seen.add(group)
        bytes+=group.bytes
        logical+=group.logical
        files+=group.files
      }
    }
    return {bytes,logical,files,partial,folders:roots.size}
  }
}

export function storageView(items,measure,{agent,disabled,missingSource,largest}) {
  const selected=[]
  const showing=items.map(item=>{
    const folders=item.locations.filter(loc=>
      (agent==='all'||loc.provider===agent)&&(!disabled||loc.disabled)&&(!missingSource||!loc.origin?.url)
    ).flatMap(loc=>loc.folders)
    for(const folder of folders)selected.push(folder)
    return {...item,usage:measure(folders)}
  })
  if(largest)showing.sort((a,b)=>b.usage.bytes-a.usage.bytes)
  return {showing,total:measure(selected)}
}

const units=['B','KB','MB','GB','TB','PB','EB']
const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
export function formatBytes(bytes) {
  let unit=0
  while(bytes>=999.995&&unit<units.length-1) {
    bytes/=1000
    unit++
  }
  return number.format(bytes)+' '+units[unit]
}

export function diskLabel(usage) {
  if(!usage.partial)return formatBytes(usage.bytes)
  return usage.bytes?'≥ '+formatBytes(usage.bytes):'Size unavailable'
}
