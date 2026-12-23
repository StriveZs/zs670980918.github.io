export const host='https://admin.strivezs.com'
export const secure={
  'Cache-Control':'private, no-store',
  'X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',
  'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data: https://image-storage-zs.test.upcdn.net https://img.strivezs.com https://strivezs.com https://raw.githubusercontent.com https://i.imgur.com; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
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

// Only reached after the normal owner session check. Login codes never work here.
const resetError=()=>json({error:'验证码错误、已用过或已过期。'},400)
async function derive(env,password,salt){
 const enc=new TextEncoder()
 const material=await digest(env,'operation-password',password)
 const key=await crypto.subtle.importKey('raw',enc.encode(material),'PBKDF2',false,['deriveBits'])
 // Workers Web Crypto caps a single PBKDF2 operation at 100,000 iterations.
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256))
}
export async function operationSettings(req,env,send,now=Date.now()){
 if(!validPost(req,1024))return denied()
 const body=await req.json().catch(()=>null)
 const db=env.DB,token=read(req,sessionCookie)
 if(!token||!body)return denied()
 const session=await digest(env,'operation-session',token)
 if(body.action==='request'){
  const code=otp(),binding=session+':'+random()
  const proof=await digest(env,'operation-code',binding+code)
  const row=await db.prepare(`INSERT INTO operation_codes(binding,proof,issued,attempts)
    SELECT ?,?,?,5 WHERE NOT EXISTS (SELECT 1 FROM operation_codes WHERE issued>?)
    AND (SELECT COUNT(*) FROM operation_codes WHERE issued>?)<5
    AND (SELECT COUNT(*) FROM operation_codes WHERE issued>?)<12 RETURNING binding`)
    .bind(binding,proof,now,now-60000,now-3600000,now-86400000).first()
  if(!row)return json({error:'请至少间隔一分钟再发送，最多每小时 5 次、每天 12 次。'},429)
  await db.prepare('DELETE FROM operation_codes WHERE issued<=?').bind(now-86400000).run()
  const from='login@strivezs.com'
  const message=['From: StriveZs <'+from+'>','To: '+env.ADMIN_EMAIL,'Subject: StriveZs admin operation password reset',
    'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','',
    'Your verification code to set the admin operation password is '+code+'.',
    'This does not sign you in. Valid for 5 minutes in the requesting session.',
    'Never share this code. If you did not request this change, do not enter the code.'].join('\r\n')
  try{await send(env,from,message)}catch{
   await db.prepare('UPDATE operation_codes SET consumed=1 WHERE binding=?').bind(binding).run()
   return json({error:'发信失败，请稍后重试。'},503)
  }
  return json({ok:true},202)
 }
 if(body.action!=='set'||typeof body.password!=='string'||body.password.trim().length<12||body.password.length>128)
  return json({error:'操作密码需要 12 至 128 个字符。'},400)
 if(typeof body.code!=='string'||!/^\d{8}$/.test(body.code))return resetError()
 const latest=await db.prepare('SELECT binding FROM operation_codes ORDER BY issued DESC LIMIT 1').first()
 if(!latest?.binding.startsWith(session+':'))return resetError()
 const proof=await digest(env,'operation-code',latest.binding+body.code)
 const hit=await db.prepare(`UPDATE operation_codes SET attempts=attempts-1, consumed=CASE WHEN proof=? THEN 1 ELSE 0 END
   WHERE binding=? AND issued>? AND consumed=0 AND attempts>0 AND issued=(SELECT max(issued) FROM operation_codes) RETURNING consumed`)
   .bind(proof,latest.binding,now-300000).first()
 if(!hit?.consumed)return resetError()
 const salt=random(),verifier=await derive(env,body.password,salt)
 await db.batch([db.prepare('INSERT OR REPLACE INTO operation_secret(id,salt,verifier) VALUES(1,?,?)').bind(salt,verifier),
  db.prepare("INSERT INTO audit VALUES(?,'password-change','studio')").bind(now)])
 return json({ok:true})
}
export async function checkOperation(env,password,now){
 const db=env.DB
 const row=await db.prepare('SELECT salt,locked_until FROM operation_secret WHERE id=1').first()
 if(!row)return {error:json({error:'请先通过邮箱验证设置操作密码。'},428)}
 const locked=()=>({error:json({error:'错误次数过多，操作已暂停 15 分钟。'},429)})
 if(row.locked_until>now)return locked()
 const denied=()=>({error:json({error:'操作密码不正确，未执行操作。'},403)})
 if(typeof password!=='string'||!password||password.length>128)return denied()
 const verifier=await derive(env,password,row.salt)
 const result=await db.prepare(`UPDATE operation_secret SET
   locked_until=CASE WHEN verifier=? THEN 0 WHEN failures>=4 THEN ? ELSE 0 END,
   failures=CASE WHEN verifier=? OR failures>=4 THEN 0 ELSE failures+1 END
   WHERE id=1 AND salt=? AND locked_until<=? RETURNING verifier=? AS ok,locked_until`)
  .bind(verifier,now+900000,verifier,row.salt,now,verifier).first()
 return result?.ok?{salt:row.salt}:result?.locked_until||!result?locked():denied()
}

// Only an explicitly allowed private draft save can skip password verification.
// Strip the credential before passing the payload to application logic.
export async function operationRequest(req,env,limit,allowDraft=false){
 if(!validPost(req,limit))return {error:denied()}
 const payload=await req.json().catch(()=>null)
 if(!payload||typeof payload.action!=='string')return {error:json({},400)}
 const {password,...body}=payload
 if(allowDraft&&body.action==='draft')return {body}
 const check=await checkOperation(env,password,Date.now())
 return check.error?check:{body,salt:check.salt}
}
