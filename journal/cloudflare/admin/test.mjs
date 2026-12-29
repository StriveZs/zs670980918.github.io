import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {handler} from './worker.mjs'
import {authenticate,authorized} from './auth.mjs'
const origin='https://admin.strivezs.com'
const env={AUTH_KEY:'a'.repeat(64),ADMIN_EMAIL:'owner@example.org',LOGIN_LIMIT:{limit:async()=>({success:true})}}
function database(){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../briefs/schema.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../studio.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('media.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('maintenance.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('auth.sql',import.meta.url),'utf8'))
 function prepare(sql,params=[]){
  const stmt=db.prepare(sql)
  return {bind:(...args)=>prepare(sql,args),all:()=>({results:stmt.all(...params),meta:{size_after:114688}}),first:()=>stmt.get(...params),run:()=>stmt.run(...params)}
 }
 return {prepare,batch:ops=>ops.map(op=>op.all())}
}
function request(path,body,token='',site=origin){
 const raw=JSON.stringify(body)
 return new Request(origin+path,{method:'POST',body:raw,headers:{Origin:site,Cookie:token,
  'Content-Type':'application/json','Content-Length':String(new TextEncoder().encode(raw).length),
  'CF-Connecting-IP':'192.0.2.1','X-Admin-Operation':'1'}})
}
function cookie(res,name='challenge'){
 const v=res.headers.getSetCookie().find(c=>c.startsWith('__Host-sz-'+name+'=')&&!c.includes('Max-Age=0;')&&!c.endsWith('Max-Age=0'))
 assert.ok(v,'expected '+name+' cookie')
 for(const flag of ['Secure','Path=/','HttpOnly','SameSite=Strict'])assert.ok(v.includes(flag))
 assert.ok(!v.includes('Domain='))
 return v.split(';')[0]
}
function fixture(context={...env,DB:database()}){
 const mail=[]
 const transport=async(e,from,raw)=>{mail.push({to:e.ADMIN_EMAIL,from,raw})}
 const fn=handler(transport)
 const send=async(email=env.ADMIN_EMAIL)=>fn(request('/auth/request',{email}),context)
 const code=()=>mail.at(-1).raw.match(/is (\d{8})\./)[1]
 const verify=(res,number=code())=>fn(request('/auth/verify',{code:number},cookie(res)),context)
 return {context,fn,mail,send,verify,transport,code}
}
test('anonymous root goes to login, no private files or APIs, no trust in proxy headers',async()=>{
 const {fn,context}=fixture()
 for(const path of ['/','/index.html','/admin.css','/admin.js','/dashboard.js','/wechat.js','/api/wechat?file=index','/api/analytics','/api/operations','/api/maintenance','/api/search','/search.js','/internal/model-report','/maintenance.js','/studio.js','/prose.js','/media.js','/api/media','/api/studio','/api/studio?backup=','/api/operation-password','/api/overview','/api/action']){
  const res=await fn(new Request(origin+path,{headers:{'CF-Access-Authenticated-User-Email':env.ADMIN_EMAIL}}),context)
  assert.equal(res.status,path==='/'?302:403)
  if(path==='/')assert.equal(res.headers.get('location'),'/login')
  assert.match(res.headers.get('cache-control'),/no-store/)
 }
 assert.equal((await fn(new Request('https://strivezs.com/login'),context)).status,403)
})
test('mail is owner only, cross-site and malformed requests denied, throttles work',async()=>{
 const {send,mail,context,fn}=fixture()
 for(const path of ['/auth/request','/auth/logout','/auth/verify']){
  const req=request(path,{email:env.ADMIN_EMAIL},'','https://strivezs.com')
  assert.equal((await fn(req,context)).status,403)
  const noHeader=request(path,{email:env.ADMIN_EMAIL})
  noHeader.headers.delete('x-admin-operation')
  assert.equal((await fn(noHeader,context)).status,403)
 }
 assert.equal((await send('other@example.org')).status,202)
 assert.equal(mail.length,0)
 const a=await send()
 assert.equal(a.status,202)
 assert.deepEqual(await a.json(),{ok:true})
 assert.equal((await send()).status,202)
 assert.equal(mail.length,1)
 assert.equal(mail[0].to,env.ADMIN_EMAIL)
 context.LOGIN_LIMIT={limit:async()=>({success:false})}
 assert.equal((await send()).status,429)
 delete context.AUTH_KEY
 assert.equal((await send()).status,403)
})
test('OTP is bound to one browser and consumed once under concurrent verification',async()=>{
 const {send,verify,code,context,fn}=fixture()
 const issued=await send()
 assert.equal((await fn(request('/auth/verify',{code:code()}),context)).status,403)
 const results=await Promise.all([verify(issued),verify(issued)])
 assert.deepEqual(results.map(x=>x.status).sort(),[200,403])
 const session=cookie(results.find(r=>r.ok),'session')
 const req=new Request(origin+'/',{headers:{cookie:session}})
 assert.ok(await authorized(req,context))
 assert.ok(!await authorized(req,{...context,AUTH_KEY:'b'.repeat(64)}))
 assert.ok(!await authorized(req,{...context,ADMIN_EMAIL:'other@example.org'}))
 assert.ok(!await authorized(req,context,Date.now()+8*3600000))
 assert.equal((await fn(request('/auth/logout',{},session),context)).status,200)
 assert.ok(!await authorized(req,context))
})
test('five wrong codes, expiry and failed delivery all deny access',async()=>{
 const {send,verify,code,context,transport}=fixture()
 const issued=await send(),wrong=code()==='11111111'?'22222222':'11111111'
 for(let n=0;n<5;n++)assert.equal((await verify(issued,wrong)).status,403)
 assert.equal((await verify(issued)).status,403)
 const next=fixture(),first=await next.send()
 const req=request('/auth/verify',{code:next.code()},cookie(first))
 assert.equal((await authenticate(req,next.context,'/auth/verify',transport,Date.now()+300000)).status,403)
 const result=await handler(async()=>{throw Error('mail failed')})(request('/auth/request',{email:env.ADMIN_EMAIL}),{...context,DB:database()})
 assert.equal(result.status,503)
 assert.equal(result.headers.get('set-cookie'),null)
})
test('global rolling send limits apply across nodes, reserve atomically and clean up',async()=>{
 const {transport,context,mail}=fixture(),now=Date.now()
 const attempt=t=>authenticate(request('/auth/request',{email:env.ADMIN_EMAIL}),context,'/auth/request',transport,now+t)
 await Promise.all([attempt(0),attempt(0)])
 assert.equal(mail.length,1)
 for(let n=1;n<=6;n++)await attempt(n*60000)
 assert.equal(mail.length,6)
 for(let n=1;n<=12;n++)await attempt(n*3600000)
 assert.equal(mail.length,15)
 await attempt(25*3600000)
 assert.equal(mail.length,16)
 assert.equal(context.DB.prepare('SELECT COUNT(*) AS n FROM admin_challenges WHERE issued<=?').bind(now+3600000).first().n,0)
})
test('authenticated administration, request verification, review and de-list',async()=>{
 const auth=await loggedIn()
 const {db,context,fn,session}=auth
 const password=await setTestPassword(auth)
 const get=async()=>await (await fn(new Request(origin+'/api/overview',{headers:{cookie:session}}),context)).json()
 const post=async(payload,site=origin)=>(await fn(request('/api/action',{...payload,password},session,site),context)).status
 const item={name:'Example',url:'https://example.org/',bio:'Hello'}
 db.prepare("INSERT INTO applications VALUES('demo','example.org','anonymous',0,?,'sent',1,0)").bind(JSON.stringify(item)).run()
 const snapshot=await get()
 assert.equal(snapshot.inbox.length,1)
 assert.equal(snapshot.dbBytes,114688)
 assert.equal(snapshot.archiveBytes,114688)
 assert.equal(snapshot.total,0)
 assert.equal(snapshot.usage,0)
 const input={action:'approve',id:'demo',...item}
 assert.equal(await post(input,'https://strivezs.com'),403)
 assert.equal(await post({...input,url:'javascript:bad'}),400)
 assert.equal(await post(input),200)
 assert.equal(await post(input),409)
 const current=await get();assert.equal(current.inbox.length,0);assert.equal(current.links.length,2)
 const id=current.links[0].id
 assert.equal(await post({...item,id,action:'save',name:'Renamed'}),200)
 assert.equal((await get()).links[0].name,'Renamed')
 assert.equal(await post({id,action:'remove'}),200)
 assert.equal((await get()).links.length,1)
})

