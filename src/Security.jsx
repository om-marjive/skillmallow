import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Icon} from './Icons'
import {agents} from './inventory.mjs'

export function Findings({report,preview=false}){
  if(!report)return null
  const count=report.findings.length
  if(preview&&!count)return null
  return <section className="ss-risk">
    <b>{count?count+' item'+(count===1?'':'s')+' to review':'No matching patterns found'}</b>
    <p>{preview?'SKILL.md only. Review bundled files separately.':
      report.files+' text file'+(report.files===1?'':'s')+' checked · '+report.skipped+' skipped'}
      {report.limited&&' · Limit reached. Results are incomplete.'}</p>
    {report.findings.map((f,i)=><div key={i}><strong>{f.reason}</strong><code>{f.path} · line {f.line}</code></div>)}
  </section>
}

export default function Security({items,agent,scan,open}){
  const targets=useMemo(()=>{
    const seen=new Set(),list=[]
    for(const item of items)for(const loc of item.locations){
      if(agent!=='all'&&loc.provider!==agent)continue
      for(const folder of loc.folders){
        if(seen.has(folder.path))continue
        seen.add(folder.path)
        list.push({item,loc,folder})
      }
    }
    return list
  },[items,agent])
  const [progress,setProgress]=useState(null)
  const generation=useRef(0)
  useEffect(()=>{
    setProgress(null)
    return ()=>{generation.current++}
  },[targets])
  const run=async()=>{
    const current=++generation.current
    const results=[]
    let done=0
    setProgress({done,results,running:true})
    for(const {item,loc,folder} of targets){
      let report
      try {if(Number.isSafeInteger(folder.open_id))report=await scan(folder.open_id)}catch{}
      if(generation.current!==current)return
      if(!report||report.findings.length||report.skipped||report.limited)results.push({item,loc,folder,report})
      done++
      setProgress({done,results:[...results],running:done<targets.length})
    }
  }
  return <>
    <div className="ss-review-controls">
      {progress?.running?<button onClick={()=>{generation.current++;setProgress({...progress,running:false})}}>Stop scan</button>:
        <button onClick={run} disabled={!targets.length}>{progress?'Scan again':'Scan skills'}</button>}
      <span role="status">{progress?progress.done+' of '+targets.length+' locations checked · '+progress.results.length+' to review':
        targets.length+' locations · Runs on this device'}</span>
    </div>
    <div className="ss-findings">
      {progress?.results.map(({item,loc,folder,report})=><details className="ss-finding" key={folder.path}>
        <summary><Icon name="checklist"/><strong>{item.name} · {agents[loc.provider]}</strong>
          <span>{!report?'Unavailable':report.findings.length?report.findings.length+' flagged':'Incomplete'}</span><Icon name="more"/></summary>
        <div className="ss-evidence">
          <div className="ss-check-place"><div><code>{folder.path}</code></div>
            <button data-path={loc.path} onClick={()=>open(item.key,loc.path)}>Inspect <Icon name="right" size={15}/></button></div>
          {report?<Findings report={report}/>:<p>Rescan the library and try again.</p>}
        </div>
      </details>)}
      {progress?.done===targets.length&&!progress.results.length&&<p className="ss-check-empty">No matching patterns found. Review any skill before trusting it.</p>}
    </div>
  </>
}
