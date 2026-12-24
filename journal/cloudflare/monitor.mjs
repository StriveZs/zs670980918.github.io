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
async function run(name,scheduled=false){
  const r=await load(repo+name+'.yml/runs?per_page=1&status=completed'+(scheduled?'&event=schedule':''))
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
const hour=3600000
const delayed='主站已超过 10 小时未确认新发布'
const failedUpdate='主站定时发布任务失败'
const beijing=at=>new Date(at+8*hour).toISOString().slice(0,16).replace('T',' ')+' 北京时间'

// Only a scheduled run can stand in for a missing Pages timestamp. A
// verify-only build is not a publish. Catch-up runs also update Pages.
export function publication(workflow,release,now,backup){
  const valid=at=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now+300000
  // An on-time check that skips its build does not establish a publication.
  const failure=status=>['failure','timed_out','startup_failure','action_required'].includes(status)
  if(failure(backup?.status)&&valid(backup.at)&&(!valid(workflow?.at)||Date.parse(backup.at)>Date.parse(workflow.at)))workflow=backup
  const page=valid(release?.at)?{at:release.at,status:'success',source:'pages'}:null
  if(!valid(workflow?.at))return page
  if(page&&Date.parse(page.at)>=Date.parse(workflow.at))return page
  if(failure(workflow.status))return workflow
  return workflow.status==='success'?workflow:page
}
export function detect(s,now){
  const errors=[]
  if(!s.web)errors.push('主站 HTTPS 检查失败')
  if(!s.academic)errors.push('学术站 HTTPS 检查失败')
  if(s.missing>0)errors.push('有已出刊简报未归档')
  if(s.missing==null)errors.push('简报目录检查失败')
  if(s.dailyLag)errors.push('最近一期日报未按预期出刊')
  if(!s.job||!Number.isFinite(Date.parse(s.job.at)))errors.push('无法核实主站发布时间')
  else if(s.job.status!=='success')errors.push(failedUpdate)
  else if(now-Date.parse(s.job.at)>=10*hour)errors.push(delayed)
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
  const [web,academic,workflow,catchup,research,scholar,release,backups,registration]=await Promise.all([
    check(site),check('https://research.strivezs.com/'),
    optional(run('zs670980918.github.io/actions/workflows/strivezs',true)),
    optional(run('zs670980918.github.io/actions/workflows/catchup',true)),
    optional(run('research/actions/workflows/scholar')),
    optional(load('https://raw.githubusercontent.com/StriveZs/research/main/.github/scholar/scholar.json')),
    optional(published()),
    optional(load(repo+'zs670980918.github.io/actions/artifacts?per_page=10')),
    prev?.expires&&prev?.registryDay===utc?null:optional(load('https://rdap.verisign.com/com/v1/domain/strivezs.com'))
  ])
  const files=release?.files
  const job=publication(workflow,release,now,catchup)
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
  const state={web,academic,job,workflow,catchup,research,backup,expires,registryDay:registration?utc:prev?.registryDay,
    scholar:scholar?{date:scholar.date,citations:scholar.citations,h:scholar.h,i10:scholar.i10,years:scholar.years,papers:Object.keys(scholar.papers||{}).length}:prev?.scholar,
    visits,utc,blocks:blocks.results[0].n,failed:failed.results[0].n,dailyLag,
    spike:prev?.utc===utc&&visits-prev.visits>500,
    missing:Array.isArray(files)?files.filter(path=>!names.has(path)).length:null}
  state.errors=detect(state,now)
  const maintenance=await optional(readState(db,'maintenance'))
  if(maintenance){
    if(now-maintenance.stamp>2*hour)state.errors.push('数据库容量巡检已超过两小时未更新')
    else state.errors.push(...maintenance.errors)
  }
  state.reported=prev?.reported||0
  // Keep urgent failures and overdue daily editions independent of scheduler lag.
  state.delayReported=state.errors.includes(delayed)&&prev?.errors?.includes(delayed)?prev?.delayReported||0:0
  const persistent=state.errors.filter(msg=>prev?.errors?.includes(msg)||msg.includes('预算')||msg.includes('异常增长'))
    .filter(msg=>msg!==delayed||!state.delayReported||now-state.delayReported>=24*hour)
  if(persistent.length&&now-state.reported>6*3600000&&env.ALERTS==='on'){
    const subject='StriveZs · 站点运行告警'
    const b64=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    const lines=[...persistent,'检查时间 '+beijing(now)]
    if(job?.status==='success')lines.push('最近确认发布 '+beijing(Date.parse(job.at)))
    if(persistent.includes(failedUpdate)&&Number.isSafeInteger(job?.id)){
      lines.push('失败记录 https://github.com/StriveZs/zs670980918.github.io/actions/runs/'+job.id)
    }
    lines.push('运行记录 https://github.com/StriveZs/zs670980918.github.io/actions')
    const body=lines.join('\n')
    const from='alerts@strivezs.com'
    try{
      await send(env,from,['From: StriveZs <'+from+'>','To: '+env.RECIPIENT,'Subject: =?UTF-8?B?'+b64(subject)+'?=',
        'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',
        b64(body).match(/.{1,76}/g).join('\r\n'),''].join('\r\n'))
      state.reported=now
      if(persistent.includes(delayed))state.delayReported=now
    }catch{state.errors.push('告警邮件未发送')}
  }
  await store(db,'health',state,now)
  // Keep the health check and notifications independent of the optional log.
  try{
    await db.prepare('INSERT OR REPLACE INTO ops_checks VALUES(?,?,?,?)')
      .bind(Math.floor(now/hour),now,JSON.stringify(state.errors),Number(state.reported===now)).run()
  }catch{console.warn('Hourly check history unavailable')}
}