import {publicContent} from '../studio.mjs'
async function loggedIn(){
 const db=database(),context={...env,DB:db,BRIEFS:db}
 const {fn,send,verify,code,mail}=fixture(context)
 const session=cookie(await verify(await send()),'session')
 const get=async(query='')=>(await fn(new Request(origin+'/api/studio'+query,{headers:{cookie:session}}),context)).json()
 const post=(payload,site)=>fn(request('/api/studio',payload,session,site),context)
 const reset=(payload,site)=>fn(request('/api/operation-password',payload,session,site),context)
 return {db,get,post,reset,code,mail,fn,context,session}
}
async function setTestPassword({reset,code},password='local-fixture-only'){
 assert.equal((await reset({action:'request'})).status,202)
 assert.equal((await reset({action:'set',code:code(),password})).status,200)
 return password
}
test('all sensitive requests require the current password even in an authenticated session',async()=>{
 const routes={
  action:['approve','reject','remove','save','sync','publish'],
  studio:['sources','publish-note','trash','unpublish','restore','backup'],
  media:['upload','edit','delete']
 }
 for(const [route,actions] of Object.entries(routes)){
  const auth=await loggedIn(),{fn,session,context,db}=auth
  context.IMAGES={}
  const attempt=(action,password)=>fn(request('/api/'+route,{action,password,revision:0},session),context)
  for(const cmd of actions)assert.equal((await attempt(cmd)).status,428,cmd)
  const password=await setTestPassword(auth)
  for(const cmd of actions){
   assert.equal((await attempt(cmd)).status,403,cmd)
   assert.equal((await attempt(cmd,'incorrect')).status,403,cmd)
   // Verify the shared gate and reset the failure counter without mutating content.
   assert.equal((await auth.post({action:'backup',password})).status,200)
  }
  assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action!='password-change'").first().n,0)
  assert.equal(db.prepare("SELECT count(*) n FROM media").first().n,0)
  assert.equal(db.prepare("SELECT count(*) n FROM manuscripts").first().n,0)
  assert.equal((await fn(new Request(origin+'/api/studio?backup=',{headers:{cookie:session}}),context)).status,405)
  assert.equal((await auth.post({action:'backup',last:'invalid',password})).status,400)
  assert.equal((await auth.post({action:'backup',password},'https://example.org')).status,403)
 }
})
test('manual sync and dispatch verify first and never forward the password',async t=>{
 const auth=await loggedIn(),{fn,session,context,db}=auth
 const password=await setTestPassword(auth)
 context.DISPATCH_TOKEN='mock-only'
 const requests=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  requests.push({url,options})
  return Response.json([])
 })
 const run=(action,password)=>fn(request('/api/action',{action,password},session),context)
 for(const action of ['publish','sync'])assert.equal((await run(action,'incorrect')).status,403)
 assert.equal(requests.length,0)
 for(const action of ['publish','sync'])assert.equal((await run(action,password)).status,200)
 assert.equal(requests.length,2)
 assert.match(requests[0].url,/dispatches$/)
 assert.match(requests[1].url,/brief-data\/index.json$/)
 assert.ok(!JSON.stringify(requests).includes(password))
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit').all()).includes(password))
})
test('draft isolation, conflict, revision restore, export and unpublish',async()=>{
 const auth=await loggedIn(),{db,get,post}=auth
 const draft={title:'稿件',category:'研究手记',summary:'简介',body:'草稿'}
 const create={action:'draft',draft,revision:0}
 assert.equal((await post(create,'https://strivezs.com')).status,403)
 assert.equal((await post({...create,draft:{...draft,body:'x'.repeat(490000)}})).status,400)
 const {id,revision}=await (await post(create)).json()
 assert.equal(revision,1)
 assert.deepEqual(await publicContent(db,'notes'),[])
 assert.equal(await publicContent(db,'notes/'+id),null)
 assert.equal((await get('?id='+id)).draft.body,'草稿')
 const password=await setTestPassword(auth)
 assert.equal((await post({...create,id,revision,action:'publish-note',password,draft:{...draft,body:'公开'}})).status,200)
 assert.equal((await post({...create,id,revision})).status,409)
 const changed={...draft,title:'私有标题',body:'不公开'}
 assert.equal((await post({...create,id,draft:changed,revision:2})).status,200)
 assert.equal((await publicContent(db,'notes/'+id)).body,'公开')
 assert.equal((await publicContent(db,'notes'))[0].title,'稿件')
 assert.equal((await get('?id='+id+'&rev=1')).body,'草稿')
 const [backup]=await (await post({action:'backup',password})).json()
 assert.deepEqual(backup.draft,changed)
 assert.equal(backup.published.body,'公开')
 assert.equal((await post({action:'unpublish',id,revision:3})).status,403)
 assert.equal((await post({action:'unpublish',id,revision:3,password})).status,200)
 assert.equal(await publicContent(db,'notes/'+id),null)
 for(let revision=4;revision<=10;revision++)assert.equal((await post({...create,id,revision})).status,200)
 assert.equal((await get('?id='+id)).versions.length,5)
 assert.equal(await publicContent(db,'notes/'+id+'/draft'),null)
})
test('only listed sources, preserve each channel, reject stale configuration',async()=>{
 const auth=await loggedIn(),{db,get,post}=auth,password=await setTestPassword(auth)
 const change=settings=>post({revision:0,action:'sources',settings,password})
 const {registry}=await get()
 assert.equal((await change({bad:'normal'})).status,400)
 assert.equal((await change({OpenAI:'https://example.org/feed'})).status,400)
 assert.equal((await change(Object.fromEntries(Object.keys(registry).map(k=>[k,'off'])))).status,400)
 assert.equal((await change({OpenAI:'off','arXiv ML':'high'})).status,200)
 assert.equal((await change({})).status,409)
 assert.deepEqual((await publicContent(db,'sources')).settings,{OpenAI:'off','arXiv ML':'high'})
 assert.deepEqual(await get('?id=sources&rev=0'),{})
})

