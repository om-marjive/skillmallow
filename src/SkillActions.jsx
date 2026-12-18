import {tokenLabel,tokenHint} from './tokens.mjs'
import {Findings} from './Security'
import {bin,skillFolder} from './platform.mjs'
import React, {createContext, useContext, useEffect, useRef, useState} from 'react'
import {Icon, Mark} from './Icons'
import {agents} from './inventory.mjs'
import {formatBytes} from './storage.mjs'

const Actions=createContext(null)
const errorText=err=>typeof err==='string'?err:'Couldn’t complete the request. Please try again.'

export function InstallButton({source,slug,installed}) {
  const start=useContext(Actions)
  if(!start)return null
  return <button className="ss-install" aria-label={'Install '+slug+' from '+source}
    onClick={()=>start({source,slug})}>
    <Icon name="install" size={15}/>{installed?'Install elsewhere':'Install'}
  </button>
}

export function LocationButtons({loc}) {
  const start=useContext(Actions)
  if(!start||!loc.remove_kind)return null
  const repo=loc.origin?.evidence==='SkillMallow receipt'&&loc.origin.detected?.replace('https://github.com/','')
  return <>
    {repo&&!loc.disabled&&loc.remove_kind==='folder'&&<button onClick={()=>start({loc,repo})}
      title={'Check '+repo+' on GitHub'}><Icon name="refresh" size={15}/>Check for updates</button>}
    {loc.remove_kind==='folder'&&<button onClick={()=>start({loc,toggle:true})}
      aria-label={(loc.disabled?'Enable ':'Disable ')+loc.name+' at '+loc.path}>
      {loc.disabled?'Enable':'Disable'}</button>}
    <button className="ss-uninstall" aria-label={'Uninstall '+loc.name+' at '+loc.path}
    onClick={()=>start({loc})}>
    <Icon name="trash" size={15}/>Uninstall
  </button></>
}

function Dialog({close,busy,title,children,footer}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} className="ss-manage" aria-labelledby="manage-title"
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <header><h2 id="manage-title">{title}</h2>
      <button aria-label="Close" disabled={busy} onClick={close}><Icon name="close"/></button></header>
    <div className="ss-manage-body">{children}</div>
    <footer><button onClick={close} disabled={busy}>Cancel</button>{footer}</footer>
  </dialog>
}

