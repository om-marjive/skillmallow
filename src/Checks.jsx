import React from 'react'
import Security from './Security'
import {agents} from './inventory.mjs'
import {Icon, Mark} from './Icons'

export function CheckButton({count, active, toggle}) {
  return <button className="ss-check-toggle" aria-pressed={active} onClick={toggle}>
    <Icon name="checklist"/> Checks <span>{count}</span>
  </button>
}

function Location({loc, open, compare}) {
  return <div className="ss-check-place">
    <div>
      <strong><Mark id={loc.provider} size={17}/>{agents[loc.provider]}{loc.workspace && ' · '+loc.workspace}
        {loc.disabled && <span className="ss-disabled">Disabled</span>}
      </strong>
      {compare&&<div className="ss-versions">
        <span>{loc.version?'Version '+loc.version:'No declared version'}</span>
        {loc.assignment_version&&<span>Assignment {loc.assignment_version}</span>}
        {loc.hash&&<span title={loc.hash}>SHA-256 {loc.hash.slice(0,10)}</span>}
      </div>}
      {compare&&loc.origin?.url&&<code>{loc.origin.url}</code>}
      <code>{loc.path}</code>
    </div>
    <button data-path={loc.path} onClick={()=>open(loc.itemKey,loc.path)} aria-label={'Inspect '+loc.name+' in '+(loc.workspace||agents[loc.provider])}>Inspect <Icon name="right" size={15}/></button>
  </div>
}

function Duplicate({finding:group,open}) {
  return <details className="ss-finding">
    <summary><Icon name="copy"/><strong>{group.name}</strong><span>{group.copies.length} copies</span><Icon name="more"/></summary>
    <div className="ss-evidence">
      <p>These SKILL.md files are byte-for-byte identical. Supporting files may differ.</p>
      {group.copies.map((locations,index)=><section key={index}>
        <h4>Copy {index+1}{locations.length>1 && ' · '+locations.length+' locations'}</h4>
        {locations.map((loc,i)=><Location key={i} loc={loc} open={open}/>)}
      </section>)}
    </div>
  </details>
}

function BrokenLink({finding}) {
  return <details className="ss-finding">
    <summary><Icon name="unlink"/><strong>{finding.name}</strong><span>{finding.reason}</span><Icon name="more"/></summary>
    <div className="ss-evidence">
      <strong>{finding.providers.map(p=>agents[p]).join(' · ')}{finding.workspace && ' · '+finding.workspace}</strong>
      <h4>{finding.web?'Skill':'Path'}</h4><code>{finding.path}</code>
      {finding.target&&<><h4>{finding.web?'URL':'Target'}</h4><code>{finding.target}</code></>}
      <p className="ss-advice">{finding.web?'Check access to the source before changing its link.':'Restore the missing file or correct its path in the owning agent, then rescan.'}</p>
    </div>
  </details>
}

const reasons={
  version:['Versions differ','These skills declare different versions in SKILL.md. Check which release each agent needs.'],
  assignment:['Assignments differ','OpenBot workspaces have different assignment versions for the same skill ID. Check the versions and enabled states below.'],
  content:['Contents differ','These SKILL.md files differ, but their version labels match or are missing. Compare the instructions before choosing a copy.'],
  source:['Sources differ','These copies point to different sources. They may be separate projects with the same skill name.']
}

function Conflict({finding,open}) {
  const [title,description]=reasons[finding.kind]
  return <details className="ss-finding">
    <summary><Icon name="fork"/><strong>{finding.name}</strong><span>{title}</span><Icon name="more"/></summary>
    <div className="ss-evidence">
      <p>{description}</p>
      {finding.locations.map((loc,i)=><Location key={i} loc={loc} open={open} compare/>)}
    </div>
  </details>
}

export default function Checks({security,items,agent,groups,links,conflicts,category,select,open,back,builtIns,include,scanning,partial}) {
  const sections={
    duplicates:{title:'Duplicates',entries:groups,Finding:Duplicate,empty:'No duplicate copies found.',
      description:'Separate copies of the same instructions. Linked folders and repeated OpenBot assignments count once.'},
    links:{title:'Broken links',entries:links,Finding:BrokenLink,empty:'No broken local links found.',
      description:'Checks skill folders, SKILL.md files and local Markdown links. Use Check URL on a supported source to check it online.'},
    conflicts:{title:'Conflicts',entries:conflicts,Finding:Conflict,empty:'No conflicting versions or differing copies found.',
      description:'Compare versions across agents and OpenBot workspaces. Different contents or sources are flagged for review.'}
  }
  if(security)sections.security={title:'Security',description:'Look for sensitive file access, risky commands and attempts to override instructions. These patterns can miss risks or flag harmless examples. Review the source before trusting a skill.'}
  const current=sections[category]
  const {Finding}=current
  return <section className="ss-checks" aria-label="Library checks">
    <div className="ss-check-head">
      <button className="ss-back" onClick={back}><Icon name="arrow"/>Back to library</button>
      <label><input type="checkbox" checked={builtIns} onChange={include}/> Include built-in skills</label>
    </div>
    <div className="ss-categories" role="group" aria-label="Check type">
      {Object.entries(sections).map(([key,section])=><button key={key} data-check={key}
        onClick={()=>select(key)} aria-pressed={category===key}>{section.title} {section.entries&&<span>{section.entries.length}</span>}</button>)}
    </div>
    <p>{current.description}</p>
    {category==='security'?<Security items={items} agent={agent} scan={security} open={open}/>:<div className="ss-findings" aria-live="polite">
      {current.entries.map(g=><Finding key={g.key} finding={g} open={open}/>)}
      {!current.entries.length&&<p className="ss-check-empty">{scanning?'Checking skills…':partial?'No findings in the readable files. See scan warnings above.':current.empty}</p>}
    </div>}
  </section>
}
