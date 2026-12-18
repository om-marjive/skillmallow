import {shortcut} from './platform.mjs'
import React, {useEffect, useMemo, useRef, useState} from 'react'
import {Artwork,Icon} from './Icons'
import {InstallButton} from './SkillActions'
import {cachedBoard,catalogRanking,fresh,githubResults,groupBoard,cloneUrl,installedKeys,loadBoard,rankBoard,repoUrl,searchBoard} from './market.mjs'

const fmt=new Intl.NumberFormat('en-US')
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1})
const dateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})

const skillCount=n=>fmt.format(n)+(n===1?' skill':' skills')
const repoCount=n=>fmt.format(n)+(n===1?' repo':' repos')

function CopyRepo({url,source,onFailure}) {
  const [copied,setCopied]=useState(false)
  useEffect(()=>{
    if(!copied)return
    const timer=setTimeout(()=>setCopied(false),1800)
    return ()=>clearTimeout(timer)
  },[copied])
  const copy=async()=>{
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      onFailure(false)
    } catch {
      setCopied(false)
      onFailure(true)
    }
  }
  return <button className="ss-market-copy ss-copy-repo" onClick={copy}
      aria-label={'Copy repo for '+source} title={url} data-copied={copied}>
    <Icon name={copied?'tick':'copy'} size={16}/>
    <span role="status">{copied?'Copied':'Copy repo'}</span>
  </button>
}

function OpenRepo({source,page,openRepo,onFailure}) {
  const [pending,setPending]=useState(false)
  const label='Open '+source+' on GitHub'
  const props={className:'ss-market-open',title:label,'aria-label':label}
  const content=<><span>GitHub</span><Icon name="external" size={16}/></>
  if(!openRepo)return <a {...props} href={page} target="_blank" rel="noopener noreferrer">{content}</a>
  const open=async()=>{
    setPending(true)
    onFailure(false)
    try {
      await openRepo(source)
    } catch {
      onFailure(true)
    } finally {
      setPending(false)
    }
  }
  return <button {...props} onClick={open} disabled={pending}>{content}</button>
}

function InLibrary({count}) {
  return <em className="ss-in-library"><Icon name="tick" size={13}/>{count?count+' in library':'In library'}</em>
}

function Skill({row,installed}) {
  return <li className="ss-repo-skill">
    <span className="ss-skill-name">{row.slug}{installed&&<InLibrary/>}</span>
    <span className="ss-install-actions"><span className="ss-skill-installs" title={'Install rank #'+row.rank}>{fmt.format(row.installs)} installs</span>
      <InstallButton source={row.source} slug={row.slug} installed={installed}/></span>
  </li>
}

function SkillNames({source,fetchBoard,inLibrary,github}) {
  const [result,setResult]=useState(null)
  const [limit,setLimit]=useState(github?12:100)
  useEffect(()=>{
    let active=true
    fetchBoard(github?'github-skills':'members',source).then(data=>{
      if(active)setResult(github?data:{names:data})
    }).catch(error=>{
      if(active)setResult({error:typeof error==='string'?error:'Skill names are unavailable. You can still copy this repo.'})
    })
    return ()=>{active=false}
  },[source,fetchBoard,github])
  if(!result)return <p role="status">Loading skill names…</p>
  if(result.error)return <p role="alert">{result.error}</p>
  const {names,truncated}=result
  if(!names.length)return <p role="status">{truncated?'GitHub returned a partial file list with no SKILL.md files.':
    'No SKILL.md files found on the default branch.'}</p>
  return <>
    {github&&<p role="status">{fmt.format(names.length)} distinct skill folder {names.length===1?'name':'names'}{truncated?' · Partial list':''}</p>}
    <ul className="ss-repo-skills" aria-label={'Skills in '+source}>
      {names.slice(0,limit).map(slug=><li className="ss-repo-skill" key={slug}>
        <span className="ss-skill-name">{slug}{inLibrary({slug})&&<InLibrary/>}</span>
        <InstallButton source={source} slug={slug} installed={inLibrary({slug})}/>
      </li>)}
    </ul>
    {limit<names.length&&<button className="ss-repo-more" onClick={()=>setLimit(n=>n+24)}>
      Show {Math.min(24,names.length-limit)} more<Icon name="more" size={16}/>
    </button>}
  </>
}

