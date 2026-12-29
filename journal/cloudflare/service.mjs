import {subscription,dispatch} from './subscriptions.mjs'
import {canonicalResponse,noteTarget} from './legacy.mjs'
import {publicContent} from './studio.mjs'
import {recordRead,popular,refreshRanks} from './engagement.mjs'
import {dimensions} from './traffic.mjs'
import {monitor} from './monitor.mjs'
import {allow,count,record,verify,challenge} from './guard.mjs'
const root = 'https://strivezs.com'
const prefix = '/api/community/'
const day = (t, ago=0) => new Date(t + 28800000 - ago*86400000).toISOString().slice(0,10)
const enc = new TextEncoder()
function json(value, status=200, cache='no-store') {
  return Response.json(value, {status, headers:{'cache-control':cache, 'x-content-type-options':'nosniff'}})
}
async function identifier(env, request, purpose, date) {
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip) throw Error('Missing edge identity')
  const key = await crypto.subtle.importKey('raw',enc.encode(env.HASH_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const bytes = await crypto.subtle.sign('HMAC',key,enc.encode([purpose,date,ip].join('|')))
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}
async function visit(req,env,now,ctx,reading) {
  const h=req.headers
  if(h.get('DNT')==='1'||h.get('Sec-GPC')==='1'||/bot|spider|crawler|headless|preview/i.test(h.get('User-Agent')||'')||req.cf?.botManagement?.verifiedBot){
    if(h.get("DNT")!=="1"&&h.get("Sec-GPC")!=="1")record(env,ctx,"bot")
    return new Response(null,{status:204})
  }
  const date=day(now), id=await identifier(env,req,'visit',date)
  const country=/^[A-Z]{2}$/.test(req.cf?.country||'') ? req.cf.country : 'XX'
  if(!await allow(req,env.VISIT_LIMIT)){record(env,ctx,'visit-limit');return json({},429)}
  const input=await req.text()
  if(enc.encode(input).length>(reading?200:128))return json({},413)
  if(reading){
    let raw
    try{raw=JSON.parse(input)}catch{return json({},400)}
    const accepted=await recordRead(env,raw,now,(purpose,time)=>identifier(env,req,purpose,time))
    return accepted?new Response(null,{status:204}):json({},400)
  }
  let info
  try{info=dimensions(JSON.parse(input),now)}catch{}
  if(!info)return json({},400)
  const accepted=await count(env.DB,now,date,id,country,undefined,info)
  if(!accepted)record(env,ctx,'sample')
  else if(info.article&&accepted<=4500)return new Response(null,{status:204,headers:{
    'Cache-Control':'no-store','X-Read-Receipt':now+'.'+await identifier(env,req,'read:'+info.article,now)}})
  return new Response(null,{status:204})
}
async function stats(req,env,now,ctx) {
  const date=day(now), start=day(now,29)
  const key=new Request(root+prefix+'stats?day='+date)
  const cache=env.TEST_MODE?null:globalThis.caches?.default
  const hit=await cache?.match(key)
  if(hit) return hit
  const [today,total,places]=await env.DB.batch([
    env.DB.prepare('SELECT pv,uv FROM daily WHERE day=?').bind(date),
    env.DB.prepare('SELECT sum(pv) AS pv FROM daily WHERE day BETWEEN ? AND ?').bind(start,date),
    env.DB.prepare("SELECT country,sum(pv) AS pv FROM regions WHERE day BETWEEN ? AND ? AND country!='XX' GROUP BY country ORDER BY pv DESC,country").bind(start,date)
  ])
  const result=json({date,today:today.results[0]||{pv:0,uv:0},pv:total.results[0].pv||0,regions:places.results},200,'public,max-age=60')
  if(cache) ctx.waitUntil(cache.put(key,result.clone()))
  return result
}
export function fields(data) {
  if(!data || typeof data!=='object'||data.website) return
  const result={}
  for(const [key,max] of Object.entries({name:60,url:400,bio:120,logo:400})){
    const input=data[key]??''
    if(typeof input!=='string'||input.length>max||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(input)) return
    let value=input.trim()
    if(!value && key!=='logo')return
    if(value && (key==='logo'||key==='url')){
      let u
      try { u=new URL(value) } catch {return}
      if(!/^https?:\/\//i.test(value)||!u.hostname.includes('.')||u.username||u.password||/\s/.test(value)) return
      value=u.href
    }
    result[key]=value
  }
  return result
}
const base64=s=>btoa(String.fromCharCode(...enc.encode(s)))
async function deliver(env,id,now,send){
  // Atomically claim a notification before invoking the external binding.
  const row=await env.DB.prepare("UPDATE applications SET state='sending',attempts=attempts+1,due=? WHERE id=? AND state='pending' AND due<=? RETURNING *").bind(now+600000,id,now).first()
  if(!row)return false
  const data=JSON.parse(row.payload), from='friends@strivezs.com'
  const title=(env.TEST_MODE?'【测试】':'')+'StriveZs · 新的友链申请'
  const body=[title,'',data.name,data.url,data.bio,data.logo||'未提供站标','','来自访客的内容，请核实链接后再添加。',id].join('\r\n')
  const raw=['From: StriveZs <'+from+'>','To: '+env.RECIPIENT,'Subject: =?UTF-8?B?'+base64(title)+'?=',
    'Date: '+new Date(now).toUTCString(),'Message-ID: <'+id+'@strivezs.com>','MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
    base64(body).match(/.{1,76}/g).join('\r\n'),''].join('\r\n')
  try { await send(env,from,raw) }
  catch {
    await env.DB.prepare("UPDATE applications SET state=?,due=? WHERE id=?").bind(env.TEST_MODE||row.attempts>=4?'failed':'pending',now+3600000,id).run()
    return false
  }
  await env.DB.prepare("UPDATE applications SET state='sent' WHERE id=?").bind(id).run()
  return true
}
async function apply(req,env,now,send,ctx){
  if(!await allow(req,env.FORM_LIMIT)){record(env,ctx,'apply-limit');return json({},429)}
  const raw=await req.json().catch(()=>null)
  const data=fields(raw)
  if(!data)return json({error:'invalid'},400)
  if(!await verify(env,raw.token)){
    record(env,ctx,'challenge')
    return json({error:'verification'},403)
  }
  const sender=await identifier(env,req,'apply',day(now))
  const site=new URL(data.url).hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'')
  const id=env.TEST_MODE?'single-test':crypto.randomUUID()
  const begin=Date.parse(day(now)+'T00:00:00+08:00')
  const saved=await env.DB.prepare(`INSERT OR IGNORE INTO applications(id,site,sender,created,payload,state,due)
    SELECT ?,?,?,?,?,'pending',?
    WHERE NOT EXISTS(SELECT 1 FROM applications WHERE site=? AND created>?)
    AND (SELECT count(*) FROM applications WHERE sender=? AND created>=?)<3
    AND (SELECT count(*) FROM applications WHERE created>=?)<25`)
    .bind(id,site,sender,now,JSON.stringify(data),now,site,now-86400000,sender,begin,begin).run()
  if(!saved.meta.changes)return json({error:'limited'},429)
  const sent=await deliver(env,id,now,send)
  return json({received:true,notification:sent?'sent':'pending'},sent?201:202)
}
export function createService(send,renderPage,originFetch=fetch){
  return {
    async fetch(req,env,ctx){
      const url=new URL(req.url),h=req.headers,now=Date.now()
      if(!env.TEST_MODE){
        const redirect=canonicalResponse(url,req.method)
        if(redirect)return redirect
      }
      if(url.origin!==root||env.TEST_MODE&&h.get('Authorization')!=='Bearer '+env.TEST_KEY)return json({},404)
      if(!env.TEST_MODE&&noteTarget(url.pathname)===url.pathname){
        // Forward only exact public canonical files to Pages, never a user-selected host.
        if(!['GET','HEAD'].includes(req.method))return json({},405)
        ctx?.passThroughOnException?.()
        return originFetch(req)
      }
      if(renderPage&&(url.pathname==='/notes.html'||url.pathname==='/sitemap-notes.xml'))return renderPage(req,env)
      if(!url.pathname.startsWith(prefix))return json({},404)
      const path=url.pathname.slice(prefix.length)
      try {
        if(path==='subscription')return await subscription(req,env,now)
        if(req.method==='GET'){
          if(!await allow(req,env.READ_LIMIT)){record(env,ctx,'read-limit');return json({},429)}
          if(path==='notes'||path.startsWith('notes/')||path==='sources'){
            const data=await publicContent(env.DB,path)
            return data?json(data):json({},404)
          }
          if(path==='popular'){
            const window=url.searchParams.get('window')||'7d'
            if(!['24h','7d','30d'].includes(window))return json({},400)
            const key=new Request(root+prefix+'popular?window='+window)
            const cache=env.TEST_MODE?null:globalThis.caches?.default
            const hit=await cache?.match(key)
            if(hit)return hit
            const entries=await popular(env,window,now)
            const mutable=entries.some(row=>row.path.startsWith('notes.html?id='))
            const response=json({entries},200,mutable?'no-store':'public,max-age=120')
            if(cache&&!mutable)ctx.waitUntil(cache.put(key,response.clone()))
            return response
          }
          if(path==='stats')return await stats(req,env,now,ctx)
          if(path==='form')return json({sitekey:challenge(env)?.site||''})
          if(path==='friends'){
            const key=new Request(root+prefix+'friends')
            const cache=globalThis.caches?.default,hit=await cache?.match(key)
            if(hit)return hit
            const rows=await env.DB.prepare('SELECT name,url,logo,bio FROM partners WHERE active=1 ORDER BY updated DESC,id LIMIT 100').all()
            const res=json(rows.results,200,'public,max-age=120')
            if(cache)ctx.waitUntil(cache.put(key,res.clone()))
            return res
          }
          return json({},404)
        }
        if(!['visit','read','apply'].includes(path)||req.method!=='POST') return json({},404)
        if(h.get('Origin')!==root||!/^application\/json(?:;|$)/i.test(h.get('content-type')||''))return json({},403)
        const size=h.get('content-length')
        if(!size||!/^\d+$/.test(size)||Number(size)>(path==='apply'?7000:path==='read'?200:128))return json({},413)
        return path!=='apply'?await visit(req,env,now,ctx,path==='read'):await apply(req,env,now,send,ctx)
      } catch {
        if(path==='visit')return new Response(null,{status:204})
        if(path==='stats')return json({unavailable:true},503)
        return json({error:'unavailable'},503)}
    },
    async scheduled(_,env){
      if(env.TEST_MODE)return
      const now=Date.now()
      await env.DB.batch([
        env.DB.prepare('DELETE FROM read_receipts WHERE slot<?').bind(Math.floor(now/3600000)-1),
        env.DB.prepare('DELETE FROM read_hours WHERE slot<?').bind(Math.floor(now/3600000)-719),
        env.DB.prepare('DELETE FROM visit_budget WHERE day<?').bind(day(now,35)),
        env.DB.prepare('DELETE FROM security_windows WHERE slot<?').bind(Math.floor(now/600000)-4320),
        env.DB.prepare('DELETE FROM audit WHERE stamp<?').bind(now-90*86400000),
        env.DB.prepare('DELETE FROM seen WHERE day<?').bind(day(now)),
        env.DB.prepare("UPDATE applications SET sender='' WHERE created<? AND sender<>''").bind(now-86400000),
        env.DB.prepare("DELETE FROM applications WHERE state='sent' AND created<?").bind(now-90*86400000),
        env.DB.prepare("UPDATE applications SET state='uncertain' WHERE state='sending' AND due<?").bind(now)
      ])
      const pending=await env.DB.prepare("SELECT id FROM applications WHERE state='pending' AND due<=? LIMIT 10").bind(now).all()
      for(const item of pending.results)await deliver(env,item.id,now,send)
      try{
        await env.DB.prepare('DELETE FROM ops_checks WHERE slot<?').bind(Math.floor(now/3600000)-719).run()
      }catch{console.warn('Dashboard retention cleanup unavailable')}
      try{await refreshRanks(env.DB,now)}catch{console.warn('Reading ranking update unavailable')}
      try{await dispatch(env,now)}catch{console.warn('Subscription check failed')}
      if(env.BRIEFS)await monitor(env,send,now)
    }
  }
}
