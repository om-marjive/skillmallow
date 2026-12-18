import React from 'react'
import {windows} from './platform.mjs'
import {Icon} from './Icons'
import {agents} from './inventory.mjs'
import {diskLabel,formatBytes} from './storage.mjs'

const count=(n,noun)=>n.toLocaleString('en-US')+' '+noun+(n===1?'':'s')

import {tokenLabel} from './tokens.mjs'

export function StorageBar({tokens,total,largest,toggle}) {
  return <div className="ss-storage-bar">
    <div aria-live="polite"><Icon name="drive" size={17}/>
      <strong>{diskLabel(total)}{total.files>0&&' on disk'}</strong>
      {Number.isSafeInteger(tokens)&&<span title="Full SKILL.md files in these results, counted once per distinct content. Actual context use varies.">· ≈ {tokenLabel(tokens)}</span>}
      <span>· {count(total.files,'file')}{total.partial&&' · Partial scan'}</span>
    </div>
    <button aria-pressed={largest} onClick={toggle} title={largest?'Return to alphabetical order':'Sort by space on disk'}>
      <Icon name="descending" size={17}/>Largest first
    </button>
  </div>
}

export function DiskUsage({places,measure}) {
  const folders=places.flatMap(loc=>loc.folders)
  const usage=measure(folders)
  const rows=new Map()
  for(const loc of places)for(const [index,folder] of loc.folders.entries()) {
    if(!rows.has(folder.id))rows.set(folder.id,{folder,labels:new Set()})
    const label=[agents[loc.provider],loc.workspace,index>0?'Mirror':''].filter(Boolean).join(' · ')
    rows.get(folder.id).labels.add(label)
  }
  return <details className="ss-storage-detail">
    <summary>
      <Icon name="drive" size={22}/>
      <span><strong>{diskLabel(usage)}{usage.files>0&&' on disk'}</strong>
        <small>{count(usage.files,'file')} · {count(usage.folders,'folder')} · {formatBytes(usage.logical)} of file content{usage.partial&&' · Partial scan'}</small>
      </span>
      <Icon name="more"/>
    </summary>
    <div className="ss-storage-folders">
      <p>Across all locations for this skill. Shared files count once. Separate copies and OpenBot mirrors each use space.</p>
      {[...rows.values()].map(({folder,labels})=>{
        const size=measure([folder])
        return <div key={folder.id} className="ss-storage-row">
          <div><b>{[...labels].join(' / ')}</b><code>{folder.path}</code></div>
          <div><strong>{diskLabel(size)}</strong><small>{count(size.files,'file')}</small></div>
        </div>
      })}
      <p>{windows?'Windows reports file lengths. Allocated storage may differ.':'Disk space uses allocated file blocks. Compression, shared blocks and filesystem overhead can affect the space freed by removing files.'}</p>
    </div>
  </details>
}
