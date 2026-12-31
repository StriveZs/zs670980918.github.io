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
  const now=Date.parse('2026-12-31T23:59Z'),record=(at,x)=>count(env.DB,at,'2027-01-01','abc','CN',x,{source:'direct',article:'z:ai-daily-2026-12-20'})
  assert.equal(await record(now,1),1)
  db.exec('UPDATE visit_budget SET accepted='+budget*.85)
  assert.equal(await record(now,.6),0)
  assert.equal(await record(now,.1),budget*.85+1)
  db.exec('UPDATE visit_budget SET accepted='+budget*.95)
  assert.equal(await record(now,.01),0)
  assert.equal(await record(now+60000,1),1)
  assert.equal(db.prepare('SELECT pv FROM daily').get().pv,3)
  assert.equal(db.prepare('SELECT pv FROM regions').get().pv,3)
  for(const table of ['traffic_articles','traffic_sources'])assert.equal(db.prepare('SELECT pv FROM '+table).get().pv,3)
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

import catalog from './reading-catalog.json' with {type:'json'}
import {runInNewContext} from 'node:vm'
test('client sends only a source bucket and public ID, no URLs, unrelated query fields or local history',()=>{
 const js=readFileSync(new URL('../visits.js',import.meta.url),'utf8')
 const id=crypto.randomUUID(),tech=Object.keys(catalog)[0]
 function event(path,referrer,key='',published=false){
  const window={fetch:true};window.top=window
  let data
  runInNewContext(js,{window,navigator:{},location:new URL(site+path),URL,
   document:{referrer,querySelector:()=>({getAttribute:()=>'ai-daily-2026-10-10.html'}),currentScript:{getAttribute:()=>key},getElementById:k=>k==='published-note'&&published},
   fetch:async(url,opts)=>{
    assert.equal(url,'/api/community/visit')
    assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.credentials,'omit')
    data=JSON.parse(opts.body)
   }})
  return data
 }
 assert.deepEqual(event('/en/ai-daily-2026-10-10.html?query=private#secret','https://www.google.com/search?q=abc'),{source:'search',article:'e:ai-daily-2026-10-10'})
 assert.deepEqual(event('/ai.html','https://gemini.google.com/app/abc'),{source:'ai',channel:'ai'})
 assert.deepEqual(event('/notes.html?id='+id+'&key=private',site,'',true),{source:'internal',article:'m:'+id})
 assert.deepEqual(event('/notes.html?id='+id,'https://google.com.example/'),{source:'other',article:''})
 assert.deepEqual(event('/','https://github.com/example',tech),{source:'github',article:tech})
 assert.deepEqual(event('/?id=private',''),{source:'direct',article:''})
})
test('only bounded dimensions, separate aggregates, no drafts or public analytics, retention and idempotent schema',async()=>{
 const {db,call,cron}=setup()
 db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('studio.sql',import.meta.url),'utf8'))
 const key=Object.keys(catalog)[1],id=crypto.randomUUID()
 db.prepare("INSERT INTO manuscripts(id,revision,edited,draft) VALUES(?,1,0,'{}')").run(id)
 const post=(article,headers)=>call('visit',{source:'search',article},headers)
 for(const article of ['https://secret.example/','t:bad','z:ai-daily-2099-01-01',3,'__proto__'])assert.equal((await post(article)).status,400)
 assert.equal((await call('visit',{source:'search',query:'private'})).status,400)
 assert.equal((await call('visit',{source:'google.com'})).status,400)
 assert.equal((await post('x'.repeat(150))).status,413)
 for(const h of [{DNT:'1'},{'Sec-GPC':'1'},{'User-Agent':'Googlebot'}])await post(key,h)
 await post(key);await post('m:'+id)
 assert.equal(db.prepare('SELECT count(*) n FROM traffic_articles').get().n,1)
 db.prepare("UPDATE manuscripts SET published='{}' WHERE id=?").run(id)
 await post('m:'+id)
 assert.equal(db.prepare('SELECT count(*) n FROM traffic_articles').get().n,2)
 assert.deepEqual({...db.prepare('SELECT source,pv FROM traffic_sources').get()},{source:'search',pv:3})
 assert.deepEqual(Object.keys(await (await call('stats')).json()).sort(),['date','pv','regions','today'])
 assert.equal((await call('analytics')).status,404)
 db.exec("INSERT INTO traffic_sources VALUES('2000-01-01','direct',9); INSERT INTO traffic_articles VALUES('2000-01-01','a',1); INSERT INTO ops_checks VALUES(0,0,'[]',0)")
 await cron()
 assert.equal(db.prepare('SELECT count(*) n FROM traffic_sources').get().n,2)
 assert.equal(db.prepare('SELECT count(*) n FROM traffic_articles').get().n,3)
 assert.equal(db.prepare('SELECT count(*) n FROM ops_checks').get().n,0)
})
test('retention errors do not interrupt hourly monitoring or change email delivery',async t=>{
 const {env,db,cron,call,messages}=setup()
 env.fail=true;await call('apply',valid);env.fail=false
 db.exec("UPDATE applications SET due=0; CREATE TRIGGER reject_clean BEFORE DELETE ON ops_checks BEGIN SELECT RAISE(ABORT,'test'); END; INSERT INTO ops_checks VALUES(0,0,'[]',0); CREATE TABLE editions(path TEXT)")
 env.BRIEFS=env.DB
 t.mock.method(globalThis,'fetch',async url=>url.endsWith('/index.json')?Response.json([]):new Response(null,{status:403}))
 await cron()
 assert.equal(messages.length,2)
 assert.ok(await readState(env.DB,'health'))
 assert.equal(db.prepare('SELECT count(*) n FROM ops_checks WHERE slot>0').get().n,1)
 await cron()
 assert.equal(db.prepare('SELECT count(*) n FROM ops_checks WHERE slot>0').get().n,1)
})

