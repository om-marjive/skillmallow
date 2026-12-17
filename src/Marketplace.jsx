import React, {useEffect, useMemo, useRef, useState} from 'react'
import {Artwork,Icon} from './Icons'
import {cachedBoard,fresh,groupBoard,installedKeys,installText,loadBoard,rankBoard,searchBoard} from './market.mjs'

const fmt=new Intl.NumberFormat('en-US')
const dateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})

const skillCount=n=>fmt.format(n)+(n===1?' skill':' skills')
const repoCount=n=>fmt.format(n)+(n===1?' repo':' repos')

function CopyButton({kind,label,value,target,onFailure}) {
  const [copied,setCopied]=useState(false)
  useEffect(()=>{
    if(!copied)return
    const timer=setTimeout(()=>setCopied(false),1800)
    return ()=>clearTimeout(timer)
  },[copied])
  const copy=async()=>{
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      onFailure(false)
    } catch {
      setCopied(false)
      onFailure(true)
    }
  }
  return <button className={'ss-market-copy ss-copy-'+kind} onClick={copy}
      aria-label={label+' for '+target} title={value} data-copied={copied}>
    <Icon name={copied?'tick':'copy'} size={16}/>
    <span role="status">{copied?'Copied':label}</span>
  </button>
}

function InLibrary({count}) {
  return <em className="ss-in-library"><Icon name="tick" size={13}/>{count?count+' in library':'In library'}</em>
}

function Skill({row,installed}) {
  const [show,setShow]=useState(false)
  const [failed,setFailed]=useState(false)
  const values=installText(row)
  if(!values)return null
  return <li className="ss-repo-skill">
    <button className="ss-skill-command" aria-expanded={show} onClick={()=>setShow(!show)}
      title="View install command">
      <Icon name="right" size={15}/><span>{row.slug}</span>
      {installed&&<InLibrary/>}
    </button>
    <span className="ss-skill-installs" title={'Install rank #'+row.rank}>{fmt.format(row.installs)} installs</span>
    <CopyButton kind="command" label="Copy command" value={values.command} target={row.source+' / '+row.slug}
      onFailure={error=>{setFailed(error);if(error)setShow(true)}}/>
    {show&&<div className="ss-install-command">
      <code>{values.command}</code>
      {failed&&<p role="alert">Couldn’t access the clipboard. Select the command above to copy it manually.</p>}
    </div>}
  </li>
}

function Listing({repo,installed,byStars}) {
  const {key,rank,source,stars,skills,matches}=repo
  const filtered=matches.length<skills.length
  const [expanded,setExpanded]=useState(filtered)
  const [limit,setLimit]=useState(8)
  const [failed,setFailed]=useState(false)
  const top=skills[0]
  const values=installText(top)
  if(!values)return null
  const inLibrary=row=>installed.has(key+'/'+row.slug.toLowerCase())
  const local=matches.filter(inLibrary).length
  const preview=matches.slice(0,3).map(row=>row.slug).join(' · ')
  const more=matches.length-limit
  return <li className="ss-listing">
    <div className="ss-listing-row">
      <button className="ss-listing-name" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        <span className="ss-rank" data-rank={rank}>{rank??'—'}</span>
        <Artwork name={top.slug}/>
        <span className="ss-listing-title">
          <span className="ss-repo-title">
            <strong>{source}</strong>
            <span className="ss-skill-count">{filtered?matches.length+' of ':''}{skillCount(skills.length)}</span>
            {local>0&&<InLibrary count={skills.length>1?local:0}/>}
          </span>
          {!expanded&&<span className="ss-repo-preview">{preview}</span>}
        </span>
        <Icon name="more" size={16}/>
      </button>
      <div className="ss-market-counts" data-stars={byStars}>
        <span className="ss-repo-stars" title={'GitHub stars for '+source}>
          <Icon name="star" size={15} filled/>
          {stars==null?'—':fmt.format(stars)}<span className="ss-sr">{stars==null?'Stars unavailable':' GitHub stars'}</span>
        </span>
        <span title={top.slug}>{skills.length>1?'Top skill · ':''}{fmt.format(top.installs)} installs</span>
      </div>
      <CopyButton kind="repo" label="Copy repo" value={values.repo} target={source}
        onFailure={error=>{setFailed(error);if(error)setExpanded(true)}}/>
    </div>
    {expanded&&<div className="ss-market-details">
      {failed&&<div><p role="alert">Couldn’t access the clipboard. Select this URL to copy it manually.</p><code>{values.repo}</code></div>}
      <ul className="ss-repo-skills" aria-label={'Skills in '+source}>
        {matches.slice(0,limit).map(row=><Skill key={row.slug} row={row} installed={inLibrary(row)}/>)}
      </ul>
      {more>0&&<button className="ss-repo-more" onClick={()=>setLimit(n=>n+8)}>
        Show {Math.min(8,more)} more {more===1?'skill':'skills'}<Icon name="more" size={16}/>
      </button>}
      <p>Select a skill to preview its install command. Review the repository before installing.</p>
    </div>}
  </li>
}

