import {budget} from './guard.mjs'
const site='https://strivezs.com/',repo='https://api.github.com/repos/StriveZs/'
const options=()=>({headers:{'User-Agent':'StriveZs-Monitor/1.0'},signal:AbortSignal.timeout(10000),redirect:'manual'})
async function load(url){
  const r=await fetch(url,options())
  if(!r.ok)throw Error('HTTP '+r.status)
  return r.json()
}
async function published(){
  const r=await fetch(site+'brief-data/index.json',options())
  if(!r.ok)throw Error('HTTP '+r.status)
  const modified=Date.parse(r.headers.get('last-modified'))
  return {files:await r.json(),at:Number.isFinite(modified)?new Date(modified).toISOString():null}
}
async function check(url){
  try{
    const r=await fetch(url,options())
    await r.body?.cancel()
    return r.ok
  }catch{return false}
}
async function run(name){
  const r=await load(repo+name+'.yml/runs?per_page=1&status=completed')
  const job=r.workflow_runs[0]
  return {at:job.updated_at,status:job.conclusion,id:job.id}
}
export async function readState(db,key){
  const row=await db.prepare('SELECT value,stamp FROM ops_state WHERE key=?').bind(key).first()
  return row?{...JSON.parse(row.value),stamp:row.stamp}:null
}
function store(db,key,record,now){
  return db.prepare('INSERT OR REPLACE INTO ops_state VALUES(?,?,?)').bind(key,JSON.stringify(record),now).run()
}
export function detect(s,now){
  const errors=[]
  if(!s.web)errors.push('主站 HTTPS 检查失败')
  if(!s.academic)errors.push('学术站 HTTPS 检查失败')
  if(s.missing>0)errors.push('有已出刊简报未归档')
  if(s.missing==null)errors.push('简报目录检查失败')
  if(s.dailyLag)errors.push('最近一期日报未按预期出刊')
  if(!s.job)errors.push('无法核实主站发布时间')
  else if(s.job.status!=='success'||now-Date.parse(s.job.at)>4*3600000)errors.push('主站更新异常或超过四小时未成功运行')
  if(s.research?.status==='failure')errors.push('学术更新任务失败')
  if(s.expires&&Date.parse(s.expires)-now<30*86400000)errors.push('域名剩余时间不足 30 天')
  if(s.visits>=budget*.7)errors.push('访客统计预算已用达 70%')
  if(s.spike)errors.push('近一小时浏览量异常增长')
  if(s.failed)errors.push('有友链通知未确认发送')
  if(s.blocks>=4)errors.push('近一小时多次触发接口保护')
  return errors
}
export async function monitor(env,send,now=Date.now()){
  const db=env.DB,utc=new Date(now).toISOString().slice(0,10)
  const prev=await readState(db,'health')
  const optional=p=>p.catch(()=>null)
  const [web,academic,workflow,research,scholar,release,backups,registration]=await Promise.all([
    check(site),check('https://research.strivezs.com/'),
    optional(run('zs670980918.github.io/actions/workflows/strivezs')),
    optional(run('research/actions/workflows/scholar')),
    optional(load('https://raw.githubusercontent.com/StriveZs/research/main/.github/scholar/scholar.json')),
    optional(published()),
    optional(load(repo+'zs670980918.github.io/actions/artifacts?per_page=10')),
    prev?.expires&&prev?.registryDay===utc?null:optional(load('https://rdap.verisign.com/com/v1/domain/strivezs.com'))
  ])
  const files=release?.files
  const job=workflow||(release?.at?{at:release.at,status:'success',source:'pages'}:null)
  const [usage,blocks,failed]=await db.batch([
    db.prepare('SELECT accepted FROM visit_budget WHERE day=?').bind(utc),
    db.prepare("SELECT COUNT(*) AS n FROM security_windows WHERE slot>? AND reason NOT IN ('bot','sample')").bind(Math.floor(now/600000)-6),
    db.prepare("SELECT COUNT(*) AS n FROM applications WHERE state IN ('failed','uncertain') AND created>?").bind(now-86400000)
  ])
  const visits=usage.results[0]?.accepted||0
  const names=new Set((await env.BRIEFS.prepare('SELECT path FROM editions ORDER BY path DESC').all()).results.map(r=>r.path))
  // Allow time for collection, Pages propagation, and one missed cron run.
  const expected=new Date(now-16*3600000).toISOString().slice(0,10)
  const dailyLag=Array.isArray(files)&&['ai','finance'].some(type=>!files.some(p=>p.startsWith(type+'-daily-')&&p.slice(-15,-5)>=expected))
  const backup=backups?.artifacts?.find(a=>a.name.startsWith('brief-history-')&&!a.expired)?.created_at||prev?.backup||null
  const expires=registration?.events?.find(e=>e.eventAction==='expiration')?.eventDate||prev?.expires||null
  const state={web,academic,job,research,backup,expires,registryDay:registration?utc:prev?.registryDay,
    scholar:scholar?{date:scholar.date,citations:scholar.citations,h:scholar.h,i10:scholar.i10,years:scholar.years,papers:Object.keys(scholar.papers||{}).length}:prev?.scholar,
    visits,utc,blocks:blocks.results[0].n,failed:failed.results[0].n,dailyLag,
    spike:prev?.utc===utc&&visits-prev.visits>500,
    missing:Array.isArray(files)?files.filter(path=>!names.has(path)).length:null}
  state.errors=detect(state,now)
  state.reported=prev?.reported||0
  const persistent=state.errors.filter(msg=>prev?.errors?.includes(msg)||msg.includes('预算')||msg.includes('异常增长'))
  if(persistent.length&&now-state.reported>6*3600000&&env.ALERTS==='on'){
    const subject='StriveZs · 站点运行告警'
    const b64=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    const body=persistent.join('\n')+'\n'+new Date(now).toISOString()+'\n请查看 Cloudflare 和 GitHub Actions 运行状态。'
    const from='alerts@strivezs.com'
    try{
      await send(env,from,['From: StriveZs <'+from+'>','To: '+env.RECIPIENT,'Subject: =?UTF-8?B?'+b64(subject)+'?=',
        'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
        b64(body).match(/.{1,76}/g).join('\r\n'),''].join('\r\n'))
      state.reported=now
    }catch{state.errors.push('告警邮件未发送')}
  }
  await store(db,'health',state,now)
}
