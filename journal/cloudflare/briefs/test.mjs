import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import service,{closed,sync} from './worker.mjs'
test('21:00 Beijing, Sunday, leap day, invalid dates',()=>{
  const now=Date.parse('2028-02-29T13:00:00Z')
  assert(closed('ai-monthly-2028-02-29.html',now))
  assert(!closed('ai-monthly-2028-02-29.html',now-1))
  assert(!closed('finance-monthly-2028-02-28.html',now))
  assert(!closed('ai-daily-2027-02-29.html',now))
  assert(closed('finance-weekly-2028-02-27.html',now))
  assert(!closed('finance-weekly-2028-02-26.html',now))
})
test('cross-year replay, draft exclusion, immutable history and read-only API',async()=>{
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
  const prepare=(sql,values=[])=>({bind:(...v)=>prepare(sql,v),all:()=>({results:db.prepare(sql).all(...values)}),run:()=>({meta:db.prepare(sql).run(...values)})})
  const DB={prepare,batch:ops=>ops.map(o=>o.run())}
  const list=['ai-daily-2026-12-31.html','finance-daily-2027-01-01.html','ai-weekly-2027-01-03.html']
  const read=key=>key==='index'?list:list.map(path=>({path,generated:false,overview:'first',stories:[['模型','源','主题','2026-12-31','正文','https://example.org',false]]}))
  const now=Date.parse('2027-01-02')
  assert.equal(await sync(DB,now,read),2)
  assert.equal(await sync(DB,now,read),0)
  const get=(path,method='GET')=>service.fetch(new Request('https://strivezs.com/api/briefs/'+path,{method}),{DB},{})
  assert.deepEqual(await (await get('index')).json(),list.slice(0,2))
  assert.equal((await (await get('2027-01')).json())[0].path,list[1])
  assert.equal((await get('index','POST')).status,404)
  assert.equal((await get('2027-13')).status,404)
  assert.equal(await sync(DB,Date.parse('2027-01-04'),read),1)
})
test('long AI daily retains all stories and separately labelled leads',async()=>{
  const path='ai-daily-2026-12-29.html'
  const stories=Array.from({length:46},(_,i)=>['研究','来源','项目'+i,'2026-12-29','报道','https://example.org/'+i,false])
  const signals=[{title:'待核实',url:'https://example.org/note'}]
  const db={prepare:()=>({all:()=>({results:[]}),bind:(_p,_m,data)=>JSON.parse(data)}),
    batch:items=>{
      assert.deepEqual(items[0].stories,stories)
      assert.deepEqual(items[0].signals,signals)
      return [{meta:{changes:1}}]
    }}
  assert.equal(await sync(db,Date.parse('2026-12-30'),k=>k==='index'?[path]:[{path,stories,signals,overview:'导读',generated:false}]),1)
})
