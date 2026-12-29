const base='https://strivezs.com/'
const valid=/^(?:ai|finance)-(daily|weekly|monthly)-(20\d\d-(?:0[1-9]|1[012])-\d\d)\.html$/
const monthOf=key=>key.slice(-15,-8)
export function closed(key,now){
  const match=typeof key==='string'&&key.match(valid)
  if(!match)return false
  const time=Date.parse(match[2]+'T13:00:00Z')
  if(!Number.isFinite(time)||time>now||new Date(time).toISOString().slice(0,10)!==match[2])return false
  if(match[1]==='weekly')return new Date(time).getUTCDay()===0
  if(match[1]==='monthly')return new Date(time+86400000).getUTCDate()===1
  return true
}
async function keys(db){
  return (await db.prepare('SELECT path FROM editions ORDER BY path').all()).results.map(row=>row.path)
}
async function load(name){
  const r=await fetch(base+'brief-data/'+name+'.json',{redirect:'manual',cache:'no-store'})
  if(!r.ok)throw Error('Cannot read published '+name)
  return r.json()
}
// Only Cloudflare cron can initiate writes. No user-supplied URLs or request data.
export async function sync(db,now,read=load){
  const list=await read('index')
  if(!Array.isArray(list)||list.some(key=>!valid.test(key)))throw Error('Invalid manifest')
  const saved=new Set(await keys(db))
  const missing=new Set(list.filter(key=>closed(key,now)&&!saved.has(key)))
  const months=[...new Set([...missing].map(monthOf))].sort().reverse()
  let added=0
  for(const month of months.slice(0,6)){
    const batch=[]
    for(const item of await read(month)){
      if(!missing.has(item.path)||monthOf(item.path)!==month)continue
      if(typeof item.overview!=='string'||typeof item.generated!=='boolean'||
        !Array.isArray(item.stories)||!item.stories.length||(!item.path.startsWith('ai-daily-')&&item.stories.length>32)||
        (item.signals!==undefined&&(!Array.isArray(item.signals)||item.signals.length>240||
          !item.signals.every(s=>s&&typeof s.title==='string'&&typeof s.url==='string'&&s.url.startsWith('https://'))))||
        !item.stories.every(s=>Array.isArray(s)&&s.length===7&&s.slice(0,6).every(x=>typeof x==='string')&&
          /^https:\/\//.test(s[5])&&typeof s[6]==='boolean'))throw Error('Invalid published issue')
      batch.push(db.prepare('INSERT INTO editions(path,month,payload) VALUES(?,?,?) ON CONFLICT(path) DO NOTHING')
        .bind(item.path,month,JSON.stringify(item)))
      missing.delete(item.path)
    }
    if(batch.length)added+=(await db.batch(batch)).reduce((n,r)=>n+r.meta.changes,0)
  }
  return added
}
export default {
  async scheduled(event,env){await sync(env.DB,event.scheduledTime)},
  async fetch(request,env,ctx){
    const url=new URL(request.url)
    if(request.method!=='GET'||url.origin!=='https://strivezs.com'||!/^\/api\/briefs\/(index|20\d\d-(0[1-9]|1[012]))$/.test(url.pathname))
      return new Response(null,{status:404})
    if(env.BRIEF_LIMIT){
      const key=request.headers.get('CF-Connecting-IP')
      if(!key||!(await env.BRIEF_LIMIT.limit({key})).success)
        return new Response(null,{status:429,headers:{'Retry-After':'60'}})
    }
    const key=new Request(url.origin+url.pathname)
    const cache=globalThis.caches?.default
    const hit=await cache?.match(key)
    if(hit)return hit
    const name=url.pathname.split('/').pop()
    const content=name==='index'?JSON.stringify(await keys(env.DB)):
      '['+(await env.DB.prepare('SELECT payload FROM editions WHERE month=? ORDER BY path').bind(name).all()).results.map(r=>r.payload).join(',')+']'
    const reply=new Response(content,{headers:{'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300'}})
    if(cache)ctx.waitUntil(cache.put(key,reply.clone()))
    return reply
  }
}