test('password reset requires session-bound mail, expires and cannot replay',async()=>{
 const {db,reset,get,mail,code,fn,context}=await loggedIn()
 const password='fixture-strong-owner-phrase'
 const payload={action:'set',password}
 assert.equal((await reset({...payload,code:code()})).status,400)
 assert.equal((await reset({action:'request'},'https://example.org')).status,403)
 assert.equal((await reset({action:'request',email:'other@example.org'})).status,202)
 assert.equal(mail.at(-1).to,env.ADMIN_EMAIL)
 assert.equal((await reset({action:'request'})).status,429)
 const first=code()
 assert.equal((await fn(request('/api/operation-password',{...payload,code:first}),context)).status,403)
 assert.equal((await reset({...payload,code:first,password:'short'})).status,400)
 db.prepare('UPDATE operation_codes SET issued=issued-310000').run()
 assert.equal((await reset({...payload,code:first})).status,400)
 assert.equal((await get()).passwordSet,false)
 await reset({action:'request'})
 const correct=code()
 const attempts=await Promise.all([reset({...payload,code:correct}),reset({...payload,code:correct})])
 assert.deepEqual(attempts.map(o=>o.status).sort(),[200,400])
 assert.equal((await get()).passwordSet,true)
 assert.ok(!JSON.stringify(await get()).includes(password))
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM operation_secret').first()).includes(password))
})
test('trash and unpublish fail closed; lockout and rotation; restoring never republishes',async()=>{
 const auth=await loggedIn(),{db,post,get}=auth
 const draft={title:'公开标题',body:'稿件内容',summary:'',category:'研究手记'}
 const old=await setTestPassword(auth,'old-test-password')
 const {id,revision}=await (await post({action:'publish-note',revision:0,draft,password:old})).json()
 const trash={id,revision,action:'trash'}
 for(let i=0;i<5;i++)assert.equal((await post({...trash,password:'wrong'})).status,i===4?429:403)
 assert.equal((await post({...trash,password:old})).status,429)
 assert.equal((await publicContent(db,'notes/'+id)).title,draft.title)
 db.prepare('UPDATE operation_codes SET issued=issued-61000').run()
 const password=await setTestPassword(auth,'new-test-password')
 assert.equal((await post({...trash,password:old})).status,403)
 assert.equal((await post({...trash,password})).status,200)
 assert.equal(await publicContent(db,'notes/'+id),null)
 assert.ok((await get()).posts[0].removed)
 assert.equal((await post({id,action:'publish-note',revision:2,draft,password})).status,409)
 assert.equal((await post({id,action:'restore',revision:2,password})).status,200)
 assert.equal(await publicContent(db,'notes/'+id),null)
 assert.equal((await get('?id='+id)).draft.body,draft.body)
})

test('Markdown preview accepts only the configured HTTPS image hosts and local raster images',async()=>{
 const {runInNewContext}=await import('node:vm')
 const {secure}=await import('./auth.mjs')
 const files=['markdown-it.js','prose.js'].map(name=>readFileSync(new URL('public/'+name,import.meta.url),'utf8'))
 const context={URL}
 context.window=context
 runInNewContext(files.join('\n;'),context)
 const target={querySelectorAll:()=>[]}
 const render=text=>{context.renderNote(target,text);return target.innerHTML}
 const policy=secure['Content-Security-Policy'].match(/img-src ([^;]+)/)[1]
 assert.equal(policy,"'self' data: "+context.noteImages.hosts.map(h=>'https://'+h).join(' '))
 const src='image-storage-zs.test.upcdn.net/C5V6nu.png'
 for(const value of [src,'https://'+src]){
   const html=render('![图]('+value+')')
   assert.ok(html.includes('src="https://'+src+'"'))
   assert.match(html,/loading="lazy".*referrerpolicy="no-referrer"/)
 }
 for(const value of ['http://'+src,'javascript:alert(1)','https://strivezs.com.bad.example/a','https://user@strivezs.com/a','https://img.strivezs.com:8000/a','data:image/svg+xml;base64,YWJj']){
   assert.doesNotMatch(render('![图]('+value+')'),/<img/)
 }
 assert.match(render('![图](data:image/jpeg;base64,YWJj)'),/<img/)
 assert.doesNotMatch(render('`![图]('+src+')`'),/<img/)
})

