import {managerName,manifestPath} from './platform.mjs'
import React, {useState} from 'react'
import {agents} from './inventory.mjs'
import {Icon, Mark} from './Icons'
import {LocationButtons} from './SkillActions'

function FileActions({loc,folder,path,openSkill,copy,copied}) {
  const [pending,setPending]=useState('')
  const [error,setError]=useState('')
  const available=Number.isSafeInteger(folder.open_id)
  const launch=async action=>{
    setPending(action)
    setError('')
    try {
      await openSkill(folder.open_id,action)
    } catch(err) {
      setError(typeof err==='string'?err:'Couldn’t open this location. Try rescanning the library.')
    } finally {
      setPending('')
    }
  }
  return <div className="ss-file">
    <code>{path}</code>
    {openSkill&&<>
      <div className="ss-file-actions" role="group" aria-label={'File actions for '+path}>
        <button disabled={!available||!!pending} onClick={()=>launch('instructions')} aria-label={'Open SKILL.md at '+path}>
          <Icon name="document" size={16}/>{pending==='instructions'?'Opening…':'Open SKILL.md'}
        </button>
        <button disabled={!available||!!pending} onClick={()=>launch('reveal')} aria-label={'Show in '+managerName+' at '+path}>
          <Icon name="folder" size={16}/>{pending==='reveal'?'Revealing…':'Show in '+managerName}
        </button>
        <button aria-label={'Copy '+path} onClick={()=>copy(path)}>
          <Icon name={copied===path?'tick':'copy'} size={15}/>{copied===path?'Copied':'Copy path'}
        </button>
        {available&&loc.folders[0]===folder&&<LocationButtons loc={loc}/>}
      </div>
      {(!available||error)&&<p role="alert">{error||'This file is unavailable. Rescan the library to check its location.'}</p>}
    </>}
  </div>
}

export default function SkillLocation({loc,openSkill,copy,copied}) {
  const [primary,...mirrors]=loc.folders
  const actions={loc,openSkill,copy,copied}
  return <section className="ss-place">
    <div className="ss-location-head">
      <Mark id={loc.provider}/><b>{agents[loc.provider]}{loc.workspace?' · '+loc.workspace:''}</b>
      <span>{loc.source}{loc.version&&' · Version '+loc.version}{loc.assignment_version&&' · Assignment '+loc.assignment_version}</span>
      {(loc.workspace||loc.disabled)&&<span className={loc.disabled?'ss-disabled':'ss-enabled'}>{loc.disabled?'Disabled':'Enabled'}</span>}
    </div>
    <FileActions key={primary.open_id} folder={primary} path={loc.path} {...actions}/>
    {mirrors.map(folder=><details className="ss-mirror" key={folder.path}>
      <summary>OpenBot mirror</summary>
      <FileActions key={folder.open_id} folder={folder} path={manifestPath(folder.path)} {...actions}/>
    </details>)}
  </section>
}
