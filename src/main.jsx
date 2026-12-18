import React from 'react'
import { createRoot } from 'react-dom/client'
import { isTauri, invoke } from '@tauri-apps/api/core'
import '@fontsource/bagel-fat-one/latin-400.css'
import '@fontsource-variable/figtree'
import './shelf.css'
import App from './App'

const root=document.getElementById('skillmallow-root')
const app=createRoot(root)
if(isTauri()){
  const scan=()=>invoke('scan_skills')
  const fetchBoard=(ranking,source)=>{
    if(ranking==='github-search')return invoke('search_github',source)
    if(ranking==='github-skills')return invoke('github_skills',{source})
    if(ranking.startsWith('apps-'))return invoke('marketplace_apps',{period:ranking.slice(5)})
    if(ranking==='catalog')return invoke('marketplace_catalog')
    if(ranking==='members')return invoke('marketplace_members',{source})
    return invoke('marketplace',{ranking})
  }
  const manager={
    review:(source,slug,folder)=>invoke('review_install',{source,slug,folder}),
    install:(id,agent)=>invoke('install_skill',{id,agent}),
    update:(id,source,expected)=>invoke('skill_update',{id,source,expected}),
    security:id=>invoke('scan_security',{id}),
    enable:(id,enabled)=>invoke('set_skill_enabled',{id,enabled}),
    uninstall:id=>invoke('uninstall_skill',{id})
  }
  const openSkill=(id,action)=>invoke('open_skill',{id,action})
  const openRepo=source=>invoke('open_repo',{source})
  let initial={}
  try { initial=JSON.parse(localStorage.getItem('ss-prefs')) || {} } catch {}
  const remember=({stars,layout,builtIns,largest})=>{
    try { localStorage.setItem('ss-prefs',JSON.stringify({stars,layout,builtIns,largest})) } catch {}
  }
  app.render(<App manager={manager} scan={scan} fetchBoard={fetchBoard} openRepo={openRepo} openSkill={openSkill} checkSource={url=>invoke('check_source',{url})} initial={initial} remember={remember}/>)
} else {
  import('./demo.mjs').then(({demo})=>app.render(<App demo={demo}/>))
}
