export const host='https://admin.strivezs.com'
export const secure={
  'Cache-Control':'private, no-store',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
  'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
}
const challengeCookie='__Host-sz-challenge',sessionCookie='__Host-sz-session'
const codeTTL=300,sessionTTL=8*3600
const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds
export function json(data,status=200,cookies=[]){
  const headers=new Headers(secure)
  for(const value of cookies)headers.append('Set-Cookie',value)
  return Response.json(data,{status,headers})
}
const denied=()=>json({error:'Forbidden'},403)
function read(req,name){
  const values=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='))
  const value=values.length===1?values[0].slice(name.length+1):''
  return /^[a-f0-9]{64}$/.test(value)?value:null
}
const hex=data=>Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
function otp(){
  const n=new Uint32Array(1)
  do{crypto.getRandomValues(n)}while(n[0]>=4200000000)
  return String(n[0]%100000000).padStart(8,'0')
}
function configured(env){
  return /^[a-f0-9]{64}$/.test(env.AUTH_KEY||'')&&/^[^@\s]+@[^@\s]+$/.test(env.ADMIN_EMAIL||'')
}
async function digest(env,type,token){
  const enc=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',enc.encode(env.AUTH_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return hex(await crypto.subtle.sign('HMAC',key,enc.encode([env.ADMIN_EMAIL,type,token].join('|'))))
}
export async function authorized(req,env,now=Date.now()){
  const token=read(req,sessionCookie)
  if(!token||!configured(env))return false
  const id=await digest(env,'session',token)
  return !!await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE id=? AND expires>?').bind(id,now).first()
}
export function validPost(req,limit){
  const size=req.headers.get('content-length')
  return req.method==='POST'&&req.headers.get('origin')===host&&req.headers.get('x-admin-operation')==='1'&&
    req.headers.get('content-type')==='application/json'&&/^\d+$/.test(size)&&Number(size)>0&&Number(size)<=limit
}
async function issue(env,body,send,now){
  // Never use the user-supplied string as a recipient. Obscure account matches and rate limits.
  const token=random()
  const accepted=()=>json({ok:true},202,[cookie(challengeCookie,token,codeTTL)])
  if(typeof body?.email!=='string'||body.email.trim().toLowerCase()!==env.ADMIN_EMAIL.toLowerCase())return accepted()
  const code=otp(),id=await digest(env,'challenge',token),proof=await digest(env,'otp',token+code)
  const db=env.DB
  // One atomic reservation across all Cloudflare locations.
  const reserved=await db.prepare(`INSERT INTO admin_challenges(id,proof,issued,attempts)
    SELECT ?,?,?,5 WHERE NOT EXISTS (SELECT 1 FROM admin_challenges WHERE issued>?)
      AND (SELECT COUNT(*) FROM admin_challenges WHERE issued>?)<6
      AND (SELECT COUNT(*) FROM admin_challenges WHERE issued>?)<15 RETURNING id`)
    .bind(id,proof,now,now-60000,now-3600000,now-86400000).first()
  if(!reserved)return accepted()
  await db.batch([
    db.prepare('DELETE FROM admin_challenges WHERE issued<=?').bind(now-86400000),
    db.prepare('DELETE FROM admin_sessions WHERE expires<=?').bind(now)
  ])
  const from='login@strivezs.com'
  const message=['From: StriveZs <'+from+'>','To: '+env.ADMIN_EMAIL,'Subject: StriveZs admin sign-in',
    'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','',
    'Your one-time sign-in code for admin.strivezs.com is '+code+'.',
    'Use it in the requesting browser within 5 minutes.',
    'Never share this code. If you did not request it, ignore this email.',''].join('\r\n')
  try{await send(env,from,message)}catch{
    await db.prepare('UPDATE admin_challenges SET consumed=1 WHERE id=?').bind(id).run()
    return json({error:'Unavailable'},503)
  }
  return accepted()
}
async function verify(req,env,body,now){
  const token=read(req,challengeCookie)
  if(!token||typeof body?.code!=='string'||!/^\d{8}$/.test(body.code))return denied()
  const id=await digest(env,'challenge',token),proof=await digest(env,'otp',token+body.code)
  // The conditional write both spends an attempt and consumes a matching proof exactly once.
  const row=await env.DB.prepare(`UPDATE admin_challenges SET attempts=attempts-1,
    consumed=CASE WHEN proof=? THEN 1 ELSE 0 END
    WHERE id=? AND issued>? AND attempts>0 AND consumed=0 RETURNING consumed`)
    .bind(proof,id,now-codeTTL*1000).first()
  if(row?.consumed!==1)return denied()
  const bearer=random(),sessionId=await digest(env,'session',bearer)
  await env.DB.prepare('INSERT INTO admin_sessions(id,expires) VALUES(?,?)').bind(sessionId,now+sessionTTL*1000).run()
  return json({ok:true},200,[cookie(challengeCookie,'',0),cookie(sessionCookie,bearer,sessionTTL)])
}
export async function authenticate(req,env,path,send,now=Date.now()){
  if(!validPost(req,512)||!configured(env))return denied()
  if(path==='/auth/logout'){
    const token=read(req,sessionCookie)
    if(token)await env.DB.prepare('DELETE FROM admin_sessions WHERE id=?').bind(await digest(env,'session',token)).run()
    return json({ok:true},200,[cookie(sessionCookie,'',0),cookie(challengeCookie,'',0)])
  }
  const ip=req.headers.get('cf-connecting-ip')
  if(!ip||!env.LOGIN_LIMIT)return denied()
  if(!(await env.LOGIN_LIMIT.limit({key:ip})).success)return json({},429)
  const body=await req.json().catch(()=>null)
  if(path==='/auth/request')return issue(env,body,send,now)
  if(path==='/auth/verify')return verify(req,env,body,now)
  return denied()
}
