import {shortcut,windows} from './platform.mjs'
import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react'
import Checks, {CheckButton} from './Checks.jsx'
import {duplicates, conflicts, forAgent, linkFindings} from './checks.mjs'
import Sources from './Sources'
import SkillLocation from './SkillLocation'
import Marketplace from './Marketplace'
import SkillActions from './SkillActions'
import {tokenHint,tokenLabel,tokenTotal} from './tokens.mjs'
import TokenUsage from './TokenUsage'
import {DiskUsage, StorageBar} from './DiskUsage'
import {diskLabel, storageMeter, storageView} from './storage.mjs'
import { agents, library, filtered, withSources, orderedLocations } from './inventory.mjs'
import { Icon, Mark, Artwork } from './Icons'
import CountUp from './react-bits/CountUp'
import Characters from './Characters'

const prefs = {agent:'all', layout:'grid', largest:false, starred:false, shared:false, disabled:false, builtIns:false, missingSource:false, query:'', stars:[]}
const plural = (n,word) => word + (n===1?'':'s')

function useReduced() {
  const [reduced,setReduced]=useState(()=>!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const media=window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update=()=>setReduced(media.matches)
    media?.addEventListener?.('change',update)
    return ()=>media?.removeEventListener?.('change',update)
  },[])
  return reduced
}

function Star({item,starred,toggle}) {
  const title=starred?'Unstar':'Star'
  return <button className="ss-star" aria-label={title+' '+item.name} aria-pressed={starred} onClick={()=>toggle(item.key)}>
    <Icon name="star" size={20} filled={starred}/>
  </button>
}

function Providers({item,copies,conflict}){
  return <span className="ss-providers">
    {item.providers.map(id=><span key={id} className="ss-provider"><Mark id={id} size={16}/>{agents[id]}</span>)}
    {copies>1&&<span className="ss-copy-label"><Icon name="copy" size={14}/>{copies} copies</span>}
    {conflict&&<span className="ss-conflict-label"><Icon name="fork" size={14}/>{conflict}</span>}
    {item.locations.some(l=>l.disabled) && <span className="ss-disabled">{item.locations.every(l=>l.disabled)?'Disabled':'Partly disabled'}</span>}
    {item.locations.every(l=>l.source==='Built-in') && <span>Built-in</span>}
  </span>
}

function Card({item,starred,toggle,open,index,copies,conflict}){
  const size=diskLabel(item.usage)
  return <article className="ss-skill" style={{'--ss-index':Math.min(index,7)}}>
    <button type="button" className="ss-open" data-key={item.key} aria-label={'Inspect '+item.name+', '+size+(item.usage.files?' on disk':'')} onClick={()=>open(item.key)}>
      <Artwork name={item.name}/>
      <span className="ss-card-title">
        <span className="ss-name">{item.name}</span>
        <span className="ss-card-size" title={item.usage.partial?'Partial storage estimate':'Space on disk'}><Icon name="drive" size={14}/>{size}
          {Number.isSafeInteger(item.tokens)&&<span title={tokenHint}>· ≈ {tokenLabel(item.tokens)}</span>}</span>
      </span>
      <span className="ss-desc">{item.description||'No description in SKILL.md'}</span>
      <Providers item={item} copies={copies} conflict={conflict}/>
    </button>
    <Star {...{item,starred,toggle}}/>
  </article>
}

function Detail({item,back,toggle,starred,openSkill,preferredPath,agent,save,checking,check,statuses,measure}) {
  const btn=useRef(null)
  useEffect(()=>{btn.current?.focus({preventScroll:true})},[])
  const [copied,setCopied]=useState('')
  const [failure,setFailure]=useState(false)
  const copy=async path=>{
    try {await navigator.clipboard.writeText(path); setCopied(path);setFailure(false)}
    catch {setFailure(true)}
  }
  useEffect(()=>{if(copied){const id=setTimeout(()=>setCopied(''),1600);return()=>clearTimeout(id)}},[copied])
  const places=orderedLocations(item.locations,agent,preferredPath)
  return <section className="ss-detail">
    <button className="ss-back" ref={btn} onClick={back}><Icon name="arrow"/>{checking?"Back to checks":"Back to skills"}</button>
    <div className="ss-detail-top"><Artwork name={item.name}/><h2>{item.name}</h2><Star {...{item,toggle,starred}}/></div>
    <p>{item.description}</p>
    <DiskUsage places={places} measure={measure}/>
    <TokenUsage tokens={item.tokens}/>
    <h3>{places.length} {plural(places.length,'location')}</h3>
    {failure&&<p role="alert">Copy failed. Select the text to copy it manually.</p>}
    {places.map((loc,index)=><SkillLocation key={loc.folders[0].open_id??index} {...{loc,openSkill,copy,copied}}/>)}
    <Sources places={places} save={save} copy={copy} copied={copied} check={check} statuses={statuses}/>
    {item.excerpt&&<details><summary>SKILL.md excerpt</summary><pre>{item.excerpt}</pre></details>}
  </section>
}

