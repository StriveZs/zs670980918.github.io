import {searchReport} from './search.mjs'
import {maintenance} from './maintenance.mjs'
import {receive} from './models.mjs'
import {analytics,operations,reportCSV} from './dashboard.mjs'
import {usage as imageUsage} from '../images/budget.mjs'
import {media} from './media.mjs'
import {studio} from './studio.mjs'
import {operationSettings,host,secure,authorized,authenticate,json,operationRequest} from './auth.mjs'
import {readState} from '../monitor.mjs'
import {budget} from '../guard.mjs'
import {sync} from '../briefs/worker.mjs'
import {fields} from '../service.mjs'
const all=async(db,sql,...args)=>(await (args.length?db.prepare(sql).bind(...args):db.prepare(sql)).all()).results
async function overview(env){
  const now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10),utc=new Date(now).toISOString().slice(0,10)
  const start=new Date(now+28800000-29*86400000).toISOString().slice(0,10)
  const db=env.DB
  const [daily,countries,usage,events,links,inbox,history,health,total]=await Promise.all([
    all(db,'SELECT * FROM daily WHERE day>=? ORDER BY day',start),
    all(db,'SELECT country,sum(pv) pv FROM regions WHERE day>=? GROUP BY country ORDER BY pv DESC LIMIT 12',start),
    db.prepare('SELECT accepted FROM visit_budget WHERE day=?').bind(utc).all(),
    all(db,'SELECT slot,reason FROM security_windows WHERE slot>? ORDER BY slot DESC LIMIT 100',Math.floor(now/600000)-144),
    all(db,'SELECT * FROM partners WHERE active=1 ORDER BY updated DESC'),
    all(db,'SELECT a.id,a.created,a.payload,a.state FROM applications a LEFT JOIN reviews r ON r.id=a.id WHERE r.id IS NULL ORDER BY a.created DESC LIMIT 100'),
    all(db,'SELECT stamp,action FROM audit ORDER BY stamp DESC LIMIT 25'),
    readState(db,'health'),env.BRIEFS.prepare('SELECT COUNT(*) n FROM editions').all()
  ])
  const images=env.IMAGES?await imageUsage(db).catch(()=>null):null
  return {images,day,utc,daily,countries,events,links,inbox:inbox.map(r=>({...r,payload:JSON.parse(r.payload)})),
    history,health,total:total.results[0].n,budget,usage:usage.results[0]?.accepted||0,
    dbBytes:usage.meta?.size_after??null,archiveBytes:total.meta?.size_after??null,dispatch:!!env.DISPATCH_TOKEN,
    verification:env.FORM_VERIFIED==='yes'}
}
const keyPattern=/^[a-z0-9-]{1,64}$/
async function action(env,input){
  const db=env.DB,now=Date.now(),id=input?.id||'',cmd=input?.action
  if(typeof id!=='string'||(id&&!keyPattern.test(id)))return json({},400)
  const log=target=>db.prepare('INSERT INTO audit VALUES(?,?,?)').bind(now,cmd,target)
  if(cmd==='sync'){
    const added=await sync(env.BRIEFS,now)
    await log('briefs').run()
    return json({ok:true,added})
  }
  if(cmd==='publish'&&env.DISPATCH_TOKEN){
    const r=await fetch('https://api.github.com/repos/StriveZs/zs670980918.github.io/actions/workflows/strivezs.yml/dispatches',
      {method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.DISPATCH_TOKEN,'User-Agent':'StriveZs-Admin','Content-Type':'application/json'},body:JSON.stringify({ref:'master',inputs:{verify_only:'false'}})})
    if(!r.ok)return json({},502)
    await log('main').run()
    return json({ok:true})
  }
  const ops=[]
  if(cmd==='remove'&&id){
    ops.push(db.prepare('UPDATE partners SET active=0,updated=? WHERE active=1 AND id=?').bind(now,id))
  }else if(['approve','reject','save'].includes(cmd)){
    if(cmd!=='save'){
      if(!id||!await db.prepare('SELECT 1 FROM applications WHERE id=?').bind(id).first())return json({},404)
      if(await db.prepare('SELECT 1 FROM reviews WHERE id=?').bind(id).first())return json({},409)
      ops.push(db.prepare('INSERT INTO reviews VALUES(?,?,?)').bind(id,cmd,now))
    }
    if(cmd!=='reject'){
      const data=fields({...input,logo:input.logo==='omega.png'?'':input.logo})
      if(!data||!data.url.startsWith('https://')||(data.logo&&!data.logo.startsWith('https://')))return json({},400)
      const logo=input.logo==='omega.png'?'omega.png':data.logo
      const row=await db.prepare('SELECT id FROM partners WHERE url=?').bind(data.url).first()
      if(cmd==='save'&&id&&row&&row.id!==id)return json({},409)
      const target=cmd==='save'&&id?id:row?.id||crypto.randomUUID()
      ops.push(db.prepare(`INSERT INTO partners VALUES(?,?,?,?,?,?,1)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,url=excluded.url,bio=excluded.bio,logo=excluded.logo,updated=excluded.updated,active=1`)
        .bind(target,data.name,data.url,logo,data.bio,now))
    }
  }else return json({},400)
  await db.batch([...ops,log(id||'new')])
  return json({ok:true})
}
export function handler(send){
  return async function handle(req,env){
    const {origin,pathname:path}=new URL(req.url)
    if(origin!==host)return json({},403)
    try{
      if(path==='/internal/model-report')return await receive(req,env)
      if(path.startsWith('/auth/'))return await authenticate(req,env,path,send)
      const publicFile=['/login','/login.js','/login.css','/mark.svg'].includes(path)
      if(!publicFile&&!await authorized(req,env)){
        if(req.method==='GET'&&path==='/')return new Response(null,{status:302,headers:{...secure,Location:'/login'}})
        return json({error:'Forbidden'},403)
      }
      if(req.method==='GET'&&(publicFile||['/','/admin.js','/wechat.js','/dashboard.js','/maintenance.js','/search.js','/admin.css','/studio.js','/media.js','/markdown-it.js','/prose.js','/reader.js','/reader.css','/highlight.min.js','/katex.min.js'].includes(path))){
        const file=await env.ASSETS.fetch(new Request(host+path))
        if(file.status!==200)return json({},404)
        return new Response(file.body,{headers:{...secure,'Content-Type':file.headers.get('content-type')}})
      }
      if(env.ADMIN_LIMIT&&!(await env.ADMIN_LIMIT.limit({key:'owner'})).success)return json({},429)
      if(path==='/api/operation-password')return await operationSettings(req,env,send)
      if(path==='/api/wechat'&&req.method==='GET'){
        const file=new URL(req.url).searchParams.get('file')
        if(!/^(?:index|wechat|20[0-9]{2}-(?:0[1-9]|1[012]))$/.test(file))return json({},400)
        const res=await fetch('https://strivezs.com/brief-data/'+file+'.json',{
          redirect:'manual',signal:AbortSignal.timeout(8000)})
        if(!res.ok)return json({},503)
        return json(await res.json())
      }
      if(path==='/api/search'&&req.method==='GET')return await searchReport(env)
      if(path==='/api/maintenance')return await maintenance(req,env)
      if(path==='/api/media')return await media(req,env)
      if(path==='/api/studio')return await studio(req,env)
      if(path==='/api/analytics'&&['GET','POST'].includes(req.method)){
        const exporting=req.method==='POST'
        if(exporting){
          const {error,body}=await operationRequest(req,env,1024)
          if(error)return error
          if(body.action!=='export-analytics')return json({},400)
        }
        const data=await analytics(env,new URL(req.url).searchParams)
        if(!data)return json({error:'请选择有效日期范围。'},400)
        if(!exporting)return json(data)
        const report=reportCSV(data)
        await env.DB.prepare("INSERT INTO audit VALUES(?,'export-analytics','traffic')").bind(Date.now()).run()
        return new Response(report,{headers:{...secure,'Content-Type':'text/csv; charset=utf-8',
          'Content-Disposition':'attachment; filename="traffic-'+data.first+'-'+data.last+'.csv"'}})
      }
      if(req.method==='GET'&&path==='/api/operations')return json(await operations(env))
      if(req.method==='GET'&&path==='/api/overview')return json(await overview(env))
      if(req.method==='POST'&&path==='/api/action'){
        const {error,body}=await operationRequest(req,env,6500)
        return error||await action(env,body)
      }
      return json({},404)
    }catch{return json({error:'Unavailable'},503)}
  }
}