async function gallery(){
 const auth=await loggedIn()
 const {context,fn,session}=auth
 auth.db.prepare('INSERT INTO image_check VALUES(1,?,0,0,1)').bind(Date.now()).run()
 const objects=new Map()
 const list=(filter='')=>fn(new Request(origin+'/api/media'+filter,{headers:{cookie:session}}),context).then(r=>r.json())
 const change=(value,site=origin)=>fn(request('/api/media',value,session,site),context)
 const password=await setTestPassword(auth)
 const file={action:'upload',password,category:'研究图表',title:'Test 图表',data:'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'}
 const bucket={put:(key,value)=>objects.set(key,value),delete:key=>objects.delete(key)}
 return {...auth,objects,list,change,file,bucket}
}
test('Media is opt-in, authenticated, origin checked, validated and paginated',async()=>{
 const {context,objects,list,change,file,bucket}=await gallery()
 assert.equal((await list()).enabled,false)
 assert.equal((await change(file)).status,503)
 context.IMAGES=bucket
 assert.equal((await change(file,'https://example.org')).status,403)
 for(const data of ['bad-data',btoa('<svg/>'),file.data.slice(0,-4)])assert.equal((await change({...file,data})).status,400)
 const res=await change(file)
 assert.equal(res.status,201)
 const item=await res.json()
 assert.equal(item.width,1);assert.equal(item.height,1)
 assert.equal(item.url,'https://img.strivezs.com/library/'+item.id+'.webp')
 assert.ok(objects.has('library/'+item.id+'.webp'))
 const first=await list('?q=test')
 assert.equal(first.items[0].id,item.id);assert.equal(first.used,item.bytes)
 assert.equal((await list('?page=2')).items.length,0)
 assert.equal((await change({action:'edit',password:file.password,id:item.id,title:'Figure',category:'其他'})).status,200)
 assert.equal((await list('?q=test')).count,0)
 assert.equal((await list('?category='+encodeURIComponent('其他'))).count,1)
})
test('Image sorting is global, stable across pages and restricted to known fields',async()=>{
 const {context,bucket,db,list}=await gallery()
 context.IMAGES=bucket
 const insert=db.prepare("INSERT INTO media VALUES(?,?,?,?,?,1,1,'ready')")
 for(let i=1;i<=27;i++)insert.bind(String(i).padStart(2,'0'),'File '+String(28-i).padStart(2,'0'),i%2?'其他':'文章配图',i,100-i).run()
 const all=[]
 for(const page of [1,2,3])all.push(...(await list('?sort=large&page='+page)).items.map(item=>item.id))
 assert.equal(new Set(all).size,27)
 assert.deepEqual(all,[...all].sort())
 assert.equal((await list('?sort=old')).items[0].id,'01')
 assert.equal((await list('?sort=name')).items[0].title,'File 01')
 assert.equal((await list('?sort=small&category='+encodeURIComponent('文章配图'))).items[0].id,'26')
 assert.equal((await list('?sort=unknown')).items[0].id,'27')
})
test('Media deletion requires operation password, cannot break drafts or public versions',async()=>{
 const {context,bucket,change,file,list,post,objects}=await gallery()
 context.IMAGES=bucket
 const item=await (await change(file)).json()
 const del={action:'delete',id:item.id}
 assert.equal((await change(del)).status,403)
 const {password}=file
 assert.equal((await change({...del,password:'invalid'})).status,403)
 const drop=()=>change({...del,password})
 const draft={title:'插图',body:'![图]('+item.url+')',summary:'',category:'工程实践'}
 const {id}=await (await post({action:'draft',revision:0,draft})).json()
 assert.ok(id)
 assert.equal((await list()).items[0].refs,1)
 assert.equal((await drop()).status,409)
 assert.equal((await post({action:'publish-note',password,revision:1,id,draft})).status,200)
 const revised={...draft,body:'已移除配图'}
 assert.equal((await post({action:'draft',revision:2,id,draft:revised})).status,200)
 assert.equal((await drop()).status,409)
 assert.equal((await post({action:'publish-note',password,revision:3,id,draft:revised})).status,200)
 assert.equal((await drop()).status,200)
 assert.equal(objects.size,0)
 assert.equal((await list()).used,0)
 assert.equal((await post({action:'publish-note',password,revision:4,id,draft})).status,409)
})
test('Capacity reservation, threshold and storage failures',async()=>{
 const {db,context,bucket,change,file,list}=await gallery()
 context.IMAGES={...bucket,put(){throw Error()}}
 assert.equal((await change(file)).status,503)
 assert.equal((await list()).total,0)
 db.prepare("INSERT INTO media VALUES('fixture','test','其他',1,7999999999,1,1,'ready')").run()
 context.IMAGES=bucket
 assert.equal((await list()).warning,true)
 assert.equal((await change(file)).status,413)
})

import {reserve,limits,usage} from '../images/budget.mjs'
import {serveImage} from '../images/worker.mjs'
import {checkImages,notifyImages} from './image-monitor.mjs'
test('Private image gateway caches, denies arbitrary objects and stops on stale inventory or daily/monthly caps',async()=>{
 const {bucket,objects,context,change,file,db}=await gallery()
 context.IMAGES=bucket
 context.IMAGE_LIMIT={limit:async()=>({success:true})}
 const item=await (await change(file)).json(),now=Date.now()
 let reads=0
 bucket.get=async key=>{reads++;return {body:objects.get(key),size:objects.get(key).length}}
 const run=(url=item.url,at=now,cache)=>serveImage(new Request(url),context,{waitUntil(){}},cache,at)
 const cached=new Map()
 const cache={match:k=>cached.get(k)?.clone(),put:async(k,v)=>cached.set(k,v)}
 assert.equal((await run('https://img.strivezs.com/')).status,404)
 assert.equal((await run('https://img.strivezs.com/library/'+crypto.randomUUID()+'.webp')).status,404)
 assert.equal((await run(item.url,now,cache)).headers.get('content-type'),'image/webp')
 assert.equal((await run(item.url+'?v=1',now,cache)).status,200)
 assert.equal(reads,1)
 assert.equal((await usage(db,now)).counters.today,1)
 assert.notEqual((await run(item.url,now+3600000)).status,200)
 db.prepare('UPDATE image_ops SET reads=?,writes=?').bind(limits.today,limits.writes).run()
 assert.notEqual((await run()).status,200)
 assert.equal(await reserve(db,'write',now),false)
 assert.equal(await reserve(db,'list',now),false)
 assert.equal(reads,1)
 db.prepare("UPDATE image_ops SET reads=?,day='2026-08-01'").bind(limits.reads).run()
 const next=Date.UTC(2026,7,2)
 db.prepare('UPDATE image_check SET checked=?').bind(next).run()
 assert.equal(await reserve(db,'read',next,item.id),false)
 db.prepare('UPDATE image_check SET checked=?').bind(Date.UTC(2026,8,1)).run()
 assert.equal(await reserve(db,'read',Date.UTC(2026,8,1),item.id),true)
 assert.equal(await reserve(db,'write',Date.UTC(2026,8,1)),true)
})
test('R2 inventory, threshold alerts, deduplication, retry and automatic recovery use fake mail only',async()=>{
 const {bucket,context,db,change,file}=await gallery()
 context.IMAGES=bucket
 let pages=0
 bucket.list=async()=>({objects:[],truncated:++pages===1,cursor:'next'})
 const now=Date.now(),mails=[]
 const send=async(e,from,message)=>mails.push(message)
 let report=await checkImages(context,send,now)
 assert.equal(report.counters.writes,2)
 assert.equal(report.healthy,true);assert.equal(mails.length,0)
 db.prepare('UPDATE image_ops SET reads=?').bind(limits.today*.7).run()
 await Promise.all([notifyImages(context,send,now),notifyImages(context,send,now)])
 assert.equal(mails.length,1)
 assert.ok(mails[0].includes('To: '+env.ADMIN_EMAIL))
 db.prepare('UPDATE image_ops SET reads=?').bind(limits.today*.9).run()
 await assert.rejects(notifyImages(context,async()=>{throw Error('mock')},now))
 await notifyImages(context,send,now+900000);assert.equal(mails.length,2)
 db.prepare('UPDATE image_ops SET reads=?').bind(limits.today).run()
 await notifyImages(context,send,now);assert.equal(mails.length,3)
 bucket.list=async()=>({objects:[{size:52}]})
 assert.equal((await checkImages(context,send,now)).healthy,false)
 assert.equal((await change(file)).status,503)
 assert.equal(mails.length,4)
 bucket.list=async()=>({objects:[]})
 assert.equal((await checkImages(context,send,now)).healthy,true)
 assert.equal((await change(file)).status,201)
})

