import {json} from './auth.mjs'
const day=86400000
const iso=ms=>new Date(ms).toISOString().slice(0,10)
const base='https://strivezs.com/'
const property='sc-domain:strivezs.com'
async function read(url,options={}){
 const res=await fetch(url,{...options,signal:AbortSignal.timeout(8000),redirect:'error'})
 if(!res.ok)throw Error('Provider unavailable')
 return res.json()
}
// Only a read-only Search Console scope is requested. No user-supplied URLs.
const encode=s=>btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const utf8=s=>new TextEncoder().encode(s)
async function google(secret,startDate,endDate){
 const {client_email,private_key}=JSON.parse(secret)
 const aud='https://oauth2.googleapis.com/token',iat=Math.floor(Date.now()/1000)
 const claims={iss:client_email,aud,scope:'https://www.googleapis.com/auth/webmasters.readonly',iat,exp:iat+600}
 const token=encode(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+encode(JSON.stringify(claims))
 const bytes=Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0))
 const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,utf8(token))
 const assertion=token+'.'+encode(String.fromCharCode(...new Uint8Array(sig)))
 const result=await read(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})})
 if(!result.access_token)throw Error()
 const root='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)
 const headers={'Authorization':'Bearer '+result.access_token,'Content-Type':'application/json'}
 const [report,maps]=await Promise.all([
  read(root+'/searchAnalytics/query',{method:'POST',headers,body:JSON.stringify({startDate,endDate,dimensions:['date'],type:'web'})}),
  read(root+'/sitemaps',{headers}).catch(()=>null)
 ])
 const rows=(report.rows||[]).map(r=>[r.keys[0],r.clicks,r.impressions])
 const submitted=maps?['sitemap.xml','sitemap-notes.xml'].filter(name=>maps.sitemap?.some(m=>m.path===base+name)).length:null
 return {...totals(rows,startDate,endDate),submitted}
}
async function bing(secret,start,end){
 const site='https://www.strivezs.com/'
 const url=new URL('https://www.bing.com/webmaster/api.svc/json/GetRankAndTrafficStats')
 url.search=new URLSearchParams({siteUrl:site,apikey:secret})
 const {d}=await read(url)
 if(!Array.isArray(d))throw Error()
 const days=d.map(r=>{
  const epoch=String(r.Date).match(/Date\((\d+)/)
  return [epoch?iso(Number(epoch[1])):iso(Date.parse(r.Date)),r.Clicks,r.Impressions]
 })
 return totals(days,start,end)
}
function totals(rows,start,end){
 const days=rows.filter(([date])=>date>=start&&date<=end)
 if(days.some(([,c,n])=>![c,n].every(x=>Number.isSafeInteger(x)&&x>=0)))throw Error()
 return {status:days.length?'ok':'empty',days:days.length,clicks:days.reduce((a,r)=>a+r[1],0),impressions:days.reduce((a,r)=>a+r[2],0)}
}
async function provider(fn,secret,start,end){
 if(!secret)return {status:'unconfigured'}
 try{return await fn(secret,start,end)}catch{return {status:'error'}}
}
export async function searchReport(env,now=Date.now(),load=()=>read(base+'search-health.json')){
 const end=iso(now-3*day),start=iso(now-30*day)
 const [site,googleReport,bingReport,traffic]=await Promise.all([
  load().catch(()=>null),provider(google,env.GSC_SERVICE_ACCOUNT,start,end),provider(bing,env.BING_WEBMASTER_KEY,start,end),
  env.DB.prepare("SELECT day,sum(pv) total,sum(CASE WHEN source='search' THEN pv ELSE 0 END) search FROM traffic_sources WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day").bind(iso(now+28800000-27*day),iso(now+28800000)).all()
 ])
 return json({site,google:googleReport,bing:bingReport,start,end,traffic:traffic.results})
}