function AgentTabs({items,agent,choose}){
  const nav=useRef(null)
  useLayoutEffect(()=>{
    const el=nav.current
    function measure(){
      const selected=el.querySelector('[aria-pressed=true]')
      if(!selected) return
      const slider=el.firstElementChild
      slider.style.transform=`translate(${selected.offsetLeft}px,${selected.offsetTop}px)`
      slider.style.width=selected.offsetWidth+'px'
      slider.style.height=selected.offsetHeight+'px'
      slider.style.opacity='1'
    }
    measure()
    if(!window.ResizeObserver)return
    const observer=new ResizeObserver(measure)
    observer.observe(el)
    el.querySelectorAll('button').forEach(e=>observer.observe(e))
    return ()=>observer.disconnect()
  },[agent,items])
  return <nav className="ss-tabs" ref={nav} aria-label="Filter by agent">
    <span className="ss-slider" aria-hidden="true"/>
    {Object.entries({all:'All skills',...agents}).map(([id,name])=>
      <button key={id} data-agent={id} aria-pressed={agent===id} onClick={()=>choose(id)}>
        {id==='all'?<Icon name="layers" size={19}/>:<Mark id={id}/>}
        {name}<span>{id==='all'?items.length:items.filter(item=>item.providers.includes(id)).length}</span>
      </button>)}
  </nav>
}

