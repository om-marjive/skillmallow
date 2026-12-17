import React from 'react'
import {createRoot} from 'react-dom/client'
import App from './App'
import {demo} from './demo.mjs'
import {agents} from './inventory.mjs'

const root=document.getElementById('skill-shelf-root')
function readState(state) {
  const value=state?.privateContent ?? state
  if(value?.version!==1) return {}
  return {
    agent:Object.hasOwn(agents,value.agent)?value.agent:'all',
    query:typeof value.query==='string'?value.query.slice(0,128):'',
    stars:Array.isArray(value.stars)?value.stars.filter(key=>demo.records.some(r=>r.hash===key)):[],
    layout:value.layout==='list'?'list':'grid',
    largest:!!value.largest,
    shared:!!value.shared,missingSource:!!value.missingSource,disabled:!!value.disabled,builtIns:!!value.builtIns,starred:!!value.starred
  }
}
function remember(state){
  window.openai?.setWidgetState?.({
    modelContent:{screen:'Skill Shelf',agent:state.agent,layout:state.layout},
    privateContent:{version:1,...state,query:state.query.slice(0,128)}
  })?.catch(()=>{})
}
function restore(apply){
  const listen=e=>{
    const saved=e.detail?.globals?.widgetState
    if(saved)apply(readState(saved))
  }
  window.addEventListener('openai:set_globals',listen)
  return ()=>window.removeEventListener('openai:set_globals',listen)
}
createRoot(root).render(<App demo={demo} initial={readState(window.openai?.widgetState)} remember={remember} restore={restore}/>)
if(globalThis.Tweak) {
  const design={radius:21}
  const tweak=new Tweak({container:root,onChange(){root.style.setProperty('--ss-corner', design.radius+'px')}})
  tweak.addSlider(design,'radius',{min:8,max:28,unit:'px',label:'Skill corners'})
}