function InstallDialog({request,api,finish,close}) {
  const {source,slug}=request
  const [review,setReview]=useState(null)
  const [folder,setFolder]=useState(null)
  const [attempt,retry]=useState(0)
  const [agent,choose]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    setError('')
    setReview(null)
    choose('')
    api.review(source,slug,folder).then(data=>{if(active)setReview(data)})
      .catch(err=>{if(active)setError(errorText(err))})
    return ()=>{ active=false }
  },[api,source,slug,folder,attempt])
  const selected=review?.destinations?.find(d=>d.id===agent&&!d.blocked)
  const install=async()=>{
    if(!selected||busy)return
    setBusy(true)
    try {
      await api.install(review.id,agent)
      await finish('Installed '+review.name)
    } catch(err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  return <Dialog close={close} busy={busy} title="Install skill"
    footer={error?<button className="ss-primary" onClick={()=>retry(n=>n+1)}>Review again</button>:
      <button className="ss-primary" disabled={!selected||busy} onClick={install}>{busy?'Installing…':'Install skill'}</button>}>
    <div className="ss-review-title"><strong>{review?.name||slug}</strong><span>{source}{review?.commit&&' · '+review.commit.slice(0,10)}</span></div>
    {error?<p className="ss-action-error" role="alert">{error}</p>:
      !review?<p role="status">Checking the repository and reading SKILL.md…</p>:
      review.folders?<div className="ss-choices"><h3>Choose the skill folder</h3>
        {review.folders.map(path=><button key={path} onClick={()=>setFolder(path)}>{path||'Repository root'}<Icon name="right"/></button>)}
      </div>:<>
        {Number.isSafeInteger(review.tokens)&&<p title={tokenHint}>SKILL.md · ≈ {tokenLabel(review.tokens)}</p>}
        <Findings report={review.security} preview/>
        <details><summary>Review SKILL.md</summary><pre>{review.instructions}</pre></details>
        <details><summary>{review.files.length} {review.files.length===1?'file':'files'} · {formatBytes(review.files.reduce((n,f)=>n+f.size,0))}</summary>
          <pre>{review.files.map(f=>(review.folder?review.folder+'/':'')+f.path+(f.executable?' (executable)':'')).join('\n')}</pre>
        </details>
        <fieldset className="ss-choices" disabled={busy}><legend>Install for</legend>
          {review.destinations.map(d=><label key={d.id} data-disabled={!!d.blocked}>
            <input type="radio" name="agent" value={d.id} disabled={!!d.blocked} checked={agent===d.id} onChange={()=>choose(d.id)}/>
            {d.id==='shared'?<Icon name="layers" size={19}/>:<Mark id={d.id}/>}
            <span><b>{d.id==='shared'?'Shared · Codex & OpenBot':agents[d.id]}</b><code>{d.path}</code>
              {d.blocked&&<small>{d.blocked}</small>}</span>
          </label>)}
        </fieldset>
        <p>{agent==='shared'&&'Antigravity and other agents can also read this shared folder. '}Only install skills you trust. An agent may follow their instructions and run bundled scripts.</p>
      </>}
  </Dialog>
}

function UpdateDialog({request,api,finish,close}) {
  const {loc,repo}=request
  const [report,setReport]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const id=loc.folders[0].open_id
  useEffect(()=>{
    let active=true
    api.update(id,repo,null).then(value=>{if(active)setReport(value)})
      .catch(err=>{if(active)setError(errorText(err))})
    return ()=>{active=false}
  },[api,id,repo])
  const apply=async()=>{
    if(busy||!report?.changes.length||report.blocked)return
    setBusy(true)
    try {
      const result=await api.update(id,repo,report.latest)
      if(!result.backup)throw 'No update applied. Please check again.'
      await finish('Updated '+loc.name+' · Previous copy saved in .skillmallow-backups')
    } catch(err) {
      setError(errorText(err));setBusy(false)
    }
  }
  return <Dialog close={close} busy={busy} title="Skill updates"
    footer={!!report?.changes.length&&!report.blocked&&!error&&<button className="ss-primary" disabled={busy} onClick={apply}>
      {busy?'Updating…':'Update skill'}</button>}>
    <div className="ss-review-title"><strong>{loc.name}</strong><span>{repo}</span></div>
    <code className="ss-remove-path">{skillFolder(loc.path)}</code>
    {error?<p role="alert" className="ss-action-error">{error}</p>:!report?<p role="status">Comparing this skill with GitHub…</p>:
      !report.changes.length?<p role="status">This skill is up to date.</p>:<>
        <p><b>Update available</b> · {report.current.slice(0,10)} → {report.latest.slice(0,10)}</p>
        <details open><summary>File changes ({report.changes.length})</summary><pre>{report.changes.join('\n')}</pre></details>
        {Number.isSafeInteger(report.tokens)&&<p title={tokenHint}>SKILL.md · ≈ {tokenLabel(report.tokens)}</p>}
        <Findings report={report.security} preview/>
        <details><summary>Review new SKILL.md</summary><pre>{report.instructions}</pre></details>
        {report.blocked?<p className="ss-action-error">{report.blocked}</p>:
          <p>{loc.source==='Shared folder'&&'All agents sharing this folder will receive the update. '}The previous copy will be saved in .skillmallow-backups beside the skills folder.</p>}
      </>}
  </Dialog>
}

function LocationDialog({request,api,finish,close}) {
  const {loc,toggle}=request
  const verb=toggle?(loc.disabled?'Enable':'Disable'):'Uninstall'
  const shared=loc.source==='Shared folder'
  const link=loc.remove_kind==='link'
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const confirm=async()=>{
    if(busy)return
    setBusy(true)
    try {
      if(toggle){
        await api.enable(loc.folders[0].open_id,loc.disabled)
        await finish(verb+'d '+loc.name)
        return
      }
      await api.uninstall(loc.folders[0].open_id)
      await finish('Moved '+loc.name+' to '+bin+' · '+(shared?'Shared folder':agents[loc.provider]))
    } catch(err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  return <Dialog close={close} busy={busy} title={verb+" skill?"}
    footer={<button className={toggle?'ss-primary':'ss-danger'} disabled={busy||!!error} onClick={confirm}>
      {busy?'Moving…':toggle?verb+' skill':'Move to '+bin}</button>}>
    <div className="ss-review-title"><strong>{loc.name}</strong>
      <span>{shared?'Shared · Codex & OpenBot':agents[loc.provider]}</span></div>
    <code className="ss-remove-path">{skillFolder(loc.path)}</code>
    {shared&&<p><b>This affects all agents using this shared folder, including Codex and OpenBot.</b></p>}
    {toggle?<p>{loc.disabled?'The folder will move back into the agent’s skills directory.':'The folder will move out of the agent’s skills directory. Your files stay intact and you can enable this copy again.'} Restart the agent if needed.</p>:<>
    <p>{link?'Only this link moves to '+bin+'. The original folder stays in place.':
      'The entire folder moves to '+bin+', including supporting files and any local changes.'}</p>
    <p>You can restore it from {bin} until you empty it.</p></>}
    {error&&<p className="ss-action-error" role="alert">{error}</p>}
  </Dialog>
}

export default function SkillActions({api,reload,children}) {
  const [request,start]=useState(null)
  const [notice,notify]=useState('')
  useEffect(()=>{
    if(!notice)return
    const id=setTimeout(()=>notify(''),4400)
    return ()=>clearTimeout(id)
  },[notice])
  const close=()=>start(null)
  const finish=async message=>{
    const ok=await reload()
    close()
    notify(ok?message:message+' · Rescan to update the library')
  }
  return <Actions.Provider value={api?start:null}>
    {children}
    {request&&(request.repo?<UpdateDialog {...{request,api,finish,close}}/>:
      request.loc?<LocationDialog {...{request,api,finish,close}}/>:
      <InstallDialog {...{request,api,finish,close}}/>)}
    {notice&&<div className="ss-action-notice" role="status"><Icon name="tick"/>{notice}</div>}
  </Actions.Provider>
}
