import {json} from './auth.mjs'
const day=86400000
const iso=ms=>new Date(ms).toISOString().slice(0,10)
const base='https://strivezs.com/'
const property='sc-domain:strivezs.com'
class ApiError extends Error{
 constructor(status){
  super('Provider unavailable')
  this.reason=({400:'request',401:'auth',403:'permission',404:'property',429:'quota'})[status]||'unavailable'
 }
}
async function read(url,options={}){
 // Workers supports manual redirects. Reject 3xx below without forwarding credentials.
 const res=await fetch(url,{...options,signal:AbortSignal.timeout(8000),redirect:'manual'})
 if(!res.ok)throw new ApiError(res.status)
 return res.json()
}
// Only a read-only Search Console scope is requested. No user-supplied URLs.
const encode=s=>btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const utf8=s=>new TextEncoder().encode(s)
const tokenEndpoint='https://oauth2.googleapis.com/token'
export const searchScope='https://www.googleapis.com/auth/webmasters.readonly'
async function refreshGoogle(secret){
 const {client_id,client_secret,refresh_token}=JSON.parse(secret)
 if(![client_id,client_secret,refresh_token].every(v=>typeof v==='string'&&v.trim()))throw new ApiError(401)
 const body=new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})
 let result
 try{result=await read(tokenEndpoint,{method:'POST',body})}catch(e){
  // Google returns 400 invalid_grant for expired or revoked consent.
  if(e instanceof ApiError&&e.reason==='request')throw new ApiError(401)
  throw e
 }
 if(typeof result.access_token!=='string'||!result.access_token||
    (result.scope!==undefined&&result.scope!==searchScope))throw new ApiError(401)
 return result.access_token
}
async function serviceToken(secret){
 const {client_email,private_key}=JSON.parse(secret)
 const aud=tokenEndpoint,iat=Math.floor(Date.now()/1000)
 const claims={iss:client_email,aud,scope:searchScope,iat,exp:iat+600}
 const token=encode(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+encode(JSON.stringify(claims))
 const bytes=Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0))
 const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,utf8(token))
 const assertion=token+'.'+encode(String.fromCharCode(...new Uint8Array(sig)))
 const result=await read(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})})
 if(!result.access_token)throw Error()
 return result.access_token
}
function googleAuth(env){
 if(env.GSC_OAUTH)return ()=>refreshGoogle(env.GSC_OAUTH)
 if(env.GSC_SERVICE_ACCOUNT)return ()=>serviceToken(env.GSC_SERVICE_ACCOUNT)
}
async function google(getToken,startDate,endDate,details){
 const access=await getToken()
 const root='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)
 const headers={'Authorization':'Bearer '+access,'Content-Type':'application/json'}
 const query=async dimension=>{
  const body={startDate,endDate,dimensions:[dimension],type:'web',rowLimit:dimension==='date'?28:25}
  const data=await read(root+'/searchAnalytics/query',{method:'POST',headers,body:JSON.stringify(body)})
  if(!data||!Array.isArray(data.rows??[]))throw Error()
  return data.rows??[]
 }
 const inspect=async path=>{
  const body={inspectionUrl:base+path,siteUrl:property,languageCode:'zh-CN'}
  const data=await read('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
     {method:'POST',headers,body:JSON.stringify(body)})
  const item=data.inspectionResult?.indexStatusResult
  if(!item)return null
  return {path,verdict:item.verdict,coverage:label(item.coverageState),
    lastCrawl:validDay(item.lastCrawlTime?.slice(0,10))?item.lastCrawlTime.slice(0,10):null,
    different:!!item.googleCanonical&&item.googleCanonical!==body.inspectionUrl}
 }
 const rows=await query('date')
 const summary=totals(rows.map(r=>[r.keys[0],r.clicks,r.impressions]),startDate,endDate)
 if(!details)return summary
 const top=dimension=>optional(async()=>ranking((await query(dimension)).map(r=>({
  name:r.keys[0],clicks:r.clicks,impressions:r.impressions,position:r.position
 })),dimension))
 const [queries,pages,maps,checks]=await Promise.all([
  top('query'),top('page'),optional(()=>read(root+'/sitemaps',{headers})),
  Promise.all(['','ai.html','finance.html','archive.html'].map(path=>optional(()=>inspect(path))))
 ])
 const submitted=maps?['sitemap.xml','sitemap-notes.xml'].filter(name=>maps.sitemap?.some(m=>m.path===base+name)).length:null
 return {...summary,submitted,queries,pages,checks:checks.filter(Boolean)}
}
const optional=fn=>fn().catch(()=>null)
const number=n=>Number.isSafeInteger(n)&&n>=0
const validDay=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&iso(Date.parse(value))===value
const label=s=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,240):''
function ranking(rows,dimension){
 const output=[]
 for(const {name,clicks,impressions,position} of rows){
  if(!label(name)||!number(clicks)||!number(impressions))continue
  let value=label(name)
  if(dimension==='page'){
   let url
   try{url=new URL(name,base)}catch{continue}
   if(!['http:','https:'].includes(url.protocol)||!['www.strivezs.com','strivezs.com','research.strivezs.com'].includes(url.hostname))continue
   // Strip tracking data and arbitrary query values. Keep the public note identifier.
   const id=url.searchParams.get('id')
   let path=url.pathname
   try{path=decodeURI(path)}catch{}
   value=label((url.hostname==='strivezs.com'?'':url.hostname)+path+
      (path==='/notes.html'&&/^[a-f0-9-]{36}$/.test(id)?'?id='+id:''))
  }
  output.push({name:value,clicks,impressions,position:Number.isFinite(position)&&position>0?position:null})
 }
 return output.sort((a,b)=>b.clicks-a.clicks||b.impressions-a.impressions).slice(0,10)
}
function bingDay(value){
 const m=String(value).match(/^\/Date\((\d+)(?:[+-]\d{4})?\)\/$/)
 if(m)return iso(Number(m[1]))
 const date=String(value).slice(0,10)
 if(!validDay(date))throw Error()
 return date
}
async function bing(secret,start,end,details){
 const site='https://www.strivezs.com/'
 async function stats(method){
  const url=new URL('https://www.bing.com/webmaster/api.svc/json/'+method)
  url.search=new URLSearchParams({siteUrl:site,apikey:secret.trim()})
  const {d}=await read(url)
  if(!Array.isArray(d))throw Error()
  return d
 }
 const rows=await stats('GetRankAndTrafficStats')
 const summary=totals(rows.map(r=>[bingDay(r.Date),r.Clicks,r.Impressions]),start,end)
 if(!details)return summary
 // Top results are weekly snapshots. Never add overlapping rows or present them as 28-day totals.
 async function latest(method){
  const data=await stats(method)
  let date=null,items=[]
  for(const row of data){
   const d=bingDay(row.Date)
   if(!date||d>date){date=d;items=[]}
   if(date===d)items.push(row)
  }
  return {date,items}
 }
 const weekly=(method,dimension)=>optional(async()=>{
  const {date,items}=await latest(method)
  return {date,top:ranking(items.map(r=>({name:r.Query,clicks:r.Clicks,impressions:r.Impressions,position:r.AvgImpressionPosition})),dimension)}
 })
 const [queries,pages,crawl]=await Promise.all([
  weekly('GetQueryStats','query'),weekly('GetPageStats','page'),
  optional(async()=>{
   const {date,items:[row]}=await latest('GetCrawlStats')
   if(!row||!number(row.InIndex))return null
   return {date,indexed:row.InIndex,errors:number(row.CrawlErrors)?row.CrawlErrors:null}
  })
 ])
 return {...summary,queries:queries?.top??null,pages:pages?.top??null,queryDate:queries?.date,pageDate:pages?.date,crawl}
}
function totals(rows,start,end){
 const days=rows.filter(([date])=>date>=start&&date<=end).sort((a,b)=>a[0].localeCompare(b[0]))
 if(days.some(([date,c,n],i)=>!validDay(date)||!number(c)||!number(n)||date===days[i-1]?.[0]))throw Error()
 const clicks=days.reduce((a,r)=>a+r[1],0),impressions=days.reduce((a,r)=>a+r[2],0)
 const series=days.map(([date,clicks,impressions])=>({date,clicks,impressions}))
 return {status:days.length?'ok':'empty',days:days.length,clicks,impressions,series}
}
async function provider(fn,secret,start,end,details=true){
 if(!secret)return {status:'unconfigured'}
 try{return await fn(secret,start,end,details)}catch(err){
  return {status:'error',reason:err instanceof ApiError?err.reason:'unavailable'}
 }
}
function range(now){return {start:iso(now-30*day),end:iso(now-3*day)}}
export async function searchReport(env,now=Date.now(),load=()=>read(base+'search-health.json')){
 const {start,end}=range(now)
 const [site,googleReport,bingReport,traffic,monitor]=await Promise.all([
  load().catch(()=>null),provider(google,googleAuth(env),start,end),provider(bing,env.BING_WEBMASTER_KEY,start,end),
  env.DB.prepare("SELECT day,sum(pv) total,sum(CASE WHEN source='search' THEN pv ELSE 0 END) search FROM traffic_sources WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day").bind(iso(now+28800000-27*day),iso(now+28800000)).all(),
  readMonitor(env.DB)
 ])
 return json({site,google:googleReport,bing:bingReport,start,end,traffic:traffic.results,monitor})
}

