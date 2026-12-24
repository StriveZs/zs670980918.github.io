import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createService} from './service.mjs'

const site='https://strivezs.com', valid={name:'示例',url:'https://blog.example/',bio:'你好'}
function setup(){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
  function prepare(sql,args=[]){
    const stmt=db.prepare(sql)
    return {bind:(...values)=>prepare(sql,values),run:()=>({meta:stmt.run(...args)}),
      first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})}
  }
  const messages=[]
  const env={DB:{prepare,batch:ops=>ops.map(op=>op.all())},RECIPIENT:'admin@example.org',HASH_KEY:'mock'}
  const app=createService(async (_,sender,mail)=>{messages.push(mail);if(env.fail)throw Error()})
  function call(path,body,headers={}){
    const data=JSON.stringify(body)
    const req=new Request(site+'/api/community/'+path,{method:data?'POST':'GET',body:data,
      headers:{Origin:site,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(data||'')),
      'CF-Connecting-IP':'192.0.2.1',...headers}})
    req.cf={country:'CN'}
    return app.fetch(req,env,{})
  }
  return {db,messages,env,call,cron:()=>app.scheduled(null,env)}
}
test('PV, daily UV, no raw IP, opt out and temporary record cleanup',async()=>{
  const {call,db,cron}=setup()
  for(const h of [{},{},{'CF-Connecting-IP':'192.0.2.2'},{DNT:'1'},{'Sec-GPC':'1'},{'User-Agent':'Googlebot'}])
    assert.equal((await call('visit',{},h)).status,204)
  const data=await (await call('stats')).json()
  assert.deepEqual(data.today,{pv:3,uv:2})
  assert.deepEqual(data.regions,[{country:'CN',pv:3}])
  assert(!JSON.stringify(db.prepare('select * from seen').all()).includes('192.0.2'))
  db.exec("INSERT INTO seen VALUES('2001-01-01','old',1)")
  await cron()
  assert.equal(db.prepare('select count(*) n from seen').get().n,2)
  assert.equal((await (await call('stats')).json()).pv,3)
})
test('private test gate, one message, fixed recipient, no public submission data',async()=>{
  const {call,env,messages}=setup()
  env.TEST_MODE='1';env.TEST_KEY='key'
  assert.equal((await call('apply',valid)).status,404)
  const auth={Authorization:'Bearer key'}
  assert.equal((await call('apply',valid,auth)).status,201)
  assert.equal((await call('apply',{...valid,url:'https://other.example'},auth)).status,429)
  assert.equal(messages.length,1)
  assert.match(messages[0],/To: admin@example.org/)
  assert.match(Buffer.from(messages[0].split('\r\n\r\n')[1],'base64').toString(),/【测试】.*\s+示例/)
  assert(!(await (await call('stats',undefined,auth)).text()).includes('blog.example'))
})
test('validation, anti-spam and per-site and sender limits',async()=>{
  const {call,messages}=setup()
  for(const props of [{name:' '},{bio:'x\ny'},{url:'file:/a'},{url:'https://user@host.test'},{logo:'data:foo'},{website:'filled'}])
    assert.equal((await call('apply',{...valid,...props})).status,400)
  assert.equal((await call('apply',valid,{Origin:'https://other.example'})).status,403)
  assert.equal((await call('apply',valid,{'Content-Length':'8000'})).status,413)
  assert.equal((await call('apply',valid)).status,201)
  assert.equal((await call('apply',{...valid,url:'http://www.blog.example/path'})).status,429)
  for(const i of [1,2,3])assert.equal((await call('apply',{...valid,url:'https://blog'+i+'.example'})).status,i===3?429:201)
  assert.equal(messages.length,3)
})
test('failed mail is durable, retried once when due and not re-sent',async()=>{
  const {call,env,db,cron,messages}=setup()
  env.fail=true
  assert.equal((await call('apply',valid)).status,202)
  await cron()
  assert.equal(messages.length,1)
  env.fail=false
  db.exec('UPDATE applications SET due=1')
  await cron();await cron()
  assert.equal(messages.length,2)
  assert.equal(db.prepare('select state from applications').get().state,'sent')
  db.exec('UPDATE applications SET created=0')
  await cron()
  assert.equal(db.prepare('select count(*) n from applications').get().n,0)
})
import {count,verify,budget} from './guard.mjs'
test('budget, UTC reset and atomic sample exclusion',async()=>{
  const {env,db}=setup()
  const now=Date.parse('2026-12-31T23:59Z'),record=(at,x)=>count(env.DB,at,'2027-01-01','abc','CN',x)
  assert.equal(await record(now,1),1)
  db.exec('UPDATE visit_budget SET accepted='+budget*.85)
  assert.equal(await record(now,.6),0)
  assert.equal(await record(now,.1),budget*.85+1)
  db.exec('UPDATE visit_budget SET accepted='+budget*.95)
  assert.equal(await record(now,.01),0)
  assert.equal(await record(now+60000,1),1)
  assert.equal(db.prepare('SELECT pv FROM daily').get().pv,3)
  assert.equal(db.prepare('SELECT pv FROM regions').get().pv,3)
})
test('verify is bound to host and action, missing token never enqueues',async()=>{
  const {call,env,messages}=setup()
  env.TURNSTILE_SITE='sample';env.TURNSTILE_SECRET='mock'
  assert.equal((await call('apply',valid)).status,403)
  assert.equal(messages.length,0)
  for(const hostname of ['strivezs.com','invalid.example'])for(const action of ['apply','other']){
    assert.equal(await verify(env,'ok',async()=>Response.json({success:true,hostname,action})),action==='apply'&&hostname==='strivezs.com')
  }
  env.FORM_LIMIT=env.READ_LIMIT=env.VISIT_LIMIT={limit:async()=>({success:false})}
  for(const [path,body] of [['visit',{}],['stats'],['apply',valid]])assert.equal((await call(path,body)).status,429)
})
import {monitor,readState,publication,detect} from './monitor.mjs'
test('encrypted Turnstile pair exposes only the site key and fails closed on a bad pair',async()=>{
  const {call,env,messages}=setup()
  const site='0x'+'A'.repeat(22),secret='0x'+'B'.repeat(33)
  for(const v of ['bad',JSON.stringify({site}),JSON.stringify({site:secret,secret:site})]){
    env.TURNSTILE_KEYS=v
    assert.equal((await call('form')).status,503)
    assert.equal((await call('apply',valid)).status,503)
  }
  env.TURNSTILE_KEYS=JSON.stringify({site,secret})
  assert.deepEqual(await (await call('form')).json(),{sitekey:site})
  assert.equal((await call('apply',valid)).status,403)
  assert.equal(messages.length,0)
})
test('public partner list contains no application details',async()=>{
  const {call}=setup()
  await call('apply',valid)
  const items=await (await call('friends')).json()
  assert.equal(items.length,1);assert.equal(items[0].name,'OmegaXYZ')
  assert.deepEqual(Object.keys(items[0]).sort(),['bio','logo','name','url'])
})
test('two failed checks, one alert and cooldown without external mail',async()=>{
  const {db,env,messages}=setup()
  env.BRIEFS=env.DB;env.ALERTS='on'
  db.exec('CREATE TABLE editions(path TEXT)')
  const fetch=globalThis.fetch
  try{
    globalThis.fetch=async()=>new Response(null,{status:503})
    for(const n of [0,1,2]){
      await monitor(env,async()=>messages.push('mock'),Date.now()+3600000*n)
      assert.equal(messages.length,n===0?0:1)
    }
    assert.equal((await readState(env.DB,'health')).web,false)
  }finally{globalThis.fetch=fetch}
})
test('Workers-compatible requests, published manifest and successful checks',async()=>{
  const {db,env}=setup()
  env.BRIEFS=env.DB
  db.exec("CREATE TABLE editions(path TEXT);INSERT INTO editions VALUES('ai-daily-2026-12-21.html'),('finance-daily-2026-12-21.html')")
  const original=globalThis.fetch, now=Date.parse('2026-12-22T04:17:00Z')
  try{
    globalThis.fetch=async (url,opts)=>{
      if(opts.redirect!=='manual')throw Error('unexpected redirect policy')
      if(url.endsWith('index.json'))return Response.json(['ai-daily-2026-12-21.html','finance-daily-2026-12-21.html'])
      if(url.includes('/runs?'))return Response.json({workflow_runs:[{updated_at:new Date(now).toISOString(),conclusion:'success',id:1}]})
      return Response.json({})
    }
    await monitor(env,()=>{},now)
    assert.deepEqual((await readState(env.DB,'health')).errors,[])
    const working=globalThis.fetch
    globalThis.fetch=async(url,opts)=>{
      if(url.includes('api.github.com'))return new Response(null,{status:403})
      const res=await working(url,opts)
      res.headers.set('Last-Modified',new Date(now).toUTCString())
      return res
    }
    await monitor(env,()=>{},now)
    const fallback=await readState(env.DB,'health')
    assert.equal(fallback.job.source,'pages')
    assert.deepEqual(fallback.errors,[])
    await monitor(env,()=>{},now+5*3600000)
    assert.deepEqual((await readState(env.DB,'health')).errors,[])
    await monitor(env,()=>{},now+10*3600000)
    assert.ok((await readState(env.DB,'health')).errors.some(x=>x.includes('10 小时')))
    assert.equal(await verify({TURNSTILE_SITE:'sample',TURNSTILE_SECRET:'mock'},'ok',async()=>new Response(null,{status:302})),false)
  }finally{globalThis.fetch=original}
})