test('dashboard reads are private, time bounded, filter unpublished and omit sensitive audit data',async()=>{
 const {db,context,fn,session}=await loggedIn()
 const get=path=>fn(new Request(origin+'/api/'+path,{headers:{cookie:session}}),context)
 const now=Date.now(),day=ago=>new Date(now+28800000-ago*86400000).toISOString().slice(0,10)
 const id=crypto.randomUUID(),article='m:'+id
 db.prepare('INSERT INTO manuscripts(id,revision,edited,draft,published,published_at,live_revision) VALUES(?,2,?,?,?,?,1)')
   .bind(id,now,'{"title":"private"}','{"title":"Published"}',now).run()
 db.prepare('INSERT INTO audit VALUES(?,?,?)').bind(now,'draft','private').run()
 db.prepare('INSERT INTO ops_checks VALUES(?,?,?,0)').bind(1,now,'["issue"]').run()
 for(const n of [0,6,7,29,30]){
  db.prepare('INSERT INTO daily VALUES(?,7,4)').bind(day(n)).run()
  db.prepare('INSERT INTO traffic_articles VALUES(?,?,3)').bind(day(n),article).run()
  db.prepare("INSERT INTO traffic_sources VALUES(?,'search',7)").bind(day(n)).run()
 }
 db.prepare("INSERT INTO traffic_articles VALUES(?,'e:ai-daily-2026-10-10',2)").bind(day(0)).run()
 db.prepare("INSERT INTO traffic_articles VALUES(?,'z:finance-daily-2026-10-11',9)").bind(day(0)).run()
 db.prepare("INSERT INTO editions(path,month,payload) VALUES('ai-daily-2026-10-10.html','2026-10','{}')").run()
 for(const [range,n] of [[7,2],[14,3],[30,4]]){
  const res=await get('analytics?days='+range)
  assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/)
  const result=await res.json()
  assert.equal(result.articles.length,2);assert.equal(result.articles[0].pv,n*3)
  assert.equal(result.articles[0].title,'Published')
  assert.equal(result.articles[1].path,'en/ai-daily-2026-10-10.html')
  assert.equal(result.sources[0].pv,n*7)
  assert.equal(result.daily.length,n)
  assert.ok(!JSON.stringify(result).includes('private'))
 }
 assert.equal((await get('analytics?days=365')).status,400)
 const ops=await (await get('operations')).json()
 assert.equal(ops.content.changes,1)
 assert.equal(ops.content.published,1)
 assert.deepEqual(ops.checks[0].issues,['issue'])
 assert.ok(!JSON.stringify(ops).includes('private'))
 db.prepare('UPDATE manuscripts SET published=NULL WHERE id=?').bind(id).run()
 assert.equal((await (await get('analytics')).json()).articles.length,1)
 assert.equal((await fn(request('/api/operations',{},session),context)).status,404)
})

import {ranges,analytics,reportCSV} from './dashboard.mjs'
test('Beijing periods cover full calendar months, rolling windows, leap years and strict custom dates',async()=>{
 const period=(s,now='2025-03-02')=>ranges(new URLSearchParams(s),now,'2023-07-12')
 assert.deepEqual(period('days=previousMonth').yearAgo,{first:'2024-02-01',last:'2024-02-29',days:29})
 assert.deepEqual(period('days=previousMonth').previous,{first:'2025-01-01',last:'2025-01-31',days:31})
 assert.equal(period('days=previousYear').days,366)
 assert.equal(period('days=year').days,61)
 assert.equal(period('days=90').first,'2024-12-03')
 assert.equal(period('days=all').first,'2023-07-12')
 assert.equal(period('days=month','2026-01-01').first,'2026-01-01')
 assert.equal(period('days=previousMonth','2026-01-01').last,'2025-12-31')
 const leap=period('days=custom&from=2024-02-29&to=2024-02-29')
 assert.equal(leap.days,1);assert.equal(leap.yearAgo.first,'2023-02-28')
 assert.deepEqual(leap.previous,{first:'2024-02-28',last:'2024-02-28',days:1})
 for(const query of ['days=custom','days=7&days=30','days=all&from=2024-01-01','days=custom&from=2024-02-30&to=2024-03-01',
  'days=custom&from=2025-01-10&to=2025-01-01','days=custom&from=2024-01-01&to=2025-03-03'])assert.equal(period(query),null)
 const db=database()
 const data=await analytics({DB:db},new URLSearchParams('days=year'),Date.parse('2025-12-31T16:00Z'))
 assert.equal(data.first,'2026-01-01');assert.equal(data.last,data.first)
 assert.equal(data.earliest,null);assert.deepEqual(data.daily,[])
})
test('historical aggregates, period comparisons and operation-password protected CSV export',async()=>{
 const auth=await loggedIn()
 const {db,fn,session,context}=auth
 const url='/api/analytics?days=custom&from=2024-03-01&to=2024-03-03'
 const post=(password,site=origin)=>fn(request(url,{action:'export-analytics',password},session,site),context)
 for(const [d,n] of [['2023-03-02',10],['2024-02-27',12],['2024-02-28',16],['2024-02-29',20],['2024-03-01',40],['2024-03-03',60],['2024-03-04',999]]){
  db.prepare('INSERT INTO daily VALUES(?,?,?)').bind(d,n,n/2).run()
  db.prepare("INSERT INTO regions VALUES(?,'CN',?)").bind(d,n).run()
  db.prepare("INSERT INTO traffic_sources VALUES(?,'search',?)").bind(d,n).run()
 }
 const get=await fn(new Request(origin+url,{headers:{cookie:session}}),context)
 const data=await get.json()
 assert.equal(data.daily.length,2);assert.equal(data.days,3)
 assert.equal(data.previous.pv,48);assert.equal(data.previous.uv,8)
 assert.equal(data.yearAgo.recorded,1);assert.equal(data.yearAgo.pv,10)
 assert.equal(data.sources[0].pv,100);assert.equal(data.countries[0].pv,100)
 assert.equal((await post('')).status,428)
 const password=await setTestPassword(auth)
 assert.equal((await post('wrong')).status,403)
 assert.equal((await post(password,'https://example.org')).status,403)
 assert.equal((await fn(request(url,{action:'export-analytics',password}),context)).status,403)
 const res=await post(password)
 assert.equal(res.status,200)
 assert.match(res.headers.get('content-type'),/text\/csv/);assert.match(res.headers.get('cache-control'),/no-store/)
 assert.match(res.headers.get('content-disposition'),/2024-03-01-2024-03-03/)
 const csv=await res.text()
 assert.match(csv,/"每月","2024-03-01","2024-03-03","2024-03","100","25","2"/)
 assert.match(csv,/"每年".*"2024","100","25","2"/)
 assert.doesNotMatch(csv,/999|private|password|local-fixture-only/)
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='export-analytics'").first().n,1)
 const title='  =SUM(1,2)"'
 const safe=reportCSV({...data,articles:[{title,pv:2,path:'notes.html',lang:'zh'}]})
 assert.ok(safe.includes(`"'  =SUM(1,2)"""`))
})