import {dimensions} from './traffic.mjs'
test('active periods count before publication, future and malformed editions never count',()=>{
 const now=Date.parse('2026-12-24T01:00Z')
 const valid=article=>dimensions({source:'internal',article},now)
 for(const key of ['z:ai-daily-2026-12-24','e:ai-weekly-2026-12-27','z:finance-monthly-2026-12-31'])assert.equal(valid(key).article,key)
 for(const key of ['z:ai-daily-2026-12-25','z:ai-weekly-2026-12-23','e:ai-weekly-2027-01-03','z:finance-monthly-2026-11-29','z:ai-daily-2026-11-31'])assert.equal(valid(key),null)
})
test('HTTP and www requests preserve paths and queries on the canonical HTTPS origin',async()=>{
  const app=createService(()=>assert.fail('unexpected side effect'))
  for(const origin of ['http://strivezs.com','http://www.strivezs.com','https://www.strivezs.com']){
    for(const method of ['GET','HEAD']){
      const suffix='/en/topic-llm.html?x=a%2Fb&lang=en'
      const res=await app.fetch(new Request(origin+suffix,{method}),{}, {})
      assert.equal(res.status,301)
      assert.equal(res.headers.get('Location'),site+suffix)
    }
    const write=await app.fetch(new Request(origin+'/api/community/visit',{method:'POST'}),{}, {})
    assert.equal(write.status,405)
    assert.equal(write.headers.has('Location'),false)
  }
  assert.equal((await app.fetch(new Request('https://another.example/'),{},{})).status,404)
})

