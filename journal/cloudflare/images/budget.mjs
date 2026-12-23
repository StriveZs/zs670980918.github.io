// Conservative reservations, not an account-wide Cloudflare billing statement.
// Every R2 PUT, LIST and GET is preceded by an atomic D1 write. Never refund failures.
export const limits={bytes:8_000_000_000,writes:800_000,reads:8_000_000,today:15_000}
const utc=at=>new Date(at).toISOString().slice(0,10)
const freshMs=45*60_000
export async function reserve(db,kind,now,id=''){
 const read=kind==='read',inventory=kind==='list',day=utc(now)
 if(!read&&!inventory&&kind!=='write')throw Error('Unknown R2 operation')
 const field=read?'reads':'writes'
 const ready=inventory?'':" AND EXISTS(SELECT 1 FROM image_check WHERE id=1 AND healthy=1 AND checked>=?)"
 const available=read?" AND EXISTS(SELECT 1 FROM media WHERE id=? AND state='ready')":''
 const args=[day,read?0:1,read?1:0,day.slice(0,7)+'-01',day,limits[field]]
 if(!inventory)args.push(now-freshMs)
 if(read)args.push(id)
 const ticket=await db.prepare(`INSERT INTO image_ops(day,writes,reads) SELECT ?,?,?
  WHERE (SELECT coalesce(sum(${field}),0) FROM image_ops WHERE day BETWEEN ? AND ?)<?
   ${ready}${available}
  ON CONFLICT(day) DO UPDATE SET ${field}=${field}+1 WHERE ${field}<? RETURNING day`)
  .bind(...args,read?limits.today:limits.writes).first()
 return Boolean(ticket)
}
export async function usage(db,now=Date.now()){
 const day=utc(now)
 const [storage,ops,last,message]=await db.batch([
  db.prepare('SELECT coalesce(sum(bytes),0) used,count(*) total FROM media'),
  db.prepare('SELECT coalesce(sum(writes),0) writes,coalesce(sum(reads),0) reads,coalesce(sum(CASE WHEN day=? THEN reads ELSE 0 END),0) today FROM image_ops WHERE day BETWEEN ? AND ?').bind(day,day.slice(0,7)+'-01',day),
  db.prepare('SELECT * FROM image_check WHERE id=1'),
  db.prepare('SELECT max(sent) sent FROM image_alert')
 ])
 const check=last.results[0],{used,total}=storage.results[0]
 const counters={bytes:Math.max(used,check?.bytes||0),...ops.results[0]}
 const healthy=Boolean(check?.healthy&&check.checked>=now-freshMs)
 const alerts=[]
 for(const [field,max] of Object.entries(limits)){
  const level=[100,90,70].find(n=>counters[field]*100>=max*n)
  if(level)alerts.push(field+'-'+level)
 }
 if(!healthy)alerts.push('inventory')
 return {day,counters,limits,healthy,alerts,checked:check?.checked||0,inventory:check?.bytes??null,total,lastSent:message.results[0].sent}
}