import {maintain} from './maintenance.mjs'
import {modelStatus} from './models.mjs'
import {createHmac} from 'node:crypto'
test('model reporting is write-only, signature checked, bounded, idempotent and excludes untrusted fields',async()=>{
 const {db,context,fn,session}=await loggedIn()
 const now=Math.floor(Date.now()/1000)
 const payload={run:'101-1',stamp:now,events:[{type:'start',keys:[true,true]},
  {type:'call',issue:'ai-daily-2026-12-20.html',at:now,model:'gemini-helium',ms:320,notes:0,result:'http503',error:'private response'},
  {type:'call',issue:'ai-daily-2026-12-20.html',at:now,model:'openrouter/free',ms:5900,notes:3,result:'accepted'},
  {type:'finish',counts:[1,1]}]}
 function send(obj,key='a'.repeat(64)){
  const body=JSON.stringify(obj)
  const signature=createHmac('sha256',key).update(body).digest('hex')
  return fn(new Request(origin+'/internal/model-report',{method:'POST',body,headers:{'Content-Length':String(Buffer.byteLength(body)),
   'Content-Type':'application/json','X-Report-Signature':signature}}),context)
 }
 assert.equal((await send(payload)).status,403)
 context.MODEL_REPORT_KEY='a'.repeat(64)
 assert.equal((await send(payload,'b'.repeat(64))).status,403)
 assert.equal((await send({...payload,stamp:now-400})).status,403)
 assert.equal((await send({...payload,events:[payload.events[0],{...payload.events[1],model:'paid'}]})).status,403)
 assert.equal((await send(payload)).status,204)
 assert.equal((await send(payload)).status,204)
 assert.equal(db.prepare('select count(*) n from model_runs').first().n,1)
 assert.doesNotMatch(db.prepare('select events from model_runs').first().events,/private/)
 const status=await modelStatus(context)
 assert.equal(status.providers[0].ok,0);assert.equal(status.providers[1].ok,1)
 const path=origin+'/api/maintenance'
 const get=await fn(new Request(path,{headers:{cookie:session}}),context)
 assert.equal(get.status,200);assert.match(get.headers.get('cache-control'),/no-store/)
 assert.equal((await get.json()).models.events.length,2)
 assert.equal((await fn(new Request(path,{headers:{Authorization:'Bearer '+context.MODEL_REPORT_KEY}}),context)).status,403)
 assert.equal((await modelStatus(context,(now+86405)*1000)).providers[0].count,0)
 await maintain(context,(now+31*86400)*1000)
 assert.equal(db.prepare('select count(*) n from model_runs').first().n,0)
})
test('capacity monitoring needs no object storage and exposes read-only, authenticated data',async()=>{
 const {context,db,fn,session}=await loggedIn()
 context.BRIEFS=database()
 const prepare=db.prepare
 const now=Date.parse('2026-12-03T03:00Z')
 assert.deepEqual(await maintain(context,now),[])
 assert.deepEqual(await maintain(context,now+900000),[])
 assert.equal(db.prepare('SELECT COUNT(*) n FROM storage_days').first().n,1)
 const path=origin+'/api/maintenance'
 const data=await (await fn(new Request(path,{headers:{cookie:session}}),context)).json()
 assert.equal(data.history[0].briefs,114688)
 assert.equal(data.history[0].community,114688)
 assert.deepEqual(data.errors,[])
 assert.deepEqual(Object.keys(data).sort(),['errors','history','limit','models'])
 assert.equal((await fn(request('/api/maintenance',{action:'restore'},session),context)).status,405)
 for(const [n,label] of [[350000000,'70%'],[425000000,'85%'],[475000000,'95%']]){
  db.prepare=sql=>sql.includes('sqlite_master')?{all:()=>({meta:{size_after:n}})}:prepare(sql)
  const errors=await maintain(context,now)
  assert.equal(errors.length,1)
  assert.ok(errors[0].includes(label))
 }
})
test('failed measurements and stale telemetry do not mask a healthy database',async()=>{
 const {context,db}=await loggedIn()
 context.MODEL_REPORT_KEY='a'.repeat(64)
 const now=Date.parse('2026-12-04T03:00Z')
 db.prepare("INSERT INTO model_runs VALUES('1-1',?,'[]')").bind(now-13*3600000).run()
 context.BRIEFS={prepare:()=>{throw Error('unavailable')}}
 const errors=await maintain(context,now)
 assert.ok(errors.includes('简报库容量暂时无法核实'))
 assert.ok(errors.includes('模型用量已超过 12 小时未同步'))
 assert.equal(db.prepare('SELECT briefs FROM storage_days').first().briefs,null)
})