// Persist only the last daily health check and alert cooldown, never a query or a URL.
async function readMonitor(db){
 const row=await db.prepare("SELECT value FROM ops_state WHERE key='search-monitor'").first()
 return row?JSON.parse(row.value):null
}
export function compareSearchWeeks(series,end){
 const tail=series.slice(-14)
 if(tail.length!==14||tail.some((r,i)=>r.date!==iso(Date.parse(end)-(13-i)*day)))return null
 const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0)
 const drops=[]
 for(const [key,minimum] of [['clicks',20],['impressions',100]]){
  const before=sum(tail.slice(0,7),key),after=sum(tail.slice(7),key)
  if(before>=minimum&&after<=before/2)drops.push({key,before,after})
 }
 return drops
}
const encodeMail=s=>btoa(String.fromCharCode(...utf8(s)))
async function sendWarning(env,send,end,lines){
 const from='alerts@strivezs.com'
 const text=['截至 '+end+'，以下搜索指标连续两次检查均较前一周下降至少 50%。',...lines,
  '请检查近期内容、收录情况和平台数据延迟。https://admin.strivezs.com/#seo'].join('\n')
 const message=['From: StriveZs <'+from+'>','To: '+env.ADMIN_EMAIL,
  'Subject: =?UTF-8?B?'+encodeMail('StriveZs · 搜索流量下降提醒')+'?=','MIME-Version: 1.0',
  'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
  encodeMail(text).match(/.{1,76}/g).join('\r\n'),''].join('\r\n')
 await send(env,from,message)
}
export async function monitorSearch(env,send,now=Date.now()){
 if(!googleAuth(env)&&!env.BING_WEBMASTER_KEY)return
 const db=env.DB,prev=await readMonitor(db),{start,end}=range(now)
 const setup=[env.GSC_OAUTH?'oauth':!!env.GSC_SERVICE_ACCOUNT,!!env.BING_WEBMASTER_KEY].join(',')
 if(prev?.setup===setup&&prev.end===end&&(!prev.failed||now-prev.at<day/4))return
 const state={setup,at:now,end,failed:false}
 const [g,b]=await Promise.all([provider(google,googleAuth(env),start,end,false),provider(bing,env.BING_WEBMASTER_KEY,start,end,false)])
 const warnings=[]
 for(const [name,result] of [['Google',g],['Bing',b]]){
  const last=prev?.[name]
  if(result.status==='error')state.failed=true
  const drops=result.status==='ok'?compareSearchWeeks(result.series,end):null
  const item={status:result.status,reason:result.reason,days:result.days,drops,sent:last?.sent||0}
  if(drops?.length&&last?.drops?.length&&prev.end===iso(now-4*day)&&now-item.sent>=7*day){
   for(const drop of drops){
    if(!last.drops.some(d=>d.key===drop.key))continue
    warnings.push([name,name+' '+(drop.key==='clicks'?'点击':'展示')+'：'+drop.before+' → '+drop.after])
   }
  }
  state[name]=item
 }
 // Only the invocation that saved the new daily check may notify the owner.
 const result=await db.prepare("INSERT INTO ops_state VALUES('search-monitor',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE stamp=? RETURNING stamp")
  .bind(JSON.stringify(state),now,prev?.at??-1).all()
 if(!result.results.length||!warnings.length)return
 try{
  await sendWarning(env,send,end,warnings.map(w=>w[1]))
  for(const [name] of warnings)state[name].sent=now
 }catch{state.mailFailed=true}
 await db.prepare("UPDATE ops_state SET value=? WHERE key='search-monitor' AND stamp=?").bind(JSON.stringify(state),now).run()
}
