import catalog from '../reading-catalog.json' with {type:'json'}
const day=86400000
const local=t=>new Date(t+28800000).toISOString().slice(0,10)

function describe({article,pv,title},archived){
 const id=article.slice(2)
 if(article.startsWith('m:')){
  if(!title)return
  return {kind:'note',lang:'zh',title,path:'notes.html?id='+id,pv}
 }
 if(Object.hasOwn(catalog,article)){
  const [path,title]=catalog[article]
  return {kind:'tech',lang:path.startsWith('en/')?'en':'zh',title,path,pv}
 }
 const issue=article.match(/^([ez]):(ai|finance)-(daily|weekly|monthly)-(20\d\d-\d\d-\d\d)$/)
 if(!issue||!archived.has(id+'.html'))return
 const english=issue[1]==='e',kind=issue[2]
 const period={daily:'日报',weekly:'周报',monthly:'月报'}[issue[3]]
 return {kind,lang:english?'en':'zh',title:(kind==='ai'?'AI 前沿':'金融观察')+period+' · '+issue[4],
  path:(english?'en/':'')+id+'.html',pv}
}

const iso=ms=>new Date(ms).toISOString().slice(0,10)
const shift=(date,n)=>iso(Date.parse(date)+n*day)
const span=(first,last)=>({first,last,days:1+(Date.parse(last)-Date.parse(first))/day})
function month(date,n){
 const [y,m]=date.split('-').map(Number)
 return iso(Date.UTC(y,m-1+n,1))
}
const valid=date=>/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&iso(Date.parse(date))===date
function priorYear(date){
 const result=(Number(date.slice(0,4))-1)+date.slice(4)
 return date.endsWith('02-29')?result.slice(0,8)+'28':result
}
export function ranges(params,today,earliest){
 const keys=[...params.keys()],preset=params.get('days')??'14'
 if(new Set(keys).size!==keys.length||keys.some(k=>!['days','from','to'].includes(k)))return null
 let first,last=today
 if(preset==='custom'){
  first=params.get('from');last=params.get('to')
  if(!valid(first)||!valid(last)||first>last||last>today)return null
 }else if(keys.some(k=>k!=='days'))return null
 else if(['7','14','30','90'].includes(preset))first=shift(today,1-Number(preset))
 else if(preset==='month')first=month(today,0)
 else if(preset==='previousMonth'){first=month(today,-1);last=shift(month(today,0),-1)}
 else if(preset==='year')first=today.slice(0,4)+'-01-01'
 else if(preset==='previousYear'){first=(Number(today.slice(0,4))-1)+'-01-01';last=shift(month(first,12),-1)}
 else if(preset==='all')first=earliest||today
 else return null
 const current=span(first,last)
 // Compare complete calendar months as units. Rolling windows use the previous N days.
 const months=(Number(last.slice(0,4))-Number(first.slice(0,4)))*12+Number(last.slice(5,7))-Number(first.slice(5,7))+1
 const whole=first.endsWith('-01')&&shift(last,1).endsWith('-01')&&!/^\d+$/.test(preset)
 const previous=span(whole?month(first,-months):shift(first,-current.days),shift(first,-1))
 const yearAgo=span(priorYear(first),whole?shift(month(last,-11),-1):priorYear(last))
 return {...current,today,earliest,preset,previous,yearAgo}
}
function summary(interval,stats){
 return {...interval,recorded:stats.recorded,pv:stats.pv,uv:stats.uv}
}
export async function analytics(env,params,now=Date.now()){
 const today=local(now)
 const earliest=(await env.DB.prepare('SELECT min(day) first FROM daily WHERE day<=?').bind(today).first()).first
 const range=ranges(params,today,earliest)
 if(!range)return null
 const {first,last,previous,yearAgo}=range
 const query=sql=>env.DB.prepare(sql).bind(first,last)
 const totals=period=>env.DB.prepare('SELECT count(*) recorded,sum(pv) pv,avg(uv) uv FROM daily WHERE day BETWEEN ? AND ?').bind(period.first,period.last)
 const [daily,sources,ranked,sampled,countries,prior,annual,activity]=await env.DB.batch([
  query('SELECT day,pv,uv FROM daily WHERE day BETWEEN ? AND ? ORDER BY day'),
  query('SELECT source,sum(pv) pv FROM traffic_sources WHERE day BETWEEN ? AND ? GROUP BY source ORDER BY pv DESC,source'),
  query(`WITH ranked AS (SELECT article,sum(pv) pv FROM traffic_articles WHERE day BETWEEN ? AND ? GROUP BY article)
   SELECT article,pv,json_extract(m.published,'$.title') title FROM ranked
   LEFT JOIN manuscripts m ON substr(article,1,2)='m:' AND m.id=substr(article,3) AND m.published IS NOT NULL AND m.removed IS NULL
   ORDER BY pv DESC,article`),
  env.DB.prepare("SELECT 1 FROM security_windows WHERE slot>=? AND slot<? AND reason='sample' LIMIT 1")
   .bind(...[first,shift(last,1)].map(d=>Date.parse(d+'T00:00:00+08:00')/600000)),
  query('SELECT country,sum(pv) pv FROM regions WHERE day BETWEEN ? AND ? GROUP BY country ORDER BY pv DESC,country'),
  totals(previous),totals(yearAgo),
  query('SELECT day,ai,finance,reads,finishes,seconds,returns FROM reading_days WHERE day BETWEEN ? AND ? ORDER BY day')
 ])
 const archived=new Set()
 if(ranked.results.some(r=>/^[ez]:/.test(r.article))){
  const items=await env.BRIEFS.prepare('SELECT path FROM editions').all()
  for(const item of items.results)archived.add(item.path)
 }
 const articles=ranked.results.map(r=>describe(r,archived)).filter(Boolean)
 const spikes=[]
 for(let i=3;i<daily.results.length;i++){
  const row=daily.results[i],baseline=daily.results.slice(Math.max(0,i-7),i)
    .filter(r=>r.day>=shift(row.day,-7)).map(r=>r.pv).sort((a,b)=>a-b)
  if(baseline.length<3||row.day===today)continue
  const mid=Math.floor(baseline.length/2)
  const median=(baseline[mid]+baseline[baseline.length-1-mid])/2
  if(row.pv>=Math.max(100,median*3))spikes.push({day:row.day,pv:row.pv,median})
 }
 const detailViews=ranked.results.reduce((sum,r)=>sum+r.pv,0)
 return {...range,detailViews,activity:activity.results,spikes,daily:daily.results,sources:sources.results,articles,countries:countries.results,
   previous:summary(previous,prior.results[0]),yearAgo:summary(yearAgo,annual.results[0]),sampled:!!sampled.results.length}
}

