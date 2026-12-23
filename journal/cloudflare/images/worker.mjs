import {reserve} from './budget.mjs'
const unavailable=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
export async function serveImage(req,env,ctx,cache,now=Date.now()){
 const url=new URL(req.url)
 if(url.origin!=='https://img.strivezs.com'||!/^\/library\/[a-f0-9-]{36}\.webp$/.test(url.pathname))return unavailable(404)
 if(!['HEAD','GET'].includes(req.method))return unavailable(405)
 const key=url.origin+url.pathname,head=req.method==='HEAD'
 try{
  const cached=await cache?.match(key)
  if(cached)return head?new Response(null,{headers:cached.headers}):cached
  const ip=req.headers.get('cf-connecting-ip')||'unknown'
  if(!env.IMAGE_LIMIT||!(await env.IMAGE_LIMIT.limit({key:ip})).success)return unavailable(429)
  if(!await reserve(env.DB,'read',now,url.pathname.slice(9,-5)))return unavailable(404)
  const obj=await env.IMAGES.get(url.pathname.slice(1))
  if(!obj)return unavailable(404)
  const response=new Response(obj.body,{headers:{'Content-Type':'image/webp','X-Content-Type-Options':'nosniff',
    'Cache-Control':'public, max-age=300, s-maxage=300','Content-Length':String(obj.size),
    'Content-Security-Policy':"default-src 'none'; sandbox"}})
  if(cache)ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}))
  return head?new Response(null,{headers:response.headers}):response
 }catch{return unavailable(503)}
}
export default {fetch:(req,env,ctx)=>serveImage(req,env,ctx,caches.default)}
