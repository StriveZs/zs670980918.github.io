import {json} from './auth.mjs'
import {modelStatus} from './models.mjs'

const dayMs=86400000
const date=ms=>new Date(ms+28800000).toISOString().slice(0,10)
const limit=500_000_000
async function size(db){
 try{
  const v=(await db.prepare('SELECT count(*) n FROM sqlite_master').all()).meta?.size_after
  return Number.isSafeInteger(v)&&v>0?v:null
 }catch{return null}
}
export async function maintain(env,now=Date.now()){
 const db=env.DB
 const [community,briefs]=await Promise.all([size(db),size(env.BRIEFS)])
 await db.batch([
  db.prepare('INSERT OR REPLACE INTO storage_days VALUES(?,?,?,?)').bind(date(now),now,community,briefs),
  db.prepare('DELETE FROM storage_days WHERE day<?').bind(date(now-365*dayMs)),
  db.prepare('DELETE FROM model_runs WHERE stamp<?').bind(now-30*dayMs)
 ])
 const errors=[]
 for(const [name,bytes] of [['社区库',community],['简报库',briefs]]){
  if(bytes===null)errors.push(name+'容量暂时无法核实')
  else{
   const level=[95,85,70].find(n=>bytes>=limit*n/100)
   if(level)errors.push(name+'容量已达本站保护线的 '+level+'%')
  }
 }
 if(env.MODEL_REPORT_KEY){
  const report=await db.prepare('SELECT max(stamp) stamp FROM model_runs').first()
  if(report.stamp&&now-report.stamp>12*3600000)errors.push('模型用量已超过 12 小时未同步')
 }
 await db.prepare("INSERT OR REPLACE INTO ops_state VALUES('maintenance',?,?)").bind(JSON.stringify({errors}),now).run()
 return errors
}
export async function maintenance(req,env){
 if(req.method!=='GET')return json({},405)
 const db=env.DB
 const [history,info]=await db.batch([
  db.prepare('SELECT * FROM storage_days ORDER BY day DESC LIMIT 31'),
  db.prepare("SELECT value,stamp FROM ops_state WHERE key='maintenance'")
 ])
 return json({history:history.results,errors:info.results.length?JSON.parse(info.results[0].value).errors:[],
  limit,models:await modelStatus(env)})
}