import {searchReport,monitorSearch,compareSearchWeeks} from './search.mjs'
test('SEO keeps site referrals distinct from missing provider reports and never returns credentials',async()=>{
 const {context,db,fn,session}=await loggedIn()
 db.prepare("INSERT INTO traffic_sources VALUES('2026-12-20','search',2),('2026-12-20','direct',8),('2026-01-01','search',13)").run()
 const report=await searchReport(context,Date.parse('2026-12-24T03:00Z'),async()=>({pages:847}))
 assert.match(report.headers.get('cache-control'),/no-store/)
 const data=await report.json()
 assert.equal(data.traffic.length,1)
 assert.equal(data.traffic[0].search,2);assert.equal(data.traffic[0].total,10)
 assert.equal(data.google.status,'unconfigured')
 assert.equal(data.bing.status,'unconfigured')
 assert.equal(data.site.pages,847)
 assert.equal((await fn(request('/api/search',{action:'change'},session),context)).status,404)
})
test('read-only provider integration filters time ranges, uses the verified property and isolates failures',async t=>{
 const {context}=await loggedIn()
 const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
 const key=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')
 context.GSC_SERVICE_ACCOUNT=JSON.stringify({client_email:'example@example.org',private_key:key})
 context.BING_WEBMASTER_KEY='sample-key'
 const calls=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const u=new URL(url)
  calls.push(u.pathname)
  assert.equal(options.redirect,'manual')
  if(u.hostname==='www.bing.com'){
   assert.equal(u.searchParams.get('siteUrl'),'https://www.strivezs.com/')
   assert.equal(u.searchParams.get('apikey'),'sample-key')
   if(u.pathname.endsWith('GetCrawlStats'))return Response.json({d:[{Date:'2026-12-22',InIndex:222,CrawlErrors:2}]})
   if(u.pathname.endsWith('GetQueryStats')||u.pathname.endsWith('GetPageStats')){
    const page=u.pathname.endsWith('GetPageStats')
    return Response.json({d:[{Date:'/Date('+Date.parse('2026-12-18')+'-0700)/',Query:page?'https://strivezs.com/ai.html?tracking=secret':'LeetCode',Clicks:4,Impressions:11,AvgImpressionPosition:3.2},
     {Date:'2026-12-11',Query:'old',Clicks:100,Impressions:150}]})
   }
   return Response.json({d:[{Date:'/Date('+Date.parse('2026-12-20')+')/',Clicks:7,Impressions:22},{Date:'2026-01-01',Clicks:99,Impressions:999}]})
  }
  if(u.hostname==='oauth2.googleapis.com'){
   const claims=JSON.parse(Buffer.from(options.body.get('assertion').split('.')[1],'base64url'))
   assert.ok(claims.scope.endsWith('/webmasters.readonly'))
   return Response.json({access_token:'local-only'})
  }
  assert.equal(options.headers.Authorization,'Bearer local-only')
  if(u.hostname==='searchconsole.googleapis.com'){
   const item=JSON.parse(options.body)
   assert.equal(item.siteUrl,'sc-domain:strivezs.com')
   assert.ok(['','ai.html','finance.html','archive.html'].includes(item.inspectionUrl.replace('https://strivezs.com/','')))
   return Response.json({inspectionResult:{indexStatusResult:{verdict:'PASS',coverageState:'已编入索引',googleCanonical:item.inspectionUrl}}})
  }
  assert.ok(u.pathname.includes('sc-domain%3Astrivezs.com'))
  if(u.pathname.endsWith('/sitemaps'))return Response.json({sitemap:[{path:'https://strivezs.com/sitemap.xml'}]})
  const {dimensions:[dimension]}=JSON.parse(options.body)
  if(dimension!=='date')return Response.json({rows:[{keys:[dimension==='query'?'深度学习':'https://strivezs.com/finance.html'],clicks:1,impressions:4,position:1.8}]})
  return Response.json({rows:[{keys:['2026-12-12'],clicks:5,impressions:18}]})
 })
 const now=Date.parse('2026-12-24T06:00Z')
 const report=await (await searchReport(context,now,async()=>null)).json()
 assert.equal(report.google.clicks,5);assert.equal(report.google.submitted,1)
 assert.equal(report.bing.clicks,7);assert.equal(calls.length,13)
 assert.equal(report.google.queries[0].name,'深度学习')
 assert.equal(report.google.pages[0].position,1.8)
 assert.equal(report.google.checks.length,4)
 assert.ok(report.google.checks.every(c=>c.verdict==='PASS'&&!c.different))
 assert.equal(report.bing.queryDate,'2026-12-18')
 assert.equal(report.bing.queries.length,1)
 assert.equal(report.bing.queries[0].name,'LeetCode')
 assert.equal(report.bing.pages[0].name,'/ai.html')
 assert.equal(report.bing.crawl.indexed,222)
 assert.doesNotMatch(JSON.stringify(report),/sample-key|local-only|private_key|tracking=secret/)
 context.GSC_SERVICE_ACCOUNT='invalid'
 const again=await (await searchReport(context,now,async()=>{throw Error()})).json()
 assert.equal(again.site,null);assert.equal(again.google.status,'error');assert.equal(again.bing.status,'ok')
})

test('scheduled SEO alerts require sustained complete data and store no search terms, tokens or URLs',async t=>{
 const {context,transport,mail}=fixture()
 const db=context.DB
 const now=Date.parse('2026-12-24T03:00Z'),day=86400000
 const stamp=n=>new Date(now+n*day).toISOString().slice(0,10)
 let calls=0
 t.mock.method(globalThis,'fetch',async url=>{
  calls++
  assert.equal(new URL(url).pathname,'/webmaster/api.svc/json/GetRankAndTrafficStats')
  return Response.json({d:Array.from({length:25},(_,i)=>({Date:stamp(i-20),Clicks:i<11?15:1,Impressions:100,Query:'Private phrase'}))})
 })
 await monitorSearch(context,transport,now)
 assert.equal(calls,0)
 context.BING_WEBMASTER_KEY='test-key'
 const initial=mail.length
 await monitorSearch(context,transport,now)
 await monitorSearch(context,transport,now+900000)
 assert.equal(mail.length,initial)
 assert.equal(calls,1)
 await monitorSearch(context,transport,now+day)
 assert.equal(mail.length,initial+1)
 assert.equal(mail.at(-1).to,env.ADMIN_EMAIL)
 await monitorSearch(context,transport,now+day*2)
 assert.equal(mail.length,initial+1)
 const row=db.prepare("SELECT value FROM ops_state WHERE key='search-monitor'").first()
 assert.doesNotMatch(row.value,/Private phrase|test-key|https:|apikey|series/)
 assert.equal(JSON.parse(row.value).Bing.sent,now+day)
 const series=Array.from({length:14},(_,i)=>({date:stamp(i-13),clicks:i<7?1:0,impressions:0}))
 assert.deepEqual(compareSearchWeeks(series,stamp(0)),[])
 assert.equal(compareSearchWeeks(series.slice(1),stamp(0)),null)
 assert.equal(compareSearchWeeks(series,stamp(1)),null)
})
test('optional ranking or crawl failure does not hide traffic, provider errors never echo private URLs',async t=>{
 const {context}=await loggedIn()
 context.BING_WEBMASTER_KEY='mock-bing-value'
 let main=true
 t.mock.method(globalThis,'fetch',async url=>{
  if(main&&new URL(url).pathname.endsWith('GetRankAndTrafficStats'))return Response.json({d:[]})
  return new Response(String(url),{status:403})
 })
 const run=async()=>await (await searchReport(context,Date.now(),async()=>null)).json()
 const data=await run()
 assert.equal(data.bing.status,'empty')
 assert.equal(data.bing.queries,null)
 assert.equal(data.bing.crawl,null)
 main=false
 const err=await run()
 assert.deepEqual(err.bing,{status:'error',reason:'permission'})
 assert.doesNotMatch(JSON.stringify(err),/mock-bing-value|apikey/)
})