import {notePage} from './note-pages.mjs'
test('Published HTML and sitemap exclude drafts, survive hostile Markdown and follow unpublishing',async()=>{
 const {db,env}=setup()
 db.exec(readFileSync(new URL('studio.sql',import.meta.url),'utf8'))
 const id=crypto.randomUUID(),draft=crypto.randomUUID(),stamp=Date.now()
 const live={title:'A < B & "C"',summary:'这是一段摘要',category:'研究手记',body:'## 原创小节\n\n**正文**\n\n</script><script>alert(1)</script>'}
 const insert=db.prepare('INSERT INTO manuscripts(id,revision,edited,draft,published,published_at) VALUES(?,1,?,?,?,?)')
 insert.run(id,stamp,JSON.stringify({...live,body:'PRIVATE'}),JSON.stringify(live),stamp)
 insert.run(draft,stamp,JSON.stringify(live),null,null)
 const template='<title>列表</title><script type="application/ld+json">{}</script><main id="main" tabindex="-1">目录</main>'
 const load=async()=>new Response(template)
 const service=createService(()=>{},(req,env)=>notePage(req,env,load))
 const call=(path,method='GET')=>service.fetch(new Request(site+path,{method,headers:{'CF-Connecting-IP':'192.0.2.8'}}),env,{})
 const path='/notes.html?id='+id
 assert.equal(await (await call('/notes.html?category=all')).text(),template)
 const direct=await notePage(new Request(site+path,{headers:{'CF-Connecting-IP':'192.0.2.8'}}),env,async()=>{throw Error('No origin available')})
 assert.equal(direct.status,200)
 assert.match(await direct.text(),/reader\/reader\.js/)
 const page=await call(path)
 assert.equal(page.status,200)
 assert.match(page.headers.get('cache-control'),/no-store/)
 const html=await page.text()
 assert.match(html,/<h2>原创小节<\/h2>/)
 assert.ok(html.includes('rel="canonical" href="'+site+path+'"'))
 assert.ok(html.includes('BlogPosting')&&html.includes('A &lt; B &amp; &quot;C&quot;'))
 assert.doesNotMatch(html,/PRIVATE|<script>alert/)
 assert.equal((await call(path,'HEAD')).status,200)
 assert.equal((await call('/notes.html?id='+draft)).status,404)
 assert.equal((await call('/notes.html?id=garbage')).status,404)
 const xml=await (await call('/sitemap-notes.xml')).text()
 assert.ok(xml.includes(id)&&xml.includes(new Date(stamp).toISOString())&&!xml.includes(draft))
 db.prepare('UPDATE manuscripts SET published=NULL WHERE id=?').run(id)
 assert.equal((await call(path)).status,404)
 assert.ok(!(await (await call('/sitemap-notes.xml')).text()).includes(id))
 env.READ_LIMIT={limit:()=>({success:false})}
 assert.equal((await call(path)).status,429)
 assert.equal((await call('/sitemap-notes.xml')).status,429)
})