function Listing({repo,installed,byStars,period,apps,fetchBoard,openRepo}) {
  const github=period==='github'
  const growth=period==='monthly'||(apps&&period==='daily')
  const windowName=period==='daily'?'24h':'30d'
  const {key,rank,source,stars,skills,matches}=repo
  const filtered=matches.length<skills.length
  const [expanded,setExpanded]=useState(filtered)
  const [limit,setLimit]=useState(8)
  const [failed,setFailed]=useState(false)
  const [openFailed,setOpenFailed]=useState(false)
  const top=skills[0]
  const url=cloneUrl(repo)
  const page=repoUrl(repo)
  if(!url)return null
  const inLibrary=row=>installed.has(key+'/'+row.slug.toLowerCase())
  const local=matches.filter(inLibrary).length
  const preview=matches.slice(0,3).map(row=>row.slug).join(' · ')||repo.description
  const more=matches.length-limit
  return <li className="ss-listing">
    <div className="ss-listing-row">
      <button className="ss-listing-name" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {!github&&<span className="ss-rank" data-rank={rank}>{rank??'—'}</span>}
        <Artwork name={top?.slug||source}/>
        <span className="ss-listing-title">
          <span className="ss-repo-title">
            <strong>{source}</strong>
            {top&&<span className="ss-skill-count">{filtered?matches.length+' of ':''}{skillCount(skills.length)}</span>}
            {local>0&&<InLibrary count={skills.length>1?local:0}/>}
          </span>
          {!expanded&&<span className="ss-repo-preview">{preview}</span>}
        </span>
        <Icon name="more" size={16}/>
      </button>
      <div className="ss-market-counts" data-stars={byStars&&!growth}>
        <span className="ss-repo-stars" title={'GitHub stars for '+source}>
          <Icon name="star" size={15} filled/>
          {stars==null?'—':(apps&&growth?compact:fmt).format(stars)}<span className="ss-sr">{stars==null?'Stars unavailable':' GitHub stars'}</span>
        </span>
        {growth?<span className="ss-gain" title={'Stars gained over '+windowName}>
          {repo.estimated?(apps?'≈ ':'Est. '):''}+{(apps?compact:fmt).format(repo.gain)} in {windowName}
        </span>:
          top&&<span title={top.slug}>{skills.length>1?'Top skill · ':''}{fmt.format(top.installs)} installs</span>}
      </div>
      <div className="ss-repo-actions">
        <CopyRepo url={url} source={source}
          onFailure={error=>{setFailed(error);if(error)setExpanded(true)}}/>
        <OpenRepo {...{source,page,openRepo}} onFailure={setOpenFailed}/>
      </div>
    </div>
    {openFailed&&<div className="ss-market-details ss-open-error" role="alert">
      <p>Couldn’t open GitHub. Paste this link into your browser.</p><code>{page}</code>
    </div>}
    {expanded&&<div className="ss-market-details">
      {failed&&<div><p role="alert">Couldn’t access the clipboard. Select this URL to copy it manually.</p><code>{url}</code></div>}
      {github&&!apps&&<div className="ss-app-details"><p>{repo.description}</p></div>}
      {apps?<div className="ss-app-details"><p>{repo.description}</p>{!failed&&<code>{url}</code>}</div>:
        !top&&fetchBoard?<SkillNames {...{source,fetchBoard,inLibrary,github}}/>:<ul className="ss-repo-skills" aria-label={'Skills in '+source}>
        {matches.slice(0,limit).map(row=><Skill key={row.slug} row={row} installed={inLibrary(row)}/>)}
      </ul>}
      {more>0&&<button className="ss-repo-more" onClick={()=>setLimit(n=>n+8)}>
        Show {Math.min(8,more)} more {more===1?'skill':'skills'}<Icon name="more" size={16}/>
      </button>}
    </div>}
  </li>
}

const periods={global:'Global Top 30',monthly:'Trending · 30d',daily:'Trending · 24h'}