test('Workers rejects redirects without forwarding credentials or reading a redirect as a report',async t=>{
 const {context}=await loggedIn()
 context.BING_WEBMASTER_KEY='mock-bing-value'
 const calls=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls.push([new URL(url).hostname,options.redirect])
  return Response.json({d:[]},{status:302,headers:{Location:'https://other.example/'}})
 })
 const data=await (await searchReport(context,Date.now(),async()=>null)).json()
 assert.deepEqual(calls,[['www.bing.com','manual']])
 assert.equal(data.bing.status,'error')
 assert.doesNotMatch(JSON.stringify(data),/mock-bing-value|other\.example|apikey/)
})

test('OAuth refresh is used by both live and scheduled reports and sends no credential to the browser or D1',async t=>{
 const {context,transport}=fixture()
 const now=Date.parse('2026-12-24T06:00Z')
 context.GSC_OAUTH=JSON.stringify({client_id:'mock-client',client_secret:'mock-private',refresh_token:'mock-refresh'})
 context.GSC_SERVICE_ACCOUNT='unused'
 let tokens=0
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.redirect,'manual')
  if(String(url)==='https://oauth2.googleapis.com/token'){
   assert.equal(options.method,'POST')
   assert.deepEqual(Object.fromEntries(options.body),{...JSON.parse(context.GSC_OAUTH),grant_type:'refresh_token'})
   tokens++
   return Response.json({scope:'https://www.googleapis.com/auth/webmasters.readonly',access_token:'mock-access'})
  }
  assert.equal(options.headers.Authorization,'Bearer mock-access')
  assert.match(String(url),/^https:\/\/(www\.googleapis\.com\/webmasters\/v3\/sites\/sc-domain%3Astrivezs.com\/|searchconsole\.googleapis\.com\/v1\/urlInspection\/)/)
  return Response.json({rows:[{keys:['2026-12-16'],clicks:2,impressions:8}]})
 })
 const result=await (await searchReport(context,now,async()=>null)).json()
 assert.equal(result.google.clicks,2)
 await monitorSearch(context,transport,now)
 const row=context.DB.prepare("SELECT value FROM ops_state WHERE key='search-monitor'").first()
 assert.equal(JSON.parse(row.value).Google.status,'ok')
 assert.equal(tokens,2)
 assert.doesNotMatch(JSON.stringify(result)+row.value,/mock-|refresh_token|client_secret|access_token/)
})

test('revoked or excessive OAuth grants fail closed and keep Bing available',async t=>{
 const {context}=fixture()
 context.GSC_OAUTH=JSON.stringify({client_id:'sample',client_secret:'private',refresh_token:'credential'})
 context.BING_WEBMASTER_KEY='test-only'
 let revoked=true
 t.mock.method(globalThis,'fetch',async url=>{
  if(new URL(url).hostname==='www.bing.com')return Response.json({d:[]})
  assert.equal(url,'https://oauth2.googleapis.com/token')
  return revoked?Response.json({error:'invalid_grant',error_description:'credential'},{status:400}):
   Response.json({access_token:'sensitive',scope:'https://www.googleapis.com/auth/webmasters'})
 })
 for(const state of [true,false]){
  revoked=state
  const result=await (await searchReport(context,Date.now(),async()=>null)).json()
  assert.deepEqual(result.google,{status:'error',reason:'auth'})
  assert.equal(result.bing.status,'empty')
  assert.doesNotMatch(JSON.stringify(result),/credential|sensitive|private|invalid_grant/)
 }
})

test('reading quality is aggregated independently and incomplete days do not fire traffic spikes',async()=>{
 const {context}=fixture(),db=context.DB
 for(const [day,pv] of [[1,20],[2,35],[3,40],[4,300],[5,900]])
   await db.prepare('INSERT INTO daily VALUES(?,?,1)').bind('2026-10-0'+day,pv).run()
 await db.prepare("INSERT INTO reading_days VALUES('2026-10-04',20,10,7,5,190,3)").run()
 const data=await analytics(context,new URLSearchParams('days=7'),Date.parse('2026-10-05T02:00Z'))
 assert.deepEqual(data.spikes,[{day:'2026-10-04',pv:300,median:35}])
 assert.equal(data.activity[0].finishes,5)
 assert.doesNotMatch(JSON.stringify(data),/marker|receipt/)
})

test('WeChat composition only reads fixed public files after admin login',async t=>{
 const {fn,context,send,verify}=fixture()
 const token=cookie(await verify(await send()),'session')
 const calls=[]
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   calls.push(url);assert.equal(options.redirect,'manual')
   if(url.endsWith('2026-11.json'))return Response.redirect('https://example.org/redirect')
   assert.equal(options.headers,undefined)
   return Response.json(['sample'])
 })
 const get=file=>fn(new Request(origin+'/api/wechat?file='+encodeURIComponent(file),{headers:{cookie:token}}),context)
 for(const bad of ['../admin','https://example.org','2026-00','2026-13','2026-09.json',''])assert.equal((await get(bad)).status,400)
 assert.equal(calls.length,0)
 assert.equal((await get('2026-11')).status,503)
 assert.equal(calls.length,1)
 for(const f of ['index','wechat','2026-12']){
  const response=await get(f)
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  assert.equal(calls.at(-1),'https://strivezs.com/brief-data/'+f+'.json')
 }
 assert.equal((await fn(request('/api/wechat?file=index',{},token),context)).status,404)
})