export default function App({demo,scan,manager,checkSource,openSkill,fetchBoard,openRepo,initial={},remember,restore}) {
  const [data,setData]=useState(demo||{records:[],warnings:[]})
  const [state,setState]=useState({...prefs,...initial})
  const [links,setLinks]=useState(()=>{
    if(!scan) return {}
    try { return JSON.parse(localStorage.getItem('ss-sources'))||{} } catch { return {} }
  })
  const save=(key,url)=>{
    const next={...links}
    if(url) next[key]=url
    else delete next[key]
    if(scan) {
      try { localStorage.setItem('ss-sources',JSON.stringify(next)) } catch { return false }
    }
    setLinks(next)
    return true
  }
  const [scanning,setScanning]=useState(!!scan)
  const [message,setMessage]=useState('')
  const [showFilter,setShowFilter]=useState(false)
  const [statuses,setStatuses]=useState({})
  const [category,setCategory]=useState('duplicates')
  const scanNumber=useRef(0)
  const check=checkSource && (async url=>{
    const generation=scanNumber.current
    setStatuses(old=>({...old,[url]:'pending'}))
    let status
    try {status=await checkSource(url)} catch {status=0}
    if(generation===scanNumber.current)setStatuses(old=>({...old,[url]:status}))
  })
  const [checking,setChecking]=useState(false)
  const [market,setMarket]=useState(false)
  const marketButton=useRef(null)
  const [selected,setSelected]=useState('')
  const [limit,setLimit]=useState(demo?6:60)
  const [error,setError]=useState('')
  const search=useRef(null), popup=useRef(null), trigger=useRef(null), prev=useRef(null), view=useRef(null)
  const reduced=useReduced()
  const {agent,query,stars,layout,shared,disabled,builtIns,starred,missingSource,largest}=state
  const items=useMemo(()=>library(withSources(data.records,links),builtIns),[data,builtIns,links])
  const duplicateGroups=useMemo(()=>duplicates(items),[items])
  const visibleDuplicates=forAgent(duplicateGroups,agent)
  const broken=useMemo(()=>linkFindings(data.broken,items,builtIns,statuses),[data,items,builtIns,statuses])
  const visibleLinks=forAgent(broken,agent)
  const conflictGroups=useMemo(()=>conflicts(items),[items])
  const visibleConflicts=forAgent(conflictGroups,agent)
  const conflictLabels=new Map(conflictGroups.flatMap(g=>g.locations.map(loc=>
    [loc.itemKey,['version','assignment'].includes(g.kind)?'Versions differ':'Review copies'])))
  const copyCounts=new Map(duplicateGroups.map(g=>[g.key,g.copies.length]))
  const measure=useMemo(()=>storageMeter(data.storage),[data.storage])
  const {showing,total}=useMemo(()=>storageView(filtered(items,state),measure,state),[items,measure,state])
  const item=items.find(i=>i.key===selected)
  useEffect(()=>{if(selected&&!item)setSelected('')},[selected,item])
  const agentsFound=new Set(items.flatMap(i=>i.providers)).size
  const hasFilters=shared||disabled||builtIns||missingSource
  const change=(patch)=>{
    const next={...state,...patch}
    setState(next)
    if(patch.layout===undefined && patch.stars===undefined) setLimit(demo?6:60)
    remember?.(next)
  }
  const clear=()=>change({...prefs,stars,layout})
  const choose=id=>{setMarket(false);setSelected('');setShowFilter(false);change({agent:id})}
  const showMarket=()=>{
    setShowFilter(false)
    setChecking(false)
    setMarket(true)
    if(scan)window.scrollTo(0,0)
  }
  const closeMarket=()=>{
    setMarket(false)
    if(scan)window.scrollTo(0,0)
    requestAnimationFrame(()=>marketButton.current?.focus({preventScroll:true}))
  }
  const toggle=key=>change({stars:stars.includes(key)?stars.filter(k=>k!==key):[...stars,key]})
  const load=async(initialLoad)=>{
    const generation=++scanNumber.current;setStatuses({});setScanning(true); setMessage(''); setError('')
    try {
      const next=await scan()
      if(generation!==scanNumber.current)return false
      setData(next)
      if(!initialLoad)setMessage('Scan complete')
      return true
    } catch(err) { if(generation===scanNumber.current)setError(String(err)); return false }
    finally { if(generation===scanNumber.current)setScanning(false) }
  }
  useEffect(()=>{if(scan)load(true)},[])
  useEffect(()=>restore?.(saved=>setState({...prefs,...saved})),[restore])
  useEffect(()=>{if(message){const id=setTimeout(()=>setMessage(''),2100);return()=>clearTimeout(id)}},[message])
  const back=()=>{
    setSelected('')
    requestAnimationFrame(()=>{
      const inspected=checking&&[...view.current.querySelectorAll('.ss-check-place button')].find(b=>b.dataset.path===prev.current?.path)
      if(inspected)inspected.closest('details').open=true
      const el=checking?inspected||view.current.querySelector('.ss-check-toggle'):[...view.current.querySelectorAll('.ss-open')].find(b=>b.dataset.key===prev.current?.key)
      if(scan)window.scrollTo(0,prev.current?.scroll||0)
      ;(el||search.current)?.focus({preventScroll:true})
    })
  }
  const open=(key,path)=>{
    prev.current={key,path,scroll:window.scrollY}
    setSelected(key)
    setShowFilter(false)
    if(scan) window.scrollTo(0,0)
  }
  useEffect(()=>{
    if(market)return
    const key=e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();setSelected('');setShowFilter(false);setChecking(false)
        requestAnimationFrame(()=>{search.current?.focus();search.current?.select()})
      }
      if(e.key==='Escape'){
        if(showFilter){setShowFilter(false);trigger.current?.focus()}
        else if(item)back()
        else if(checking)setChecking(false)
        else if(query)change({query:''})
      }
    }
    const outside=e=>{if(showFilter&&!popup.current?.contains(e.target))setShowFilter(false)}
    window.addEventListener('keydown',key)
    window.addEventListener('pointerdown',outside)
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('pointerdown',outside)}
  })
  return <div className={'ss-window '+(scan?(windows?'ss-native ss-windows':'ss-native'):'ss-preview')} ref={view}>
    <SkillActions api={manager} reload={()=>load(true)}>
    <header className="ss-sky">
      {scan&&!windows&&<div className="ss-drag" data-tauri-drag-region=""/>}
      <div className="ss-mast">
        <div className="ss-brand">
          <h1>SkillMallow</h1>
          <div className="ss-summary" aria-live="polite">
            {scanning && !items.length?'Scanning skills…':<>
              <b>{reduced?items.length:<CountUp from={items.length} to={items.length} duration={0.38} trigger="load"/>} {plural(items.length,'skill')}</b>
              {' across '}<b>{agentsFound} {plural(agentsFound,'agent')}</b>
            </>}
          </div>
        </div>
        <Characters active={market?'all':agent} choose={choose} reduced={reduced}/>
        {scan&&!market&&<div className="ss-scan">
          <button onClick={()=>load(false)} disabled={scanning} aria-label="Rescan skills"><Icon name="refresh" size={17}/>{scanning?'Scanning':'Rescan'}</button>
          <span role="status">{message}</span>
        </div>}
        {!scan&&<span className="ss-sample">Sample data</span>}
      </div>
    </header>
    <main className="ss-sheet">
      <div className="ss-inner">
        {market?<Marketplace fetchBoard={fetchBoard} openRepo={openRepo} sample={demo?.market} items={items} back={closeMarket}/>:<>
        {error&&<p role="alert">Scan failed. {error}</p>}
        {!!data.warnings.length&&<details className="ss-warnings"><summary>{data.warnings.length} scan {plural(data.warnings.length,'warning')}</summary>{data.warnings.map((w,i)=><p key={i}>{w}</p>)}</details>}
        {item?<Detail item={item} back={back} toggle={toggle} starred={stars.includes(item.key)} openSkill={openSkill} preferredPath={prev.current?.path} agent={agent} save={save} checking={checking} check={check} statuses={statuses} measure={measure}/>:
        <>
          <div className="ss-nav">
            <AgentTabs {...{agent,choose,items}}/>
            <div className="ss-nav-actions">
              <CheckButton count={visibleDuplicates.length+visibleLinks.length+visibleConflicts.length} active={checking} toggle={()=>{setChecking(!checking);setShowFilter(false)}}/>
              <button className="ss-market-button" ref={marketButton} onClick={showMarket} title="Browse popular skills and apps on GitHub"><Icon name="store" size={18}/>Marketplace</button>
            </div>
          </div>
          {checking?<Checks security={manager?.security} items={items} agent={agent} category={category} select={setCategory} links={visibleLinks} groups={visibleDuplicates} conflicts={visibleConflicts} open={open} back={()=>setChecking(false)} builtIns={builtIns}
            include={()=>change({builtIns:!builtIns})} scanning={scanning} partial={!!(error||data.warnings.length)}/>:<>
          <div className="ss-tools">
            <label className="ss-search">
              <Icon name="search" size={20}/>
              <input aria-label="Search skills" placeholder="Search skills or sources…" ref={search} value={query} onChange={e=>change({query:e.target.value})}/>
              {query?<button aria-label="Clear search" onClick={()=>{change({query:''});search.current.focus()}}><Icon name="close"/></button>:<kbd>{shortcut}</kbd>}
            </label>
            <button className="ss-control ss-stars" aria-pressed={starred} onClick={()=>change({starred:!starred})}><Icon name="star" filled={starred}/><span>Starred</span></button>
            <div className="ss-filter" ref={popup}>
              <button className="ss-control" ref={trigger} aria-expanded={showFilter} aria-label="Filters" data-on={hasFilters} onClick={()=>setShowFilter(!showFilter)}>
                <Icon name="filter"/> Filters{hasFilters&&<span className="ss-dot"/>}
              </button>
              {showFilter&&<div className="ss-pop">
                {[['shared','Shared across agents'],['disabled','Disabled'],['missingSource','Missing source link'],['builtIns','Include built-in skills']].map(([key,label])=>
                  <label key={key}><input type="checkbox" checked={state[key]} onChange={()=>change({[key]:!state[key]})}/>{label}</label>)}
                <button onClick={()=>{change({disabled:false,shared:false,builtIns:false,missingSource:false});setShowFilter(false)}}>Reset filters</button>
              </div>}
            </div>
            <div className="ss-switch" role="group" aria-label="Appearance">
              {['grid','list'].map(mode=><button key={mode} aria-pressed={mode===layout} aria-label={mode==='grid'?'Grid view':'List view'} onClick={()=>change({layout:mode})}><Icon name={mode} size={20}/></button>)}
            </div>
          </div>
          <span className="ss-sr" aria-live="polite">{showing.length} skills shown</span>
          {showing.length>0&&<StorageBar tokens={tokenTotal(showing)} total={total} largest={largest} toggle={()=>change({largest:!largest})}/>}
          {(hasFilters||query||starred)&&<div className="ss-results">
            {showing.length} {plural(showing.length,'result')}{shared?' · Shared':''}{disabled?' · Disabled':''}{missingSource?' · Missing source link':''}{builtIns?' · Includes built-ins':''}
            <button onClick={clear}>Clear all</button>
          </div>}
          <div className={'ss-cards ss-'+layout} key={agent+layout+starred+shared+disabled}>
            {showing.slice(0,limit).map((i,index)=><Card key={i.key} item={i} copies={copyCounts.get(i.locations[0].hash)} conflict={conflictLabels.get(i.key)} index={index} starred={stars.includes(i.key)} toggle={toggle} open={open}/>)}
          </div>
          {showing.length>limit&&<button className="ss-next" onClick={()=>setLimit(limit+60)}>Show {Math.min(60,showing.length-limit)} more<Icon name="more"/></button>}
          {!showing.length&&!scanning&&<div className="ss-empty"><Artwork name={starred?'folder':'find'}/><h2>{starred?'No starred skills here':'No skills found'}</h2>
            <p>{starred?'Use the star on a skill to keep it here.':query||hasFilters?'Try another search or clear the filters.':agent!=='all'?'Check the other agents or include built-in skills.':'No personal skills found in the scanned folders.'}</p>
            {(agent!=='all'||query||starred||hasFilters)&&<button className="ss-control" onClick={clear}>Show all skills</button>}
          </div>}
          </>}
        </>}
        </>}
      </div>
    </main>
    </SkillActions>
  </div>
}
