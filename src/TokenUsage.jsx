import React,{useState} from 'react'
import {tokenLabel,budgetLabel} from './tokens.mjs'
import {Icon} from './Icons'

export default function TokenUsage({tokens}){
  const [budget,setBudget]=useState(128000)
  if(!Number.isSafeInteger(tokens))return null
  return <details className="ss-storage-detail ss-token-detail">
    <summary>
      <Icon name="layers" size={22}/>
      <span><strong>≈ {tokenLabel(tokens)}</strong>
        <small>Full SKILL.md · {budgetLabel(tokens,budget)} of a {budget.toLocaleString('en-US')}-token context</small></span>
      <Icon name="more"/>
    </summary>
    <div className="ss-storage-folders">
      <label>Context size
        <select value={budget} onChange={e=>setBudget(Number(e.target.value))}>
          {[8192,32768,64000,128000,200000,1000000].map(n=><option key={n} value={n}>{tokenLabel(n)}</option>)}
        </select>
      </label>
      <progress value={Math.min(tokens,budget)} max={budget} aria-label="Estimated context share"/>
      <p>Counted locally with o200k_base, including front matter. Supporting files and conversation history are excluded. Agents can load only part of a skill or use another tokenizer.</p>
    </div>
  </details>
}