function csvField(value){
 let text=String(value??'')
 // Spreadsheet programs may interpret even quoted text as a formula.
 if(/^\s*[=+@\-＝＋＠－]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text
 return '"'+text.replaceAll('"','""')+'"'
}
export function reportCSV(data){
 const {first,last,daily,articles,sources,countries,previous,yearAgo}=data
 const rows=[['统计项','开始日期','结束日期','名称','浏览量','日均访客估算','有记录天数','语言','公开链接']]
 for(const [name,width] of [['每日',10],['每月',7],['每年',4]]){
  const groups=new Map()
  for(const r of daily){
   const label=r.day.slice(0,width)
   const item=groups.get(label)||{start:r.day,count:0,pv:0,uv:0}
   item.end=r.day;item.count++;item.pv+=r.pv;item.uv+=r.uv;groups.set(label,item)
  }
  for(const [label,r] of groups)rows.push([name,r.start,r.end,label,r.pv,Number((r.uv/r.count).toFixed(2)),r.count])
 }
 for(const [name,period] of [['环比基期',previous],['同比基期',yearAgo]]){
  rows.push([name,period.first,period.last,'',period.pv,period.uv==null?'':Number(period.uv.toFixed(2)),period.recorded])
 }
 const names={direct:'直接或未知',internal:'站内跳转',search:'搜索引擎',social:'社交平台',github:'GitHub',ai:'AI 助手',other:'其他外链'}
 for(const r of sources)rows.push(['来源',first,last,names[r.source],r.pv])
 for(const r of countries)rows.push(['国家和地区',first,last,r.country,r.pv])
 for(const r of articles)rows.push(['文章',first,last,r.title,r.pv,'','',r.lang,'https://strivezs.com/'+r.path])
 return '\ufeff'+rows.map(row=>Array.from({length:9},(_,i)=>csvField(row[i])).join(',')).join('\r\n')+'\r\n'
}

export async function operations(env,now=Date.now()){
 const [content,audit,checks,pending]=await env.DB.batch([
  env.DB.prepare(`SELECT count(published_at) published,count(*)-count(published_at) drafts,
   count(CASE WHEN revision>live_revision THEN 1 END) changes FROM manuscripts WHERE removed IS NULL`),
  env.DB.prepare('SELECT stamp,action FROM audit WHERE stamp>=? ORDER BY stamp DESC LIMIT 200').bind(now-30*day),
  env.DB.prepare('SELECT stamp,issues,alerted FROM ops_checks WHERE stamp>=? ORDER BY slot DESC LIMIT 720').bind(now-30*day),
  env.DB.prepare('SELECT count(*) n FROM applications a WHERE NOT EXISTS(SELECT 1 FROM reviews WHERE id=a.id)')
 ])
 return {content:content.results[0],pending:pending.results[0].n,audit:audit.results,
  checks:checks.results.map(r=>({...r,issues:JSON.parse(r.issues)}))}
}
