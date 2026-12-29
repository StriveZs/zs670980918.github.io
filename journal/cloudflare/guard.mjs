export const budget=8000
const observed=new Map()
export function record(env,ctx,reason){
  // At most one marker per reason per 10 minutes. Do not log requests or IPs.
  const slot=Math.floor(Date.now()/600000)
  if(!ctx?.waitUntil||observed.get(reason)===slot)return
  observed.set(reason,slot)
  ctx.waitUntil(env.DB.prepare('INSERT OR IGNORE INTO security_windows(slot,reason) VALUES(?,?)')
    .bind(slot,reason).run().catch(()=>{}))
}
export async function allow(req,limiter){
  if(!limiter)return true
  const ip=req.headers.get('CF-Connecting-IP')
  return !!ip&&(await limiter.limit({key:ip})).success
}
export async function count(db,now,date,id,country,sample=Math.random(),{source,article,channel}={}){
  const utc=new Date(now).toISOString().slice(0,10),ticket=crypto.randomUUID()
  // D1 executes this batch atomically. A denied request cannot write any aggregate.
  const permitted='EXISTS (SELECT 1 FROM visit_budget WHERE day=? AND ticket=?)'
  const ops=[
    db.prepare(`INSERT INTO visit_budget VALUES(?,1,?)
      ON CONFLICT(day) DO UPDATE SET accepted=accepted+1,ticket=excluded.ticket
      WHERE accepted<? AND (accepted<? OR ?=1) RETURNING accepted`)
      .bind(utc,ticket,Math.floor(budget*.95),Math.floor(budget*.85),sample<.25?1:0),
    db.prepare('INSERT INTO seen SELECT ?,?,1 WHERE '+permitted+' ON CONFLICT(day,visitor) DO UPDATE SET hits=hits+1').bind(date,id,utc,ticket),
    db.prepare('INSERT INTO regions SELECT ?,?,1 WHERE '+permitted+' ON CONFLICT(day,country) DO UPDATE SET pv=pv+1').bind(date,country,utc,ticket)
  ]
  if(source)ops.push(db.prepare('INSERT INTO traffic_sources SELECT ?,?,1 WHERE '+permitted+
    ' ON CONFLICT(day,source) DO UPDATE SET pv=pv+1').bind(date,source,utc,ticket))
  if(channel)ops.push(db.prepare('INSERT INTO reading_days(day,ai,finance) SELECT ?,?,? WHERE '+permitted+
    ' ON CONFLICT(day) DO UPDATE SET ai=ai+excluded.ai,finance=finance+excluded.finance')
    .bind(date,Number(channel==='ai'),Number(channel==='finance'),utc,ticket))
  if(article){
    const note=article.startsWith('m:')
    const live=note?' AND EXISTS(SELECT 1 FROM manuscripts WHERE id=? AND published IS NOT NULL AND removed IS NULL)':''
    ops.push(db.prepare('INSERT INTO traffic_articles SELECT ?,?,1 WHERE '+permitted+live+
      ' ON CONFLICT(day,article) DO UPDATE SET pv=pv+1').bind(date,article,utc,ticket,...(note?[article.slice(2)]:[])))
  }
  const [result]=await db.batch(ops)
  return result.results[0]?.accepted||0
}
export function challenge(env){
  if(env.TURNSTILE_KEYS===undefined){
    if(env.TURNSTILE_SITE===undefined&&env.TURNSTILE_SECRET===undefined)return null
    if(env.TURNSTILE_SITE&&env.TURNSTILE_SECRET)return {site:env.TURNSTILE_SITE,secret:env.TURNSTILE_SECRET}
  }else{
    const {site,secret}=JSON.parse(env.TURNSTILE_KEYS)
    const valid=k=>typeof k==='string'&&/^0x[\w-]{18,64}$/.test(k)
    if(valid(site)&&valid(secret)&&site!==secret&&site.length<secret.length)return {site,secret}
  }
  throw Error('Invalid verification configuration')
}
export async function verify(env,token,request=fetch,action='apply'){
  const config=challenge(env)
  if(!config)return true
  if(typeof token!=='string'||!token||token.length>2048)return false
  const res=await request('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(6500),
    body:new URLSearchParams({secret:config.secret,response:token})})
  if(!res.ok)return false
  const data=await res.json()
  if(data['error-codes']?.some(v=>v.endsWith('secret')))throw Error('Verification service unavailable')
  return data.success===true&&data.hostname==='strivezs.com'&&data.action===action
}
