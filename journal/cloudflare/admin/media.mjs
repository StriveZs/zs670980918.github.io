import {limits,reserve,usage} from '../images/budget.mjs'
import {operationRequest,json} from './auth.mjs'
const origin='https://img.strivezs.com/'
const folders=['未分类','文章配图','研究图表','影视动漫','其他']
const capacity=limits.bytes, maxBytes=2_000_000, pageSize=12
const key=id=>'library/'+id+'.webp'
const error=(msg,status=400)=>json({error:msg},status)
const nameOK=s=>typeof s==='string'&&s.trim()&&s.length<=90&&!/[\x00-\x1f\x7f]/.test(s)
const idOK=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)

// Accept only still, re-encoded WebP. Reject EXIF/XMP, animation and trailing payloads.
function webp(bytes){
 if(bytes.length<26||bytes.length>maxBytes)return
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const word=i=>String.fromCharCode(...bytes.subarray(i,i+4))
 const uint=i=>view.getUint32(i,true)
 if(word(0)!=='RIFF'||uint(4)+8!==bytes.length||word(8)!=='WEBP')return
 let width,height,pos=12,profile=false
 while(pos+8<=bytes.length){
  const type=word(pos),n=uint(pos+4),i=pos+8
  if(i+n>bytes.length||!n||width)return
  if(type==='VP8 '&&n>=10&&(uint(i+3)&0xffffff)===0x2a019d){
   width=view.getUint16(i+6,true)&16383;height=view.getUint16(i+8,true)&16383
  }else if(type==='VP8L'&&n>=5&&bytes[i]===47){
   const dims=uint(i+1)
   width=(dims&16383)+1;height=((dims>>>14)&16383)+1
  }else if(type==='VP8X'&&pos===12&&n===10&&!(bytes[i]&0xcf)){
   profile=Boolean(bytes[i]&32)
   if((uint(i+4)&0xffffff)>=2560||(uint(i+7)&0xffffff)>=2560)return
  }else if(type==='ICCP'&&pos===30&&profile&&n>=128&&n<=65536&&word(i+36)==='acsp'){
   // Chrome adds an sRGB color profile when canvas is encoded as WebP.
   profile=false
  }else if(type!=='ALPH'||pos<=12)return
  pos=i+n+(n%2)
 }
 if(pos===bytes.length&&width&&height&&width<=2560&&height<=2560)return {width,height}
}
function decode(value){
 if(typeof value!=='string'||value.length>Math.ceil(maxBytes/3)*4)return
 try{return Uint8Array.from(atob(value),c=>c.charCodeAt(0))}catch{return}
}
const references=`FROM manuscripts m WHERE instr(m.draft,media.id)>0 OR instr(m.published,media.id)>0`
async function list(db,params){
 const q=(params.get('q')||'').trim().slice(0,100),folder=params.get('category')||''
 const sorts=new Map([['new','created DESC'],['old','created ASC'],['name','title COLLATE NOCASE ASC'],['large','bytes DESC'],['small','bytes ASC']])
 const order=sorts.get(params.get('sort'))||sorts.get('new')
 const page=Math.min(100000,Math.max(1,parseInt(params.get('page'),10)||1))
 const where="WHERE state='ready' AND (?='' OR category=?) AND instr(lower(title),lower(?))>0"
 const args=[folder,folder,q]
 const [stats,filtered,items]=await db.batch([
  db.prepare("SELECT coalesce(sum(bytes),0) used,count(*) total FROM media"),
  db.prepare('SELECT count(*) n FROM media '+where).bind(...args),
  db.prepare(`SELECT media.*, (SELECT count(*) ${references}) refs FROM
    (SELECT * FROM media ${where} ORDER BY ${order},id LIMIT ? OFFSET ?) media ORDER BY ${order},id`).bind(...args,pageSize,(page-1)*pageSize)
 ])
 const {used,total}=stats.results[0]
 const report=await usage(db)
 return json({enabled:true,report,folders,page,pageSize,count:filtered.results[0].n,capacity,used,total,
   warning:report.alerts.length>0,items:items.results.map(row=>({...row,url:origin+key(row.id)}))})
}
async function upload(env,body,salt){
 const db=env.DB,bytes=decode(body.data),dims=bytes&&webp(bytes)
 if(!dims)return error('请上传经过压缩的静态 WebP，最长边 2560 像素、最大 2 MB。')
 const id=crypto.randomUUID(),now=Date.now()
 // Reserve capacity atomically before writing R2, including concurrent uploads.
 const slot=await db.prepare(`INSERT INTO media SELECT ?,?,?,?,?,?,?,'uploading'
  WHERE (SELECT coalesce(sum(bytes),0) FROM media)+?<=? AND EXISTS(SELECT 1 FROM operation_secret WHERE id=1 AND salt=?) RETURNING id`)
  .bind(id,body.title.trim(),body.category,now,bytes.length,dims.width,dims.height,bytes.length,capacity,salt).first()
 if(!slot)return error('容量不足或操作密码已变更，已停止上传。',413)
 try{
  if(!await reserve(db,'write',now)){
   await db.prepare("DELETE FROM media WHERE id=? AND state='uploading'").bind(id).run()
   return error('已暂停上传，请检查预算和最近一次存储核对。',503)
  }
  const saved=await env.IMAGES.put(key(id),bytes,{httpMetadata:{contentType:'image/webp',cacheControl:'public, max-age=3600'}})
  if(!saved)throw Error()
  await db.batch([db.prepare("UPDATE media SET state='ready' WHERE id=? AND state='uploading'").bind(id),
   db.prepare("INSERT INTO audit VALUES(?,'image-upload',?)").bind(now,id)])
 }catch{
  // A lost acknowledgement must never remove an object already committed as ready.
  const slot=await db.prepare("UPDATE media SET state='deleting' WHERE id=? AND state='uploading' RETURNING id").bind(id).first()
  if(slot){
   await env.IMAGES.delete(key(id))
   await db.prepare("DELETE FROM media WHERE id=? AND state='deleting'").bind(id).run()
  }
  return error('上传未确认，请刷新图片库核对。',503)
 }
 return json({id,url:origin+key(id),bytes:bytes.length,...dims},201)
}
async function remove(env,body,salt){
 const db=env.DB,now=Date.now()
 const slot=await db.prepare(`UPDATE media SET state='deleting' WHERE id=? AND state='ready'
  AND EXISTS(SELECT 1 FROM operation_secret WHERE id=1 AND salt=?)
  AND NOT EXISTS(SELECT 1 ${references}) RETURNING id`).bind(body.id,salt).first()
 if(!slot)return error('图片仍被文稿引用或状态已变化，未删除。请先检查草稿、公开版和回收站。',409)
 try{await env.IMAGES.delete(key(body.id))}catch{
  await db.prepare("UPDATE media SET state='ready' WHERE id=? AND state='deleting'").bind(body.id).run()
  return error('存储服务未确认删除，请刷新后重试。',503)
 }
 await db.batch([db.prepare("DELETE FROM media WHERE id=? AND state='deleting'").bind(body.id),
   db.prepare("INSERT INTO audit VALUES(?,'image-delete',?)").bind(now,body.id)])
 return json({ok:true})
}
export async function media(req,env){
 if(!env.IMAGES)return req.method==='GET'?json({enabled:false}):error('图床尚未启用。',503)
 const db=env.DB
 if(req.method==='GET')return list(db,new URL(req.url).searchParams)
 const {body,error:denied,salt}=await operationRequest(req,env,2670000)
 if(denied)return denied
 if(body.action==='delete'&&idOK(body.id))return remove(env,body,salt)
 if(!nameOK(body.title)||!folders.includes(body.category))return error('请检查图片名称和分类。')
 if(body.action==='upload')return upload(env,body,salt)
 if(body.action==='edit'&&idOK(body.id)){
  const row=await db.prepare("UPDATE media SET title=?,category=? WHERE id=? AND state='ready' AND EXISTS(SELECT 1 FROM operation_secret WHERE id=1 AND salt=?) RETURNING id")
    .bind(body.title.trim(),body.category,body.id,salt).first()
  if(!row)return error('图片已不存在或操作密码已变更。',409)
  await db.prepare("INSERT INTO audit VALUES(?,'image-edit',?)").bind(Date.now(),body.id).run()
  return json(row)
 }
 return error('不支持的操作。')
}
