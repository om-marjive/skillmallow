import React from 'react'
import {agents} from './inventory.mjs'
import {Icon, Mark} from './Icons'

export function CheckButton({count, active, toggle}) {
  return <button className="ss-check-toggle" aria-pressed={active} onClick={toggle}>
    <Icon name="checklist"/> Checks <span>{count}</span>
  </button>
}

function Location({loc, open}) {
  return <div className="ss-check-place">
    <div>
      <strong><Mark id={loc.provider} size={17}/>{agents[loc.provider]}{loc.workspace && ' · '+loc.workspace}
        {loc.disabled && <span className="ss-disabled">Disabled</span>}
      </strong>
      <code>{loc.path}</code>
    </div>
    <button onClick={()=>open(loc.itemKey)} aria-label={'Inspect '+loc.name+' in '+(loc.workspace||agents[loc.provider])}>Inspect <Icon name="right" size={15}/></button>
  </div>
}

function Duplicate({group,open}) {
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

export default function Checks({groups,links,category,select,open,back,builtIns,include,scanning,partial}) {
  const sections={
    duplicates:{title:'Duplicates',entries:groups,description:'Separate copies of the same instructions. Linked folders and repeated OpenBot assignments count once.'},
    links:{title:'Broken links',entries:links,description:'Checks skill folders, SKILL.md files and local Markdown links. Use Check URL on a supported source to check it online.'}
  }
  const current=sections[category]
  return <section className="ss-checks" aria-label="Library checks">
    <div className="ss-check-head">
      <button className="ss-back" onClick={back}><Icon name="arrow"/>Back to library</button>
      <label><input type="checkbox" checked={builtIns} onChange={include}/> Include built-in skills</label>
    </div>
    <div className="ss-categories" role="group" aria-label="Check type">
      {Object.entries(sections).map(([key,section])=><button key={key} data-check={key}
        onClick={()=>select(key)} aria-pressed={category===key}>{section.title} <span>{section.entries.length}</span></button>)}
    </div>
    <p>{current.description}</p>
    <div className="ss-findings" aria-live="polite">
      {current.entries.map(g=>category==='duplicates'?<Duplicate key={g.key} group={g} open={open}/>:<BrokenLink key={g.key} finding={g}/>)}
      {!current.entries.length&&<p className="ss-check-empty">{scanning?'Checking skills…':partial?'No findings in the readable files. See scan warnings above.':category==='links'?'No broken local links found.':'No duplicate copies found.'}</p>}
    </div>
  </section>
}
