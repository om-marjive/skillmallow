import React, {useEffect, useMemo, useRef, useState} from 'react'
import {Artwork,Icon} from './Icons'
import {cachedBoard,fresh,installedKeys,installText,loadBoard,searchBoard} from './market.mjs'

const fmt=new Intl.NumberFormat('en-US')
const dateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})

function Listing({row,installed}) {
  const [expanded,setExpanded]=useState(false)
  const [copied,setCopied]=useState('')
  const [failed,setFailed]=useState('')
  const values=installText(row)
  useEffect(()=>{
    if(!copied)return
    const timer=setTimeout(()=>setCopied(''),1800)
    return ()=>clearTimeout(timer)
  },[copied])
  if(!values)return null
  const copy=async kind=>{
    setFailed('')
    try {
      await navigator.clipboard.writeText(values[kind])
      setCopied(kind)
    } catch {
      setExpanded(true)
      setFailed(kind)
    }
  }
  const copyButton=(kind,label)=><button className={'ss-market-copy ss-copy-'+kind}
      onClick={()=>copy(kind)} aria-label={label+' for '+row.source+' / '+row.slug}
      title={values[kind]} data-copied={copied===kind}>
    <Icon name={copied===kind?'tick':'copy'} size={16}/>
    <span role="status">{copied===kind?'Copied':label}</span>
  </button>
  return <li className="ss-listing">
    <div className="ss-listing-row">
      <button className="ss-listing-name" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        <span className="ss-rank" data-rank={row.rank}>{row.rank}</span>
        <Artwork name={row.slug}/>
        <span className="ss-listing-title">
          <strong>{row.slug}</strong>
          <span>{row.source}{installed&&<em><Icon name="tick" size={13}/>In library</em>}</span>
        </span>
        <Icon name="more" size={16}/>
      </button>
      <span className="ss-installs">{fmt.format(row.installs)}<small> installs</small></span>
      {copyButton('repo','Copy repo')}
    </div>
    {expanded&&<div className="ss-market-details">
      <div><span>GitHub repository</span><code>{values.repo}</code></div>
      <div><span>Install just this skill with the skills CLI</span>
        <div className="ss-install-command"><code>{values.command}</code>{copyButton('command','Copy command')}</div>
      </div>
      {failed&&<p role="alert">Couldn’t access the clipboard. Select the {failed==='repo'?'URL':'command'} above to copy it manually.</p>}
      <p>Review the repository before installing. Copying a link or command makes no changes to your agents.</p>
    </div>}
  </li>
}

function Ranking({ranking,fetchBoard,sample,query,installed}) {
  const [board,setBoard]=useState(()=>fetchBoard?cachedBoard(ranking):{rows:sample})
  const [loading,setLoading]=useState(()=>!!fetchBoard&&!fresh(board))
  const [error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  const [limit,setLimit]=useState(30)
  useEffect(()=>{
    if(!fetchBoard||(!attempt&&fresh(board)))return
    let active=true
    setLoading(true)
    setError('')
    loadBoard(ranking,fetchBoard).then(next=>{
      if(active)setBoard(next)
    }).catch(err=>{
      if(active)setError(typeof err==='string'?err:'Unable to update the leaderboard. Please try again.')
    }).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[attempt,fetchBoard,ranking])
  useEffect(()=>setLimit(30),[query])
  const rows=useMemo(()=>searchBoard(board?.rows||[],query),[board,query])
  return <>
    <div className="ss-market-meta">
      <span role="status">
        {board&&<strong>{fmt.format(rows.length)} GitHub {rows.length===1?'skill':'skills'} · </strong>}
        {fetchBoard?'skills.sh':'Sample rankings'}
        {loading?(board?' · Updating…':' · Loading rankings…'):board?.time&&
          (error?' · Last saved ':' · Fetched ')+dateFormat.format(board.time)}
      </span>
      {fetchBoard&&<button disabled={loading} onClick={()=>setAttempt(n=>n+1)}><Icon name="refresh" size={15}/>{error?'Retry':'Refresh'}</button>}
    </div>
    {error&&<p className="ss-market-error" role="alert">{error}{board?' Showing the last saved ranking.':''}</p>}
    {loading&&!board&&<div className="ss-market-loading" aria-hidden="true">{[0,1,2,3].map(i=><span key={i}/>)}</div>}
    {board&&rows.length>0&&<ol className="ss-listings" aria-label={ranking==='trending'?'Trending skills in the last 24 hours':'All-time skills'}>
      {rows.slice(0,limit).map(row=><Listing key={row.source+'/'+row.slug} row={row}
        installed={installed.has((row.source+'/'+row.slug).toLowerCase())}/>)}
    </ol>}
    {board&&rows.length===0&&<p className="ss-check-empty">No matching skills in this ranking. Try another skill name or GitHub owner.</p>}
    {rows.length>limit&&<button className="ss-next" onClick={()=>setLimit(n=>n+30)}>Show {Math.min(30,rows.length-limit)} more<Icon name="more"/></button>}
    {board&&<p className="ss-market-note">GitHub skills only. Rank numbers follow skills.sh. Select a skill to see its install command.</p>}
  </>
}

export default function Marketplace({fetchBoard,sample,items,back}) {
  const [ranking,setRanking]=useState('trending')
  const [query,setQuery]=useState('')
  const input=useRef(null)
  const installed=useMemo(()=>installedKeys(items),[items])
  useEffect(()=>{
    const key=e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      } else if(e.key==='Escape') {
        if(query)setQuery('')
        else back()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[query,back])
  return <section className="ss-market" aria-label="Skills marketplace">
    <div className="ss-market-head">
      <h2><Icon name="store" size={25}/>Marketplace</h2>
      <button className="ss-back" onClick={back}><Icon name="arrow"/>Back to library</button>
    </div>
    <div className="ss-market-tools">
      <label className="ss-search">
        <Icon name="search" size={20}/>
        <input aria-label="Search marketplace" placeholder="Search this ranking by skill or repo…" value={query} ref={input} onChange={e=>setQuery(e.target.value)}/>
        {query?<button aria-label="Clear marketplace search" onClick={()=>{setQuery('');input.current.focus()}}><Icon name="close"/></button>:<kbd>⌘ K</kbd>}
      </label>
      {fetchBoard&&<div className="ss-market-switch" role="group" aria-label="Install rankings">
        <button aria-pressed={ranking==='trending'} onClick={()=>setRanking('trending')}><Icon name="trend" size={17}/>Trending · 24h</button>
        <button aria-pressed={ranking==='all-time'} onClick={()=>setRanking('all-time')}>All time</button>
      </div>}
    </div>
    <Ranking key={ranking} {...{ranking,fetchBoard,sample,query,installed}}/>
  </section>
}
