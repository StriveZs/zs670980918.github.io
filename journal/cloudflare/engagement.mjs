import catalog from './reading-catalog.json' with {type:'json'}
import {dimensions} from './traffic.mjs'
import {closed} from './briefs/worker.mjs'
const hour=3600000

// A receipt binds an accepted page view to one article. Never return an IP or a stable identifier.
export async function recordRead(env,raw,now,sign){
 if(!raw||typeof raw!=='object'||Object.keys(raw).some(k=>!['article','receipt','seconds','end','back','checkpoint'].includes(k)))return false
 const {article,receipt,seconds,end,back}=raw
 if(typeof article!=="string"||!article||!dimensions({source:'direct',article},now)||typeof receipt!=='string'||
    !Number.isInteger(seconds)||seconds<10||seconds>1800||![0,1].includes(end)||![0,1].includes(back))return false
 const partial=raw.checkpoint===1
 if(raw.checkpoint!==undefined&&(!partial||seconds>20))return false
 const [time,mac,...extra]=receipt.split('.')
 if(extra.length||!/^\d{13}$/.test(time)||now-time>3600000||now-time<seconds*1000-1000||
    mac!==await sign('read:'+article,time))return false
 const slot=Math.floor(Number(time)/hour),day=new Date(+time+28800000).toISOString().slice(0,10)
 const marker=await sign('dedup:'+article,slot),ticket=crypto.randomUUID()
 // Store only a scoped signature with the provisional totals. A late
 // checkpoint cannot overwrite a completed visit, or count it twice.
 const tag=await sign('progress:'+article,time)
 const initial=partial?JSON.stringify({tag,seconds,end,ticket}):ticket
 const where='EXISTS(SELECT 1 FROM read_receipts WHERE slot=? AND marker=? AND ticket=?)'
 const note=article.startsWith('m:')
 const live=note?' WHERE EXISTS(SELECT 1 FROM manuscripts WHERE id=? AND published IS NOT NULL AND removed IS NULL)':''
 const db=env.DB
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO read_receipts SELECT ?,?,?'+live).bind(slot,marker,initial,...(note?[article.slice(2)]:[])),
  db.prepare('INSERT INTO read_hours SELECT ?,?,1 WHERE '+where+' ON CONFLICT(slot,article) DO UPDATE SET reads=reads+1')
    .bind(slot,article,slot,marker,initial),
  db.prepare('INSERT INTO reading_days(day,reads,finishes,seconds,returns) SELECT ?,1,?,?,? WHERE '+where+
    ' ON CONFLICT(day) DO UPDATE SET reads=reads+1,finishes=finishes+excluded.finishes,seconds=seconds+excluded.seconds,returns=returns+excluded.returns')
    .bind(day,end,seconds,back,slot,marker,initial),
  ...(partial?[]:[
   db.prepare(`UPDATE reading_days SET
     seconds=seconds+max(0,?-json_extract(p.ticket,'$.seconds')),
     finishes=finishes+max(0,?-json_extract(p.ticket,'$.end'))
     FROM read_receipts p WHERE reading_days.day=? AND p.slot=? AND p.marker=?
     AND CASE WHEN json_valid(p.ticket) THEN json_extract(p.ticket,'$.tag')=? ELSE 0 END`)
     .bind(seconds,end,day,slot,marker,tag),
   db.prepare("UPDATE read_receipts SET ticket=? WHERE slot=? AND marker=? AND CASE WHEN json_valid(ticket) THEN json_extract(ticket,'$.tag')=? ELSE 0 END")
     .bind(ticket,slot,marker,tag)
  ])
 ])
 return true
}

// Only cron can scan the hourly counters. Build all three windows in one pass.
export async function refreshRanks(db,now){
 const slot=Math.floor(now/hour)
 const {results}=await db.prepare(`SELECT article,max(slot) latest,
  sum(CASE WHEN slot>=? THEN reads ELSE 0 END) d,
  sum(CASE WHEN slot>=? THEN reads ELSE 0 END) w,sum(reads) m
  FROM read_hours WHERE slot BETWEEN ? AND ? AND substr(article,1,2)!='e:'
  GROUP BY article HAVING sum(reads)>=2`).bind(slot-23,slot-167,slot-719,slot).all()
 const top=k=>results.filter(r=>r[k]>=2).sort((a,b)=>b[k]-a[k]||b.latest-a.latest||
   a.article.localeCompare(b.article)).slice(0,40).map(r=>r.article)
 const snapshot={'24h':top('d'),'7d':top('w'),'30d':top('m')}
 await db.prepare("INSERT OR REPLACE INTO ops_state(key,value,stamp) VALUES('reading-ranks',?,?)")
   .bind(JSON.stringify(snapshot),now).run()
}

export async function popular(env,window,now){
 if(!['24h','7d','30d'].includes(window))return null
 const snapshot=await env.DB.prepare("SELECT value,stamp FROM ops_state WHERE key='reading-ranks'").first()
 if(!snapshot||now-snapshot.stamp>3*hour)return []
 const results=JSON.parse(snapshot.value)[window].map(article=>({article}))
 const issues=results.filter(r=>/^z:(ai|finance)-/.test(r.article)&&closed(r.article.slice(2)+'.html',now))
 const names=new Map()
 if(issues.length){
  const paths=issues.map(r=>r.article.slice(2)+'.html')
  const rows=await env.BRIEFS.prepare("SELECT path,json_extract(payload,'$.stories[0][2]') headline FROM editions WHERE path IN ("+paths.map(()=>'?').join(',')+")").bind(...paths).all()
  for(const r of rows.results)names.set(r.path,r.headline)
 }
 const notes=results.filter(r=>/^m:[a-f0-9-]{36}$/.test(r.article)).map(r=>r.article.slice(2))
 if(notes.length){
  const rows=await env.DB.prepare("SELECT id,json_extract(published,'$.title') title FROM manuscripts WHERE removed IS NULL AND published IS NOT NULL AND id IN ("+notes.map(()=>'?').join(',')+")").bind(...notes).all()
  for(const r of rows.results)names.set('notes.html?id='+r.id,r.title)
 }
 const entries=[]
 for(const {article} of results){
  const id=article.slice(2)
  if(Object.hasOwn(catalog,article)){
   const [path,title]=catalog[article]
   if(!path.startsWith('en/'))entries.push({path,title,label:'技术笔记'})
  }else if(article.startsWith('m:')){
   const path='notes.html?id='+id
   if(names.get(path))entries.push({path,title:names.get(path),label:'原创文章'})
  }else if(article.startsWith('z:')&&names.get(id+'.html')){
   const [channel,period]=id.split('-')
   entries.push({path:id+'.html',title:names.get(id+'.html'),label:(channel==='ai'?'AI ':'金融')+
    ({daily:'日报',weekly:'周报',monthly:'月报'}[period])+' · '+id.slice(-5)})
  }
  if(entries.length===5)break
 }
 return entries
}
