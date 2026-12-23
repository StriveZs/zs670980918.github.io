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
 for(const path of ['/','/index.html','/admin.css','/admin.js','/studio.js','/prose.js','/api/studio','/api/studio?backup=','/api/operation-password','/api/overview','/api/action']){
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
 const db=database(),context={...env,DB:db,BRIEFS:db}
 const {fn,send,verify}=fixture(context)
 const res=await send()
 const session=cookie(await verify(res),'session')
 const get=async()=>await (await fn(new Request(origin+'/api/overview',{headers:{cookie:session}}),context)).json()
 const post=async(payload,site=origin)=>(await fn(request('/api/action',payload,session,site),context)).status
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
 return {db,get,post,reset,code,mail,fn,context}
}
test('draft isolation, conflict, revision restore, export and unpublish',async()=>{
 const {db,get,post,reset,code}=await loggedIn()
 const draft={title:'稿件',category:'研究手记',summary:'简介',body:'草稿'}
 const create={action:'draft',draft,revision:0}
 assert.equal((await post(create,'https://strivezs.com')).status,403)
 assert.equal((await post({...create,draft:{...draft,body:'x'.repeat(490000)}})).status,400)
 const {id,revision}=await (await post(create)).json()
 assert.equal(revision,1)
 assert.deepEqual(await publicContent(db,'notes'),[])
 assert.equal(await publicContent(db,'notes/'+id),null)
 assert.equal((await get('?id='+id)).draft.body,'草稿')
 assert.equal((await post({...create,id,revision,action:'publish-note',draft:{...draft,body:'公开'}})).status,200)
 assert.equal((await post({...create,id,revision})).status,409)
 const changed={...draft,title:'私有标题',body:'不公开'}
 assert.equal((await post({...create,id,draft:changed,revision:2})).status,200)
 assert.equal((await publicContent(db,'notes/'+id)).body,'公开')
 assert.equal((await publicContent(db,'notes'))[0].title,'稿件')
 assert.equal((await get('?id='+id+'&rev=1')).body,'草稿')
 const [backup]=await get('?backup=')
 assert.deepEqual(backup.draft,changed)
 assert.equal(backup.published.body,'公开')
 const password='local-fixture-only'
 assert.equal((await post({action:'unpublish',id,revision:3})).status,428)
 assert.equal((await reset({action:'request'})).status,202)
 assert.equal((await reset({action:'set',code:code(),password})).status,200)
 assert.equal((await post({action:'unpublish',id,revision:3})).status,403)
 assert.equal((await post({action:'unpublish',id,revision:3,password})).status,200)
 assert.equal(await publicContent(db,'notes/'+id),null)
 for(let revision=4;revision<=10;revision++)assert.equal((await post({...create,id,revision})).status,200)
 assert.equal((await get('?id='+id)).versions.length,5)
 assert.equal(await publicContent(db,'notes/'+id+'/draft'),null)
})
test('only listed sources, preserve each channel, reject stale configuration',async()=>{
 const {db,get,post}=await loggedIn()
 const change=settings=>post({revision:0,action:'sources',settings})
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
 const {db,reset,post,code,get}=await loggedIn()
 const draft={title:'公开标题',body:'稿件内容',summary:'',category:'研究手记'}
 const {id,revision}=await (await post({action:'publish-note',revision:0,draft})).json()
 const trash={id,revision,action:'trash'}
 assert.equal((await post(trash)).status,428)
 const change=async password=>{
  assert.equal((await reset({action:'request'})).status,202)
  assert.equal((await reset({action:'set',code:code(),password})).status,200)
 }
 const old='old-test-password',password='new-test-password'
 await change(old)
 for(let i=0;i<5;i++)assert.equal((await post({...trash,password:'wrong'})).status,i===4?429:403)
 assert.equal((await post({...trash,password:old})).status,429)
 assert.equal((await publicContent(db,'notes/'+id)).title,draft.title)
 db.prepare('UPDATE operation_codes SET issued=issued-61000').run()
 await change(password)
 assert.equal((await post({...trash,password:old})).status,403)
 assert.equal((await post({...trash,password})).status,200)
 assert.equal(await publicContent(db,'notes/'+id),null)
 assert.ok((await get()).posts[0].removed)
 assert.equal((await post({id,action:'publish-note',revision:2,draft})).status,409)
 assert.equal((await post({id,action:'restore',revision:2})).status,200)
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
