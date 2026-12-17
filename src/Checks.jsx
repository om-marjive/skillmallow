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

export default function Checks({groups,open,back,builtIns,include,scanning,partial}) {
  return <section className="ss-checks" aria-label="Library checks">
    <div className="ss-check-head">
      <button className="ss-back" onClick={back}><Icon name="arrow"/>Back to library</button>
      <label><input type="checkbox" checked={builtIns} onChange={include}/> Include built-in skills</label>
    </div>
    <h2>Duplicates <span>{groups.length}</span></h2>
    <p>Separate copies of the same instructions. Linked folders and repeated OpenBot assignments count once.</p>
    <div className="ss-findings" aria-live="polite">
      {groups.map(g=><Duplicate key={g.key} group={g} open={open}/>)}
      {!groups.length&&<p className="ss-check-empty">{scanning?'Checking skills…':partial?'No duplicates in the readable files. See scan warnings above.':'No duplicate copies found.'}</p>}
    </div>
  </section>
}
