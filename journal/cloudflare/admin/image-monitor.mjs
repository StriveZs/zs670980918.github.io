import {limits,reserve,usage} from '../images/budget.mjs'

const names={bytes:'存储字节',writes:'本月 A 类请求',reads:'本月 B 类请求',today:'今日回源读取'}
const encode=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)))
export async function notifyImages(env,send,now=Date.now()){
 const db=env.DB,report=await usage(db,now)
 if(!report.alerts.length)return report
 // Deduplicate by UTC day, metric and level. A failed send is eligible for retry.
 const events=report.alerts.map(key=>report.day+'-'+key)
 const claimed=await db.batch(events.map(event=>db.prepare(`INSERT INTO image_alert(event,claimed) VALUES(?,?)
    ON CONFLICT(event) DO UPDATE SET claimed=excluded.claimed WHERE sent IS NULL AND claimed<? RETURNING event`)
    .bind(event,now,now-600000)))
 const pending=claimed.flatMap(r=>r.results.map(x=>x.event))
 if(!pending.length)return report
 const lines=Object.entries(report.counters).map(([k,n])=>names[k]+' '+n+' / '+limits[k]+' ('+(100*n/limits[k]).toFixed(1)+'%)')
 const message=['本站图床用量已触发保护提醒。',...lines,
  report.healthy?'达到保护线后停止相应上传或回源。':'图床核对异常或记录过期，已暂停上传和回源。',
  '请在 https://admin.strivezs.com/#media 检查。计数仅涵盖本站，另请核对 Cloudflare 账户总用量。',new Date(now).toISOString()].join('\n')
 const from='alerts@strivezs.com'
 const content=['From: StriveZs <'+from+'>','To: '+env.ADMIN_EMAIL,'Subject: =?UTF-8?B?'+encode('StriveZs · R2 图床用量预警')+'?=',
   'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
   encode(message).match(/.{1,76}/g).join('\r\n'),''].join('\r\n')
 await send(env,from,content)
 await db.batch(pending.map(event=>db.prepare('UPDATE image_alert SET sent=? WHERE event=? AND claimed=?').bind(now,event,now)))
 return report
}
export async function checkImages(env,send,now=Date.now()){
 if(!env.IMAGES)return
 const db=env.DB
 let bytes=0,objects=0,healthy=0
 try{
  let cursor
  do{
   if(!await reserve(db,'list',now))throw Error('No inventory budget')
   const page=await env.IMAGES.list({limit:1000,cursor})
   for(const object of page.objects){objects++;bytes+=object.size}
   cursor=page.truncated?page.cursor:undefined
   if(page.truncated&&!cursor)throw Error('Missing cursor')
  }while(cursor)
  const row=await db.prepare('SELECT coalesce(sum(bytes),0) used,count(*) n FROM media').first()
  healthy=Number(bytes===row.used&&objects===row.n&&bytes<=limits.bytes)
 }catch{healthy=0}
 await db.prepare('INSERT OR REPLACE INTO image_check VALUES(1,?,?,?,?)').bind(now,bytes,objects,healthy).run()
 return notifyImages(env,send,now)
}
