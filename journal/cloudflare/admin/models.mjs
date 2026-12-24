import {json,secure} from './auth.mjs'

const models=['gemini-helium','openrouter/free','z-ai/glm-5.3:free']
const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const encoder=new TextEncoder()
const pair=(v,check)=>Array.isArray(v)&&v.length===2&&v.every(check)
function event(row,stamp){
 if(row?.type==='start'&&pair(row.keys,k=>typeof k==='boolean'))return {type:'start',keys:row.keys}
 if(row?.type==='finish'&&pair(row.counts,n=>integer(n,1000)))return {type:'finish',counts:row.counts}
 const {type,issue,at,model,result,ms,notes}=row||{}
 if(typeof issue!=='string'||!/^(ai|finance)-(daily|weekly|monthly)-20\d\d-\d\d-\d\d\.html$/.test(issue)||
    !integer(at,stamp+30)||at<stamp-900)return null
 if(type==='fallback')return {type,issue,at}
 if(type==='call'&&models.includes(model)&&typeof result==='string'&&
    /^(accepted|rejected|failure|network|http[45]\d\d)$/.test(result)&&integer(ms,420000)&&integer(notes,8))
   return {type,issue,at,model,result,ms,notes}
 return null
}
// A narrowly scoped machine credential grants no read, session or management rights.
export async function receive(req,env,now=Date.now()){
 const key=env.MODEL_REPORT_KEY,signature=req.headers.get('x-report-signature')
 const reject=()=>json({},403)
 if(req.method!=='POST'||!key||!/^[a-f0-9]{64}$/.test(key)||!signature||!/^[a-f0-9]{64}$/.test(signature)||
    req.headers.get('content-type')!=='application/json'||!/^\d{1,5}$/.test(req.headers.get('content-length')||'')||
    Number(req.headers.get('content-length'))>12000)return reject()
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength>12000)return reject()
 const secret=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 if(!await crypto.subtle.verify('HMAC',secret,Uint8Array.from(signature.match(/../g),h=>parseInt(h,16)),bytes))return reject()
 const obj=JSON.parse(new TextDecoder().decode(bytes))
 if(typeof obj?.run!=='string'||!/^\d{1,18}-\d{1,5}$/.test(obj.run)||!Number.isSafeInteger(obj.stamp)||
   Math.abs(now-obj.stamp*1000)>300000||!Array.isArray(obj.events)||obj.events.length>32)return reject()
 const rows=obj.events.map(r=>event(r,obj.stamp))
 if(rows[0]?.type!=='start'||rows.some(r=>!r))return reject()
 await env.DB.prepare('INSERT OR IGNORE INTO model_runs VALUES(?,?,?)').bind(obj.run,obj.stamp*1000,JSON.stringify(rows)).run()
 return new Response(null,{status:204,headers:secure})
}
export async function modelStatus(env,now=Date.now()){
 const cutoff=now-86400000
 const logs=(await env.DB.prepare('SELECT stamp,events FROM model_runs WHERE stamp>=? ORDER BY stamp DESC LIMIT 500')
  .bind(now-30*86400000).all()).results.map(r=>({...r,events:JSON.parse(r.events)}))
 const last=logs[0],events=logs.flatMap(r=>r.events.filter(e=>e.at)).sort((a,b)=>b.at-a.at)
 const summary=last?.events.find(r=>r.type==='finish')
 const providers=['Gemini','OpenRouter'].map((name,i)=>{
  const calls=events.filter(e=>e.at*1000>=cutoff&&e.type==='call'&&Number(e.model!==models[0])===i)
  const count=calls.length,ok=calls.filter(e=>e.result==='accepted').length
  const cached=summary&&last.stamp>=cutoff?summary.counts[i]:null
  return {name,limit:[16,40][i],configured:last?.events[0]?.keys[i]??null,count,ok,cached,
    mean:count?Math.round(calls.reduce((s,r)=>s+r.ms,0)/count):null}
 })
 return {enabled:!!env.MODEL_REPORT_KEY,stamp:last?.stamp||null,complete:!!summary,providers,
   fallback:events.filter(e=>e.type==='fallback'&&e.at*1000>=cutoff).length,events:events.slice(0,200)}
}