test('the old academic entry permanently redirects on all known origins, without leaking queries',async()=>{
 const app=createService(()=>assert.fail('unexpected write'),null,()=>assert.fail('unexpected origin request'))
 const routes=JSON.parse(readFileSync(new URL('wrangler.template.json',import.meta.url))).routes
 assert.ok(routes.some(r=>r.pattern===site+'/research.html*'))
 for(const origin of [site,'http://strivezs.com','https://www.strivezs.com','http://www.strivezs.com']){
   const old=origin+'/research.html'
   for(const method of ['GET','HEAD'])for(const suffix of ['','?to=https://example.org/#p-test']){
     const res=await app.fetch(new Request(old+suffix,{method}),{}, {})
     assert.equal(res.status,301)
     assert.equal(res.headers.get('Location'),'https://research.strivezs.com/')
     assert.equal(res.headers.has('X-Robots-Tag'),false)
   }
   assert.equal((await app.fetch(new Request(old,{method:'POST'}),{},{})).status,405)
 }
 for(const url of [site+'/research.html.bak',site+'/research.html/','https://unrelated.example/research.html']){
   assert.equal((await app.fetch(new Request(url),{},{})).status,404)
 }
})

import legacyPages from './legacy-index.json' with {type:'json'}
import {legacyTarget} from './legacy.mjs'
test('every historical Hexo listing resolves to the original post or its archive position',async()=>{
 const app=createService(()=>assert.fail('unexpected side effect'))
 const routes=JSON.parse(readFileSync(new URL('wrangler.template.json',import.meta.url))).routes.map(r=>r.pattern)
 assert.equal(Object.keys(legacyPages).length,1160)
 const notes=new Set()
 for(const [key,ids] of Object.entries(legacyPages)){
   assert.match(key,/^(?:archives|categories|page|tags)(?:\/|$)/)
   assert.doesNotMatch(key,/[?%#@\\]|\.\./)
   for(const id of ids){assert.ok(catalog['t:'+id][0].startsWith('20'));notes.add(id)}
   const path='/'+key.split('/').map(encodeURIComponent).join('/')+'/'
   assert.ok(routes.includes(site+'/'+key.split('/')[0]+'/*'))
   const expected=['tags','categories','archives'].includes(key)?'/archive.html':
     ids.length===1?'/'+catalog['t:'+ids[0]][0]:
     /^(archives|page)\//.test(key)?'/archive.html#note-'+ids[0]:'/archive.html#'+path.slice(1,-1)
   for(const alias of [path,path+'index.html',path.slice(0,-1)])assert.equal(legacyTarget(alias),expected)
   const r=await app.fetch(new Request(site+path),{}, {})
   assert.equal(r.status,301)
   assert.equal(r.headers.get('location'),site+expected)
   assert.equal(legacyTarget(new URL(site+expected).pathname),null)
 }
 assert.equal(notes.size,479)
})
test('recover only proven paths, including identical doubled paths, never email or unrelated suffixes',async()=>{
 const app=createService(()=>assert.fail('unexpected side effect'))
 const fetch=(path,method='GET')=>app.fetch(new Request(path,{method}),{}, {})
 const archives='/archives/page/76/'
 for(const base of [site,'http://strivezs.com','https://www.strivezs.com']){
   const r=await fetch(base+archives+'www.strivezs.com'+archives+'?tag=bad','HEAD')
   assert.equal(r.headers.get('location'),site+legacyTarget(archives))
   for(const path of ['/index.html','/en/index.html']){
     assert.equal((await fetch(base+path+'?lang=en')).headers.get('location'),site+path.slice(0,-10)+'?lang=en')
   }
 }
 for(const p of ['/categories/unknown/','/tags/not-here/','/archives/page/9999/','/archives/page/76/www.strivezs.com/archives/page/7/','/tags/Flask/nobody%40example.org','/tags/Flask%2Fpage/2','/tags/%EF%AA/','/tags/__proto__/']){
   const r=await fetch(site+p)
   assert.equal(r.status,404)
   assert.equal(r.headers.get('location'),null)
 }
 assert.equal((await fetch(site+'/tags/Flask/','POST')).status,405)
 assert.equal((await fetch('https://unrelated.example/archives/')).status,404)
})

test('only verified encoded note aliases redirect and the canonical article passes through once',async()=>{
  const loaded=[]
  const app=createService(()=>assert.fail(),null,req=>{loaded.push(req.url);return new Response('post')})
  const call=(path,method='GET')=>app.fetch(new Request(site+path,{method}),{}, {})
  const routes=JSON.parse(readFileSync(new URL('wrangler.template.json',import.meta.url))).routes
  for(const id of ['ac4902be35bed3bf','b71db8f98c021d55','2b37da220d9dcbb1']){
    const path='/'+catalog['t:'+id][0]
    const raw=path.replaceAll('%2B','+').replaceAll('%28','(').replaceAll('%29',')')
    assert.notEqual(path,raw)
    assert.ok(routes.some(r=>r.pattern.startsWith(site+'/20')&&(site+raw).startsWith(r.pattern.slice(0,-1))))
    for(const alt of [raw,raw+'index.html',path+'index.html',raw.slice(0,-1),path.slice(0,-1)]){
      const r=await call(alt+'?from=old','HEAD')
      assert.equal(r.status,301)
      assert.equal(r.headers.get('Location'),site+path+'?from=old')
    }
    assert.equal(await (await call(path)).text(),'post')
    assert.equal(loaded.at(-1),site+path)
    assert.equal((await call(path,'POST')).status,405)
    assert.equal((await call(raw+'unknown')).status,404)
  }
  assert.equal(loaded.length,3)
})

test('channel visits do not inflate articles; valid foreground receipt is counted at most once',async t=>{
 const {call,db,cron}=setup()
 const article=Object.keys(catalog)[0],start=Date.parse('2026-12-24T07:15:10Z')
 let now=start
 t.mock.method(Date,'now',()=>now)
 assert.equal((await call('visit',{source:'social',channel:'ai'})).status,204)
 assert.equal((await call('visit',{source:'direct',channel:'finance'})).status,204)
 assert.equal((await call('visit',{source:'direct',channel:'finance',article})).status,400)
 assert.equal(db.prepare('SELECT count(*) n FROM traffic_articles').get().n,0)
 const receipt=(await call('visit',{source:'search',article})).headers.get('X-Read-Receipt')
 assert.ok(receipt)
 const data={article,receipt,seconds:18,end:1,back:1}
 assert.equal((await call('read',data)).status,400)
 now+=19000
 for(const extra of [{seconds:9},{seconds:100},{end:2},{back:-1},{article:Object.keys(catalog)[1]},{receipt:receipt+'a'},{url:'https://example.org'}]){
   assert.equal((await call('read',{...data,...extra})).status,400)
 }
 assert.equal((await call('read',data,{'CF-Connecting-IP':'192.0.2.2'})).status,400)
 assert.equal((await call('read',data,{DNT:'1'})).status,204)
 assert.equal(db.prepare('SELECT count(*) n FROM read_hours').get().n,0)
 assert.equal((await call('read',data)).status,204)
 await call('read',data)
 const copy=(await call('visit',{source:'search',article})).headers.get('X-Read-Receipt')
 now+=20000
 await call('read',{...data,receipt:copy})
 assert.equal(db.prepare('SELECT reads FROM read_hours').get().reads,1)
 assert.deepEqual({...db.prepare('SELECT * FROM reading_days').get()},{day:'2026-12-24',ai:1,finance:1,reads:1,seconds:18,finishes:1,returns:1})
 assert.equal(db.prepare('SELECT pv FROM daily').get().pv,4)
 assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM read_receipts').all()),/192\.0|t:|search/)
 now+=3600001
 assert.equal((await call('read',data)).status,400)
 now+=32*86400000
 await cron()
 for(const table of ['read_hours','read_receipts'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
 assert.equal(db.prepare('SELECT reads FROM reading_days').get().reads,1)
})

test('public rankings use the requested window, hide counts, drafts, removed notes and unarchived issues',async t=>{
 const {call,db,env}=setup()
 db.exec(readFileSync(new URL('studio.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('briefs/schema.sql',import.meta.url),'utf8'))
 env.BRIEFS=env.DB
 const slot=Math.floor(Date.parse('2026-12-27T00:00:00Z')/3600000)
 t.mock.method(Date,'now',()=>slot*3600000)
 const [a,b,c,d]=Object.keys(catalog)
 const id=crypto.randomUUID()
 db.prepare("INSERT INTO manuscripts(id,revision,edited,draft,published) VALUES(?,1,0,'{}',?)").run(id,JSON.stringify({title:'Public'}))
 db.prepare('INSERT INTO editions(path,month,payload) VALUES(?,?,?)').run('ai-daily-2026-12-22.html','2026-12',JSON.stringify({stories:[[0,0,'Headline']]}))
 for(const [ago,key,reads] of [[0,a,2],[24,b,4],[168,c,6],[720,d,9],[0,'m:'+id,3],[2,'z:ai-daily-2026-12-22',5],[1,'z:ai-daily-2026-12-23',12],[0,b,1]])
  db.prepare('INSERT INTO read_hours VALUES(?,?,?)').run(slot-ago,key,reads)
 const {refreshRanks}=await import('./engagement.mjs')
 await refreshRanks(env.DB,Date.now())
 db.exec("DELETE FROM read_hours")
 const fetchTop=async choice=>(await (await call('popular?window='+choice)).json()).entries
 assert.equal((await call('popular?window=1m')).status,400)
 const today=await fetchTop('24h')
 assert.deepEqual(today.map(r=>r.title),['Headline','Public',catalog[a][1]])
 assert.deepEqual(Object.keys(today[0]).sort(),['label','path','title'])
 db.prepare('UPDATE manuscripts SET removed=10 WHERE id=?').run(id)
 assert.deepEqual((await fetchTop('7d')).map(r=>r.title),[catalog[b][1],'Headline',catalog[a][1]])
 assert.deepEqual((await fetchTop('30d')).map(r=>r.title),[catalog[c][1],catalog[b][1],'Headline',catalog[a][1]])
})

test('foreground checkpoint survives exit, repeats, reordering and concurrent tabs',async t=>{
 const {db,call}=setup(),article=Object.keys(catalog)[0]
 let now=Date.parse('2026-12-28T09:30:00Z')
 t.mock.method(Date,'now',()=>now)
 const open=async()=> (await call('visit',{source:'search',article})).headers.get('X-Read-Receipt')
 const receipt=await open()
 now+=1000
 const other=await open()
 now+=12000
 const initial={article,receipt,seconds:10,end:0,back:1,checkpoint:1}
 for(let j=0;j<2;j++)assert.equal((await call('read',initial)).status,204)
 assert.equal(db.prepare('select seconds from reading_days').get().seconds,10)
 now+=30000
 const done={article,receipt,seconds:35,end:1,back:1}
 await call('read',{...done,receipt:other})
 assert.equal(db.prepare('select seconds from reading_days').get().seconds,10)
 for(const input of [done,initial,done])await call('read',input)
 assert.deepEqual({...db.prepare('select reads,seconds,finishes,returns from reading_days').get()},{reads:1,seconds:35,finishes:1,returns:1})
 assert.equal(db.prepare('select reads from read_hours').get().reads,1)
})

import {dispatch} from './subscriptions.mjs'
test('subscription is opt-in, rate limited, private and cancellable even while sending is paused',async t=>{
 const {call,env,db}=setup()
 db.exec(readFileSync(new URL('subscriptions.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('briefs/schema.sql',import.meta.url),'utf8'))
 env.BRIEFS=env.DB
 const form={action:'join',email:'sample@example.org',topics:'ai,finance',cadence:'weekly',challenge:'dummy',consent:true}
 assert.equal((await call('subscription',form)).status,503)
 const messages=[]
 let now=Date.parse('2026-12-26T15:00Z')
 t.mock.method(Date,'now',()=>now)
 Object.assign(env,{MAIL_DATA_KEY:'ab'.repeat(32),RESEND_API_KEY:'dummy',MAIL_ENABLED:'yes',TURNSTILE_SITE:'mock',TURNSTILE_SECRET:'mock'})
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   if(url.includes('siteverify'))return Response.json({success:opts.body.get('response')==='dummy',hostname:'strivezs.com',action:'subscribe'})
   assert.equal(url,'https://api.resend.com/emails')
   messages.push(JSON.parse(opts.body))
   return Response.json({})
 })
 for(const [extra,expected] of [[{consent:false},400],[{challenge:'bad'},403],[{email:'x@example.org\ninjected'},400],[{topics:'invalid'},400],[{},202],[{},202]])
   assert.equal((await call('subscription',{...form,...extra})).status,expected)
 assert.equal(messages.length,1)
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM mail_pending').get()).includes(form.email))
 assert.equal(db.prepare('SELECT count(*) n FROM mail_readers').get().n,0)
 const confirm={action:'confirm',code:messages[0].text.split('#confirm=')[1]}
 assert.equal((await call('subscription',confirm,{Origin:'https://example.org'})).status,403)
 assert.equal((await call('subscription',confirm)).status,200)
 assert.equal((await call('subscription',confirm)).status,410)
 now=Date.parse('2026-12-27T15:00Z')
 const add=s=>db.prepare("INSERT INTO editions(path,month,payload) VALUES(?,'2026-12',?)").run(s+'-weekly-2026-12-27.html',JSON.stringify({stories:[['x','y','TITLE']]}))
 add('ai')
 await dispatch(env,now)
 assert.equal(messages.length,1)
 add('finance')
 await dispatch(env,now)
 await dispatch(env,now)
 assert.equal(messages.length,2)
 assert.deepEqual(messages[1].to,[form.email])
 assert.ok(messages[1].text.includes('ai-weekly-')&&messages[1].text.includes('finance-weekly-'))
 const stop={action:'stop',code:messages[1].text.split('#stop=')[1]}
 env.MAIL_ENABLED='no'
 assert.equal((await call('subscription',stop)).status,200)
 assert.equal(db.prepare('SELECT count(*) n FROM mail_readers').get().n,0)
})

test('client waits for the receipt and sends only one checkpoint while visible',async()=>{
 const source=readFileSync(new URL('../visits.js',import.meta.url),'utf8')
 let now=Date.parse('2026-12-29T03:00Z'),tick,exit
 const events=[]
 const window={fetch:true,innerHeight:600,addEventListener:(type,f)=>{if(type==='pagehide')exit=f}}
 window.top=window
 const document={hidden:false,hasFocus:()=>true,addEventListener:()=>{},getElementById:()=>null,
  querySelector:()=>({getBoundingClientRect:()=>({height:1800,top:10})})}
 const fetch=async(path,options)=>{
  events.push([path,JSON.parse(options.body)])
  return new Response(null,{status:204,headers:{'X-Read-Receipt':'mock'}})
 }
 runInNewContext(source,{document,window,fetch,location:new URL(site+'/ai-daily-2026-12-28.html'),navigator:{},URL,
  Date:class extends Date{static now(){return now}},setInterval:f=>{tick=f},clearInterval:()=>{}})
 await new Promise(setImmediate)
 document.hidden=true
 for(let i=0;i<15;i++){now+=1000;tick()}
 assert.equal(events.length,1)
 document.hidden=false
 for(let i=0;i<14;i++){now+=1000;tick()}
 await new Promise(setImmediate)
 assert.equal(events.length,2)
 assert.equal(events[1][1].checkpoint,1)
 assert.equal(events[1][1].seconds,10)
 exit();exit()
 await new Promise(setImmediate)
 assert.equal(events.length,3)
 assert.equal(events[2][1].seconds,14)
 assert.equal(events[2][1].checkpoint,undefined)
})