function Ranking({apps,period,ranking,fetchBoard,openRepo,sample,query,installed,byStars,setByStars}) {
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
  useEffect(()=>setLimit(30),[query,byStars,period])
  const monthly=period==='monthly'
  const daily=!apps&&period==='daily'
  const repos=useMemo(()=>groupBoard(board?.rows||[]),[board])
  const unavailable=daily&&!!board&&repos.every(repo=>repo.stars==null)
  const sortStars=!daily||(byStars&&!unavailable)
  const ranked=useMemo(()=>{
    if(!board)return []
    if(board.repos)return catalogRanking(board,period)
    return rankBoard(repos,sortStars)
  },[board,period,repos,sortStars])
  const results=useMemo(()=>searchBoard(ranked,query),[ranked,query])
  const missing=results.filter(repo=>repo.stars==null).length
  const source=!fetchBoard?'Sample rankings':apps?(period==='global'?'GitHub':'OSS Today'):daily?'skills.sh':'The Skill Leaderboard'
  const metric=monthly?'Stars gained in 30 days':apps&&period==='daily'?'Stars gained in 24 hours':
    daily&&!sortStars?'24h installs':'GitHub stars'
  return <>
    <div className="ss-market-meta">
      <span role="status">
        {board&&<strong>{repoCount(results.length)} · {metric} · </strong>}
        {source}
        {loading?(board?' · Updating…':' · Loading rankings…'):board?.time&&
          (error?' · Last saved '+dateFormat.format(board.time):' · '+(board.date||dateFormat.format(board.time)))}
      </span>
      <div className="ss-market-order" role="group" aria-label="Ranking controls">
        {daily&&<>
          <button aria-pressed={!sortStars} title="Order by each repo’s top skill over 24 hours" onClick={()=>setByStars(false)}>Installs</button>
          <button aria-pressed={sortStars} title="Total stars for repositories trending in the last 24 hours"
            disabled={unavailable} onClick={()=>setByStars(true)}>
            <Icon name="star" size={15} filled={sortStars}/>GitHub stars
          </button>
        </>}
        {fetchBoard&&<button disabled={loading} onClick={()=>setAttempt(n=>n+1)}><Icon name="refresh" size={15}/>{error?'Retry':'Refresh'}</button>}
      </div>
    </div>
    {error&&<p className="ss-market-error" role="alert">{error}{board?' Showing the last saved ranking.':''}</p>}
    {!loading&&missing>0&&<p className="ss-market-missing" role="status">{unavailable?
      'GitHub stars unavailable. Showing install ranks until you refresh.':
      'Star counts unavailable for '+repoCount(missing)+'.'+(sortStars?' Unranked repos appear last.':'')}</p>}
    {loading&&!board&&<div className="ss-market-loading" aria-hidden="true">{[0,1,2,3].map(i=><span key={i}/>)}</div>}
    {board&&results.length>0&&<ol className="ss-listings" aria-label={periods[period]}>
      {results.slice(0,limit).map(repo=><Listing key={period+' '+repo.key+' '+query} byStars={sortStars} {...{repo,installed,period,apps,fetchBoard,openRepo}}/>)}
    </ol>}
    {board&&results.length===0&&<p className="ss-check-empty">No matching {apps?'apps':'skills'} in this ranking. {fetchBoard?'Press Enter to search GitHub.':'Try another name.'}</p>}
    {results.length>limit&&<button className="ss-next" onClick={()=>setLimit(n=>n+30)}>Show {Math.min(30,results.length-limit)} more {results.length-limit===1?'repo':'repos'}<Icon name="more"/></button>}
    {board&&<p className="ss-market-note">{apps?
      (period==='global'?'Global ranks use GitHub stars for projects identified as apps by their descriptions.':
        'Ranked by star gains among apps tracked by OSS Today. The ≈ symbol marks rounded gains.'):
      (monthly?'Est. marks estimated gains.':daily?'Daily installs reflect the top skill in each repo.':'Global ranks use lifetime stars in The Skill Leaderboard catalog.')}</p>}
  </>
}

function GitHubResults({lookup,apps,fetchBoard,openRepo,installed,clear}) {
  const [limit,setLimit]=useState(20)
  const {pending,error,results=[]}=lookup
  const suggested=results.filter(repo=>repo.suggested).length
  const firstPage=suggested||results.length
  const [all,setAll]=useState(false)
  const count=all?results.length:firstPage
  const more=count-limit
  return <>
    <div className="ss-market-meta">
      <span role="status">{pending?'Searching GitHub…':error?'GitHub search':
        <><strong>{repoCount(count)} · GitHub</strong>{count>1&&(suggested?
          (apps?' · Likely apps first':' · Likely skill repos first'):' · All repository matches')}</>}</span>
      <button onClick={clear}><Icon name="arrow" size={15}/>Back to rankings</button>
    </div>
    {pending?<div className="ss-market-loading" aria-hidden="true">{[0,1,2].map(i=><span key={i}/>)}</div>:
      error?<p className="ss-market-error" role="alert">{error}</p>:
      !count?<p className="ss-check-empty">No public GitHub repositories found. Try another name or paste a repository link.</p>:
      <ol className="ss-listings" aria-label="GitHub search results">
        {results.slice(0,Math.min(limit,count)).map(repo=>
          <Listing key={repo.key} period="github" byStars {...{repo,installed,apps,fetchBoard,openRepo}}/>)}
      </ol>}
    {more>0?<button className="ss-next" onClick={()=>setLimit(n=>n+20)}>
      Show {Math.min(20,more)} more {more===1?'repo':'repos'}<Icon name="more"/></button>:
      count<results.length&&<button className="ss-next" onClick={()=>{setAll(true);setLimit(count+20)}}>
        Show other GitHub matches ({results.length-count})<Icon name="more"/></button>}
  </>
}

