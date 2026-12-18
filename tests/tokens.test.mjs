import test from 'node:test'
import assert from 'node:assert/strict'
import {tokenTotal,tokenLabel,budgetLabel} from '../src/tokens.mjs'

test('token total counts shared instructions once and omits unknown totals',()=>{
  const item=(hash,tokens)=>({locations:[{hash}],tokens})
  assert.equal(tokenTotal([item('a',123),item('a',123),item('b',2)]),125)
  assert.equal(tokenTotal([item('demo',undefined)]),null)
  assert.equal(tokenLabel(1),'1 token')
  assert.equal(tokenLabel(1024),'1,024 tokens')
})

test('context shares cover small and over-budget skills',()=>{
  assert.equal(budgetLabel(1,128000),'<0.1%')
  assert.equal(budgetLabel(4096,8192),'50%')
  assert.equal(budgetLabel(16384,8192),'200%')
})