function Ranking({ranking,fetchBoard,sample,query,installed,byStars,setByStars}) {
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
  useEffect(()=>setLimit(30),[query,byStars])
  const repos=useMemo(()=>groupBoard(board?.rows||[]),[board])
  const unavailable=!!board&&repos.every(repo=>repo.stars==null)
  const sortStars=byStars&&!unavailable
  const ranked=useMemo(()=>rankBoard(repos,sortStars),[repos,sortStars])
  const results=useMemo(()=>searchBoard(ranked,query),[ranked,query])
  const matches=results.reduce((sum,repo)=>sum+repo.matches.length,0)
  const missing=results.filter(repo=>repo.stars==null).length
  return <>
    <div className="ss-market-meta">
      <span role="status">
        {board&&<strong>{skillCount(matches)} across {repoCount(results.length)} · </strong>}
        {fetchBoard?'skills.sh':'Sample rankings'}
        {loading?(board?' · Updating…':' · Loading rankings…'):board?.time&&
          (error?' · Last saved ':' · Fetched ')+dateFormat.format(board.time)}
      </span>
      <div className="ss-market-order" role="group" aria-label="Rank repositories by">
        <span>Rank by</span>
        <button aria-pressed={sortStars} title="Total stars for each repository. Install rank breaks ties."
          disabled={unavailable} onClick={()=>setByStars(true)}>
          <Icon name="star" size={15} filled={sortStars}/>GitHub stars
        </button>
        <button aria-pressed={!sortStars} title="Order repos by their highest-ranked skill on skills.sh" onClick={()=>setByStars(false)}>Installs</button>
        {fetchBoard&&<button disabled={loading} onClick={()=>setAttempt(n=>n+1)}><Icon name="refresh" size={15}/>{error?'Retry':'Refresh'}</button>}
      </div>
    </div>
    {error&&<p className="ss-market-error" role="alert">{error}{board?' Showing the last saved ranking.':''}</p>}
    {!loading&&missing>0&&<p className="ss-market-missing" role="status">{unavailable?
      'GitHub stars unavailable. Showing install ranks until you refresh.':
      'Star counts unavailable for '+repoCount(missing)+'.'+(sortStars?' Unranked repos appear last.':'')}</p>}
    {loading&&!board&&<div className="ss-market-loading" aria-hidden="true">{[0,1,2,3].map(i=><span key={i}/>)}</div>}
    {board&&results.length>0&&<ol className="ss-listings" aria-label={ranking==='trending'?'Repositories with trending skills in the last 24 hours':'All-time skill repositories'}>
      {results.slice(0,limit).map(repo=><Listing key={repo.key+' '+query} repo={repo} byStars={sortStars} installed={installed}/>)}
    </ol>}
    {board&&results.length===0&&<p className="ss-check-empty">No matching skills in this ranking. Try another skill name or GitHub owner.</p>}
    {results.length>limit&&<button className="ss-next" onClick={()=>setLimit(n=>n+30)}>Show {Math.min(30,results.length-limit)} more {results.length-limit===1?'repo':'repos'}<Icon name="more"/></button>}
    {board&&<p className="ss-market-note">Select a repository to browse its listed skills. {sortStars?'The top skill’s install rank breaks ties.':'Repos follow the install rank of their top skill on skills.sh.'}</p>}
  </>
}

export default function Marketplace({fetchBoard,sample,items,back}) {
  const [ranking,setRanking]=useState('trending')
  const [byStars,setByStars]=useState(true)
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
    <Ranking key={ranking} {...{ranking,fetchBoard,sample,query,installed,byStars,setByStars}}/>
  </section>
}
