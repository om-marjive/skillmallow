export function tokenTotal(items){
  const unique=new Map()
  for(const item of items){
    if(!Number.isSafeInteger(item.tokens))return null
    unique.set(item.locations[0].hash,item.tokens)
  }
  return [...unique.values()].reduce((sum,count)=>sum+count,0)
}

export const tokenLabel=count=>count.toLocaleString('en-US')+(count===1?' token':' tokens')
export const tokenHint='Estimated for the full SKILL.md using o200k_base. Actual context use varies by agent.'
export function budgetLabel(tokens,budget){
  const percent=tokens*100/budget
  return percent>0&&percent<0.1?'<0.1%':percent.toLocaleString('en-US',{maximumFractionDigits:1})+'%'
}