test('publication signal distinguishes failure, stale schedule, skipped backup and recovery',()=>{
 const now=Date.parse('2026-12-23T20:17:08.909Z')
 const before={at:'2026-12-23T14:56:54Z',status:'success'}
 const latest={at:'2026-12-23T19:22:00Z',status:'failure',id:412}
 const ok={web:true,academic:true,missing:0}
 const issues=(job)=>detect({...ok,job},now)
 assert.deepEqual(issues(publication(before,null,now)),[])
 assert.deepEqual(issues(publication(null,before,now)),[])
 assert.equal(publication(null,null,now,{...latest,status:'success'}),null)
 assert.equal(publication({at:'invalid',status:'success'},null,now),null)
 assert.deepEqual(issues(publication(latest,before,now)),['主站定时发布任务失败'])
 assert.deepEqual(issues(publication(before,before,now,latest)),['主站定时发布任务失败'])
 assert.deepEqual(issues(publication(latest,{at:'2026-12-23T20:04:00Z'},now)),[])
 assert.deepEqual(detect({...ok,job:before,dailyLag:true},now),['最近一期日报未按预期出刊'])
})
test('replay December alert, prolonged delay, suppression and independent real failures',async t=>{
 const {db,env}=setup(),out=[]
 env.BRIEFS=env.DB;env.ALERTS='on'
 const files=['ai-daily-2026-12-23.html','finance-daily-2026-12-23.html']
 db.exec("CREATE TABLE editions(path TEXT);INSERT INTO editions VALUES('ai-daily-2026-12-23.html'),('finance-daily-2026-12-23.html')")
 const at=Date.parse('2026-12-23T20:17:08.909Z')
 let last='2026-12-23T14:56:50Z',failure=null
 t.mock.method(globalThis,'fetch',async url=>{
   if(url.endsWith('/index.json'))return Response.json(files,{headers:{'Last-Modified':new Date(last).toUTCString()}})
   if(url.includes('strivezs.yml/runs?')&&failure&&url.includes('event=schedule'))return Response.json({workflow_runs:[failure]})
   if(url.includes('api.github.com'))return new Response(null,{status:403})
   return Response.json({})
 })
 const check=n=>monitor(env,async(_,sender,raw)=>out.push(Buffer.from(raw.split('\r\n\r\n')[1],'base64').toString()),at+n*3600000)
 for(const n of [-1,0,1,2,3,4,5])await check(n)
 assert.equal(out.length,0)
 await check(6)
 assert.equal(out.length,1)
 assert.match(out[0],/10 小时/)
 assert.match(out[0],/2026-12-23 22:56 北京时间/)
 await check(13)
 assert.equal(out.length,1)
 last='2026-12-24T09:44:00Z'
 await check(14)
 assert.equal((await readState(env.DB,'health')).delayReported,0)
 failure={updated_at:'2026-12-24T10:45:00Z',conclusion:'failure',id:105}
 await check(15);await check(16)
 assert.equal(out.length,2)
 assert.match(out[1],/定时发布任务失败/)
 assert.match(out[1],/actions\/runs\/105/)
})
