import {json,validPost,checkOperation} from './auth.mjs'
import {publicContent} from '../studio.mjs'
import registry from '../feed-registry.json' with {type:'json'}
const categories=['研究手记','论文精读','工程实践','博士随笔']
const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)
const fit=(s,n)=>typeof s==='string'&&s.length<=n
function clean(doc,publish){
 if(!doc||!fit(doc.title,120)||!fit(doc.body,480000)||!fit(doc.summary,240)||!categories.includes(doc.category))return null
 if(publish&&(!doc.title.trim()||!doc.body.trim()))return null
 const d={title:doc.title.trim(),category:doc.category,summary:doc.summary.trim(),body:doc.body}
 return new TextEncoder().encode(JSON.stringify(d)).length<=500000?JSON.stringify(d):null
}
function settings(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return null
 const channels=new Set(), out={}
 for(const [key,v] of Object.entries(data)){
  if(!Object.hasOwn(registry,key)||!['normal','low','high','off'].includes(v))return null
  out[key]=v
 }
 for(const [key,[group,,,,active]] of Object.entries(registry)){
  if((out[key]??(active?'normal':'off'))!=='off')channels.add(group)
 }
 return channels.size===3?JSON.stringify(out):null
}
const invalid=()=>json({error:'请检查内容长度、分类以及各栏目是否保留了可用来源。'},400)
export async function studio(req,env){
 const db=env.DB, p=new URL(req.url).searchParams
 if(req.method==='GET'){
  const id=p.get('id')
  if(p.has('month')){
   const m=p.get('month')
   if(!/^20\d\d-\d\d$/.test(m))return invalid()
   return json((await env.BRIEFS.prepare('SELECT payload FROM editions WHERE month=? ORDER BY path').bind(m).all()).results.map(x=>JSON.parse(x.payload)))
  }
  if(p.has('backup')){
   const last=p.get('backup')
   if(last&&!validId(last))return invalid()
   const rows=await db.prepare('SELECT id,revision,edited,removed,draft,published,published_at,live_revision FROM manuscripts WHERE id>? ORDER BY id LIMIT 2').bind(last).all()
   return json(rows.results.map(r=>({...r,draft:JSON.parse(r.draft),published:JSON.parse(r.published)})))
  }
  if(id){
   if(!validId(id)&&id!=='sources')return invalid()
   if(p.has('rev')){
    const row=await db.prepare('SELECT snapshot FROM studio_history WHERE target=? AND revision=?').bind(id,Number(p.get('rev'))).first()
    return row?json(JSON.parse(row.snapshot)):json({},404)
   }
   const row=await db.prepare('SELECT id,revision,draft,published_at,live_revision FROM manuscripts WHERE id=?').bind(id).first()
   if(!row)return json({},404)
   return json({...row,draft:JSON.parse(row.draft),versions:(await db.prepare('SELECT revision,stamp FROM studio_history WHERE target=? ORDER BY revision DESC').bind(id).all()).results})
  }
  const rows=await db.prepare("SELECT id,revision,edited,removed,published_at,live_revision,json_extract(draft,'$.title') title,json_extract(draft,'$.category') category FROM manuscripts ORDER BY edited DESC").all()
  const months=await env.BRIEFS.prepare('SELECT month,count(*) n FROM editions GROUP BY month ORDER BY month DESC').all()
  return json({passwordSet:!!await db.prepare('SELECT 1 FROM operation_secret WHERE id=1').first(),categories,registry,policy:await publicContent(db,'sources'),versions:(await db.prepare("SELECT revision,stamp FROM studio_history WHERE target='sources' ORDER BY revision DESC").all()).results,posts:rows.results,months:months.results})
 }
 if(!validPost(req,530000))return json({},403)
 const body=await req.json().catch(()=>null)
 if(!body||!Number.isSafeInteger(body.revision)||body.revision<0)return invalid()
 const {revision,action}=body, now=Date.now()
 const id=action==='sources'?'sources':body.id||crypto.randomUUID()
 let op
 if(action==='sources'){
  const policy=settings(body.settings)
  if(!policy)return invalid()
  op=db.prepare('UPDATE source_policy SET revision=revision+1,settings=? WHERE id=1 AND revision=? RETURNING revision').bind(policy,revision)
 }else{
  if(!validId(id))return invalid()
  if(action==='unpublish'||action==='trash'){
   const check=await checkOperation(env,body.password,now)
   if(check.error)return check.error
   op=db.prepare(`UPDATE manuscripts SET revision=revision+1,edited=?,published=NULL,published_at=NULL,live_revision=NULL,removed=?
     WHERE id=? AND revision=? AND removed IS NULL AND (published IS NOT NULL OR ?='trash')
     AND EXISTS(SELECT 1 FROM operation_secret WHERE id=1 AND salt=?) RETURNING revision`)
     .bind(now,action==='trash'?now:null,id,revision,action,check.salt)
  }else if(action==='restore'){
   op=db.prepare('UPDATE manuscripts SET revision=revision+1,edited=?,removed=NULL WHERE id=? AND revision=? AND removed IS NOT NULL RETURNING revision').bind(now,id,revision)
  }else{
   const publish=action==='publish-note',raw=clean(body.draft,publish)
   if(!raw||(!publish&&action!=='draft'))return invalid()
   if(!body.id&&revision===0){
    op=db.prepare('INSERT INTO manuscripts VALUES(?,1,?,?,?,?,?,NULL) RETURNING revision').bind(id,now,raw,publish?raw:null,publish?now:null,publish?1:null)
   }else if(publish){
    op=db.prepare('UPDATE manuscripts SET revision=revision+1,edited=?,draft=?,published=?,published_at=?,live_revision=revision+1 WHERE id=? AND revision=? AND removed IS NULL RETURNING revision').bind(now,raw,raw,now,id,revision)
   }else{
    op=db.prepare('UPDATE manuscripts SET revision=revision+1,edited=?,draft=? WHERE id=? AND revision=? AND removed IS NULL RETURNING revision').bind(now,raw,id,revision)
   }
  }
 }
 const [result]=await db.batch([op,db.prepare('INSERT INTO audit SELECT ?,?,? WHERE changes()>0').bind(now,action,id)])
 if(!result.results.length)return json({error:'版本已更新，请先导出当前文稿，再刷新核对。'},409)
 return json({id,revision:result.results[0].revision})
}