export default function Marketplace({fetchBoard,openRepo,sample,items,back}) {
  const [period,setPeriod]=useState('global')
  const [apps,setApps]=useState(false)
  const ranking=apps?'apps-'+period:period==='daily'?'trending':'catalog'
  const [byStars,setByStars]=useState(false)
  const [query,setQuery]=useState('')
  const [lookup,setLookup]=useState(null)
  const input=useRef(null)
  const installed=useMemo(()=>installedKeys(items),[items])
  const edit=value=>{setQuery(value);setLookup(null)}
  const clear=()=>{edit('');input.current?.focus()}
  const search=async kind=>{
    const pending={pending:true}
    setLookup(pending)
    // Clearing the field or starting another search invalidates this request.
    const finish=result=>setLookup(current=>current===pending?result:current)
    try {
      const rows=await fetchBoard('github-search',{query:query.trim(),apps:kind})
      finish({results:githubResults(rows)})
    } catch(error) {
      finish({error:typeof error==='string'?error:'Couldn’t load GitHub results. Try again.'})
    }
  }
  const chooseKind=kind=>{
    if(kind===apps)return
    setApps(kind)
    if(lookup)search(kind)
  }
  useEffect(()=>{
    const key=e=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      } else if(e.key==='Escape') {
        if(query)clear()
        else back()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[query,back])
  return <section className="ss-market" aria-label="Marketplace">
    <div className="ss-market-head">
      <div className="ss-market-heading">
        <h2><Icon name="store" size={25}/>Marketplace</h2>
        {fetchBoard&&<div className="ss-market-switch ss-market-kind" role="group" aria-label="Browse">
          <button aria-pressed={!apps} onClick={()=>chooseKind(false)}><Icon name="layers" size={16}/>Skills</button>
          <button aria-pressed={apps} onClick={()=>chooseKind(true)}><Icon name="grid" size={16}/>Apps</button>
        </div>}
      </div>
      <button className="ss-back" onClick={back}><Icon name="arrow"/>Back to library</button>
    </div>
    <div className="ss-market-tools">
      <form className="ss-search ss-market-search" role="search" onSubmit={event=>{
        event.preventDefault()
        if(fetchBoard&&query.trim()&&!lookup?.pending)search(apps)
      }}>
        <Icon name="search" size={20}/>
        <input aria-label="Search marketplace" placeholder={fetchBoard?'Name or GitHub repo link…':'Search this ranking by skill or repo…'}
          autoComplete="off" spellCheck={false} value={query} ref={input} onChange={e=>edit(e.target.value)}/>
        {query?<button type="button" aria-label="Clear marketplace search" onClick={clear}><Icon name="close"/></button>:<kbd>{shortcut}</kbd>}
        {fetchBoard&&<button className="ss-search-github" type="submit" disabled={!query.trim()||lookup?.pending}
          title="Search public repositories on GitHub (Enter)">Search GitHub</button>}
      </form>
      {fetchBoard&&<div className="ss-market-switch" role="group" aria-label="Ranking period">
        {Object.entries(periods).map(([id,label])=><button key={id} aria-pressed={!lookup&&period===id}
          onClick={()=>{if(lookup)edit('');setPeriod(id)}}>{id==='global'?<Icon name="star" size={16} filled/>:<Icon name="trend" size={16}/>}{label}</button>)}
      </div>}
    </div>
    {lookup?<GitHubResults key={String(apps)+String(lookup.pending)} {...{lookup,apps,fetchBoard,openRepo,installed,clear}}/>:
      <Ranking key={ranking} {...{apps,period,ranking,fetchBoard,openRepo,sample,query,installed,byStars,setByStars}}/>}
  </section>
}
