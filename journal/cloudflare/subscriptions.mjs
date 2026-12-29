import {allow,challenge,verify} from './guard.mjs'
import {closed} from './briefs/worker.mjs'

const site='https://strivezs.com', encoder=new TextEncoder(), day=86400000
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const keyBytes=env=>Uint8Array.from(env.MAIL_DATA_KEY.match(/../g),x=>parseInt(x,16))
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const hash=async text=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)))
const reply=(status,data={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const ready=env=>/^[a-f0-9]{64}$/.test(env.MAIL_DATA_KEY||'')
const enabled=env=>ready(env)&&env.MAIL_ENABLED==='yes'&&!!env.RESEND_API_KEY&&!!challenge(env)
async function address(env,id,value,encrypt){
 const key=await crypto.subtle.importKey('raw',keyBytes(env),'AES-GCM',false,['encrypt','decrypt'])
 const bytes=encrypt?encoder.encode(value):Uint8Array.from(atob(value),x=>x.charCodeAt(0))
 const iv=encrypt?crypto.getRandomValues(new Uint8Array(12)):bytes.slice(0,12)
 const alg={name:'AES-GCM',iv,additionalData:encoder.encode(id)}
 if(encrypt){
  const data=await crypto.subtle.encrypt(alg,key,bytes)
  return btoa(String.fromCharCode(...iv,...new Uint8Array(data)))
 }
 return new TextDecoder().decode(await crypto.subtle.decrypt(alg,key,bytes.slice(12)))
}
async function reserve(db,now,confirm){
 const result=await db.prepare(`INSERT INTO mail_budget VALUES(?,1,?)
 ON CONFLICT(day) DO UPDATE SET sends=sends+1,confirmations=confirmations+excluded.confirmations
 WHERE sends<60 AND confirmations+excluded.confirmations<=15`)
 .bind(new Date(now).toISOString().slice(0,10),Number(confirm)).run()
 return !!result.meta.changes
}
async function send(env,to,subject,text,id){
 const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',
  headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':id},
  body:JSON.stringify({from:'StriveZs <briefs@strivezs.com>',to:[to],subject,text}),signal:AbortSignal.timeout(7500)})
 if(!r.ok)throw Error('Delivery unavailable')
}
const names={daily:'日报',weekly:'周报',monthly:'月报'}
const channels={ai:'AI',finance:'金融','ai,finance':'AI 与金融'}
export async function subscription(req,env,now){
 const db=env.DB
 if(req.method==='GET'){
  const active=enabled(env)
  return reply(200,{active,sitekey:active?challenge(env).site:''})
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==site||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply(403)
 if(!ready(env))return reply(503)
 if(!await allow(req,env.FORM_LIMIT))return reply(429)
 const n=Number(req.headers.get('Content-Length'))
 if(!n||n>3072)return reply(413)
 let data
 try{data=await req.json()}catch{return reply(400)}
 if(!data||typeof data!=='object')return reply(400)
 const {action,code,topics,cadence}=data
 if(action==='stop'||action==='confirm'){
  if(typeof code!=='string'||!/^[0-9a-f]{64}$/.test(code))return reply(400)
  if(action==='stop'){
   await db.batch([db.prepare('DELETE FROM mail_pending WHERE id IN (SELECT id FROM mail_readers WHERE stop=?)').bind(code),
    db.prepare('DELETE FROM mail_readers WHERE stop=?').bind(code)])
   return reply(200)
  }
  if(!enabled(env))return reply(503)
  const digest=await hash(code)
  const [res]=await db.batch([
   db.prepare(`INSERT OR REPLACE INTO mail_readers(id,address,topics,cadence,since,stop)
   SELECT id,address,topics,cadence,?,? FROM mail_pending WHERE token=? AND created>? RETURNING 1`)
    .bind(now,token(),digest,now-day),
   db.prepare('DELETE FROM mail_pending WHERE token=?').bind(digest)])
  return reply((res.meta?.changes||res.results?.length)?200:410)
 }
 if(action!=='join'||typeof data.email!=='string'||data.email.length>254||
   !/^[a-z0-9_+.-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i.test(data.email)||
   typeof topics!=='string'||!Object.hasOwn(channels,topics)||typeof cadence!=='string'||!Object.hasOwn(names,cadence)||data.consent!==true)return reply(400)
 if(!enabled(env))return reply(503)
 if(!await verify(env,data.challenge,fetch,'subscribe'))return reply(403)
 const ip=req.headers.get('CF-Connecting-IP')
 if(!ip)return reply(403)
 const email=data.email.toLowerCase()
 const idKey=await crypto.subtle.digest('SHA-256',encoder.encode('mail-identifiers:'+env.MAIL_DATA_KEY))
 const key=await crypto.subtle.importKey('raw',idKey,{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const sign=async input=>hex(await crypto.subtle.sign('HMAC',key,encoder.encode(input)))
 const id=await sign('mail:'+email),network=await sign('ip:'+Math.floor(now/day)+':'+ip)
 const proof=token(),digest=await hash(proof)
 const created=await db.prepare(`INSERT OR REPLACE INTO mail_pending
 SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM mail_pending WHERE id=? AND created>?)
 AND (SELECT count(*) FROM mail_pending WHERE network=? AND created>?)<3`)
 .bind(id,digest,await address(env,id,email,true),topics,cadence,now,network,id,now-3600000,network,now-day).run()
 if(!created.meta.changes)return reply(202)
 if(!await reserve(db,now,true)){
  await db.prepare('DELETE FROM mail_pending WHERE token=?').bind(digest).run()
  return reply(429)
 }
 try{
  await send(env,email,'确认订阅 StriveZs · '+channels[topics]+names[cadence],
   '请在 24 小时内打开链接并确认。若已有订阅，确认后将替换原偏好。非本人操作请忽略。\n'+site+'/subscribe.html#confirm='+proof,'confirm-'+digest)
 }catch{
  await db.prepare('DELETE FROM mail_pending WHERE token=?').bind(digest).run()
  return reply(503)
 }
 return reply(202)
}

export async function dispatch(env,now){
 if(!ready(env))return
 const db=env.DB
 await db.batch([db.prepare('DELETE FROM mail_pending WHERE created<=?').bind(now-day),
  db.prepare('DELETE FROM mail_budget WHERE day<?').bind(new Date(now-32*day).toISOString().slice(0,10))])
 if(!enabled(env)||!env.BRIEFS)return
 // Combine both selected channels in a single delivery per issue date.
 const cutoff=new Date(now-13*3600000).toISOString().slice(0,10)
 const published=Date.parse(cutoff+'T13:00:00Z')
 const rows=await env.BRIEFS.prepare("SELECT path,json_extract(payload,'$.stories[0][2]') headline FROM editions WHERE month=? AND path LIKE ?")
  .bind(cutoff.slice(0,7),'%-'+cutoff+'.html').all()
 const stories=new Map(rows.results.filter(r=>closed(r.path,now)).map(r=>[r.path,r.headline]))
 let remaining=8
 for(const cadence of ['monthly','weekly','daily']){
  const paths=['ai','finance'].map(topic=>topic+'-'+cadence+'-'+cutoff+'.html')
  if(!paths.some(p=>stories.has(p)))continue
  const readyTopics=paths.every(p=>stories.has(p))?['ai','finance','ai,finance']:[stories.has(paths[0])?'ai':'finance']
  const readers=await db.prepare(`SELECT * FROM mail_readers WHERE cadence=? AND since<=? AND last<?
    AND topics IN (${readyTopics.map(()=>'?').join(',')}) ORDER BY last,since LIMIT ?`).bind(cadence,published,cutoff,...readyTopics,remaining).all()
  for(const r of readers.results){
   if(!await reserve(db,now,false))return
   const key=await hash([r.id,r.since,cadence,cutoff].join(':'))
   const body=r.topics.split(',').map(t=>{
    const path=t+'-'+cadence+'-'+cutoff+'.html'
    return channels[t]+' · '+String(stories.get(path)||'').replace(/[\r\n]/g,' ').slice(0,160)+'\n'+site+'/'+path
   }).join('\n\n')+'\n\n取消订阅\n'+site+'/subscribe.html#stop='+r.stop
   try{
    const to=await address(env,r.id,r.address,false)
    if(!await db.prepare('SELECT 1 FROM mail_readers WHERE id=? AND since=? AND last<?').bind(r.id,r.since,cutoff).first())continue
    await send(env,to,'StriveZs · '+channels[r.topics]+names[cadence]+' · '+cutoff,body,key)
    await db.prepare('UPDATE mail_readers SET last=? WHERE id=? AND since=?').bind(cutoff,r.id,r.since).run()
   }catch{console.warn('Subscription dispatch deferred')}
   if(!--remaining)return
  }
 }
}
