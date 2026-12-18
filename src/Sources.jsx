import React, {useState} from 'react'
import {agents, sourceUrl, sourceGroups} from './inventory.mjs'
import {sourceStatus,supportedSource} from './checks.mjs'
import {Icon} from './Icons'

function Source({group,save,copy,copied,check,statuses}) {
  const [editing,setEditing]=useState(false)
  const [draft,setDraft]=useState('')
  const [error,setError]=useState('')
  const labels=[...new Set(group.members.map(loc=>loc.workspace||agents[loc.provider]))]
  const submit=value=>{
    const link=value===null ? null : sourceUrl(value)
    if(value!==null&&!link) {
      setError('Enter an HTTPS link without credentials, query parameters or a fragment.')
      return
    }
    if(!save(group.key,link)) {
      setError('Could not save the link on this device.')
      return
    }
    setEditing(false)
    setError('')
  }
  const start=()=>{setDraft(group.url||'');setError('');setEditing(true)}
  const date=group.installed_at && new Date(group.installed_at)
  const evidence=[group.evidence,group.author,group.revision,
    date && Number.isFinite(+date) ? 'Installed '+date.toLocaleDateString():null].filter(Boolean)
  const assigned=group.members[0].skill_id
  return <div className="ss-origin">
    <div className="ss-origin-head">
      <strong>{labels.join(' · ')}</strong>
      {!editing&&<button onClick={start}>{group.saved?'Edit link':group.url?'Set custom link':'Add source link'}</button>}
    </div>
    {group.url&&<div className="ss-link">
      <code>{group.url}</code>
      <button aria-label={'Copy source link '+group.url} onClick={()=>copy(group.url)}>
        <Icon size={16} name={copied===group.url?'tick':'copy'}/>{copied===group.url?'Copied':'Copy'}
      </button>
    </div>}
    {check && supportedSource(group.url) && <div className="ss-web-check">
      <button disabled={statuses[group.url]==='pending'} onClick={()=>check(group.url)}>Check URL</button>
      <span role="status">{statuses[group.url]!==undefined?sourceStatus(statuses[group.url]):'Sends this URL to '+new URL(group.url).hostname+' without signing in.'}</span>
    </div>}
    <div className="ss-proof">
      {group.saved&&<span>Saved by you</span>}
      {(!group.saved || group.evidence!=='No source link recorded')&&<span>{evidence.join(' · ')}</span>}
      {group.saved&&group.detected&&group.saved!==group.detected&&<span>Detected link · {group.detected}</span>}
      {!group.url&&group.evidence!=='No source link recorded'&&<span>No upstream link recorded</span>}
    </div>
    {assigned&&<div className="ss-source-id">OpenBot ID <code>{assigned}</code></div>}
    {editing&&<form className="ss-origin-form" onSubmit={e=>{e.preventDefault();submit(draft)}} onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();setEditing(false)}
      }}>
      <label>Repository or website
        <input autoFocus aria-label="Repository or website" maxLength={1024} placeholder="https://github.com/owner/repo" value={draft} onChange={e=>{setDraft(e.target.value);setError('')}}/>
      </label>
      {error&&<p role="alert">{error}</p>}
      <div>Saved only on this device. Applies to linked copies of this installation.</div>
      <div className="ss-origin-actions">
        <button type="submit">Save link</button>
        <button type="button" onClick={()=>setEditing(false)}>Cancel</button>
        {group.saved&&<button type="button" onClick={()=>submit(null)}>Remove saved link</button>}
      </div>
    </form>}
  </div>
}

export default function Sources({places,save,copy,copied,check,statuses}) {
  const groups=sourceGroups(places)
  return <section aria-label="Skill sources">
    <h3>{groups.length===1?'Source':'Sources'}</h3>
    {groups.map(group=><Source key={JSON.stringify([group.key,group.members[0].path])} group={group} {...{save,copy,copied,check,statuses}}/>)}
  </section>
}
