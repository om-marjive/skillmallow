// Illustrative, self-contained browser preview. The desktop entry only reads the local scanner.
export const samples = [
  ['agent-reach', 'Search the web and read posts, issues and discussions across platforms.', ['codex','claude','antigravity']],
  ['apple-design', 'Design native interfaces using Apple’s layout and interaction guidelines.', ['openbot']],
  ['find-skills', 'Find reusable skills for a task before starting from scratch.', ['openbot','claude']],
  ['graphify', 'Map a codebase and explore the connections between its parts.', ['openbot']],
  ['openai-docs', 'Look up OpenAI documentation and examples for an API or model.', ['codex']],
  ['rust-anything', 'Port code to Rust one piece at a time and verify the results.', ['codex','claude']],
  ['skill-creator', 'Create and refine reusable instructions for your coding agents.', ['codex','antigravity']],
  ['writing-prompts', 'Write clear instructions for a specialized agent.', ['openbot']],
  ['review-agent', 'Review a change for bugs and missing tests.', ['codex'], 'Built-in'],
  ['automation', 'Build a scheduled task that runs in a workspace.', ['antigravity'], 'Built-in']
]
const folders={codex:'.codex',claude:'.claude',antigravity:'.gemini/antigravity',openbot:'OpenBot/Agents/Atlas/.agents'}
export const demo={warnings:[],broken:[{name:'doc-helper',provider:'claude',path:'~/.claude/skills/doc-helper',target:'~/.agents/skills/doc-helper',reason:'Broken folder link'}], records:samples.flatMap(([name,description,providers,source])=> {
  const locations=providers.map(provider=>({
    name, hash:name, description, provider, source:source||'Personal', disabled:false,
    origin: name==='agent-reach'
      ? {key:name, url:'https://github.com/example/agent-reach', evidence:'Declared in SKILL.md'}
      : {key:provider+'-'+name, evidence:provider==='openbot'?'OpenBot local library':'No source link recorded'},
    workspace:provider==='openbot'?'Atlas':null, path:`~/${folders[provider]}/skills/${name}/SKILL.md`,
    excerpt:`# ${name}\n\n${description}`
  }))
  if(name==='graphify') {
    Object.assign(locations[0],{skill_id:'sample-graphify',hash:'a621d6ef7147',assignment_version:'2'})
    locations.push({...locations[0],workspace:'Workshop',assignment_version:'1',disabled:true,path:'~/OpenBot/Agents/Workshop/.openbot/skills-disabled/graphify/SKILL.md'})
  }
  return locations
})}

// Sample allocations include a single shared folder and independent copies.
demo.storage=[]
const allocations=[12,184,48,640,32,28,16,6,24,8]
const assigned=new Map()
for(const loc of demo.records) {
  const key=loc.name==='agent-reach'?loc.name:loc.path
  if(!assigned.has(key)) {
    const id=assigned.size
    const blocks=allocations[samples.findIndex(s=>s[0]===loc.name)]
    demo.storage.push({folders:[id],bytes:blocks*4096,logical:blocks*3520,files:Math.ceil(blocks/6)})
    assigned.set(key,id)
  }
  loc.folders=[{id:assigned.get(key),path:loc.path.slice(0,-9),partial:false}]
}

// Short, illustrative leaderboard for the offline browser preview only.
demo.market=[
  {rank:1,source:'vercel-labs/skills',slug:'find-skills',installs:12340,stars:44300},
  {rank:2,source:'vercel-labs/agent-browser',slug:'agent-browser',installs:9870,stars:72100},
  {rank:3,source:'anthropics/skills',slug:'frontend-design',installs:6430,stars:209100},
  {rank:4,source:'vercel-labs/agent-skills',slug:'web-design-guidelines',installs:4280,stars:36500},
  {rank:5,source:'anthropics/skills',slug:'skill-creator',installs:3860,stars:209100}
]
