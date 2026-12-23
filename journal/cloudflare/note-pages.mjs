import markdownit from './admin/public/markdown-it.js'
import {publicContent} from './studio.mjs'
import {allow} from './guard.mjs'

const origin='https://strivezs.com'
const articleURL=id=>origin+'/notes.html?id='+id
const valid=id=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const json=s=>JSON.stringify(s).replace(/</g,'\\u003c')
const markdown=markdownit({html:false,linkify:false,breaks:true,maxNesting:24})
// Only the browser's local renderer loads approved images. Keep alt text for text-only clients.
markdown.renderer.rules.image=(tokens,i)=>escape(tokens[i].content)
markdown.validateLink=url=>/^https:\/\//i.test(url)
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'}
const error=(status,text)=>new Response(text,{status,headers:{...headers,'Content-Type':'text/plain; charset=UTF-8','X-Robots-Tag':'noindex'}})
function render(template,id,data){
 const {title,category,body,stamp}=data
 const text=body.replace(/data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+/gi,'')
 const description=(data.summary||text.replace(/[#*_>`]/g,'').replace(/\s+/g,' ').trim()||title).slice(0,155)
 const date=new Date(stamp).toISOString(),url=articleURL(id),name=title+' · StriveZs 的研究手记'
 const image=origin+'/media/home-1560.jpg'
 const info={'@context':'https://schema.org','@type':'BlogPosting',url,mainEntityOfPage:url,headline:title,
  description,inLanguage:'zh-CN',dateModified:date,articleSection:category,image,author:{'@type':'Person',name:'StriveZs'}}
 const head='<title>'+escape(name)+'</title><link rel="canonical" href="'+url+'">'+
  '<meta name="description" content="'+escape(description)+'">'+
  Object.entries({'og:title':name,'og:type':'article','og:url':url,'og:description':description,'og:image':image,
   'og:locale':'zh_CN','article:modified_time':date,'twitter:card':'summary_large_image','twitter:title':name,
   'twitter:description':description,'twitter:image':image}).map(([k,v])=>'<meta '+(k.startsWith('twitter:')?'name':'property')+'="'+k+'" content="'+escape(v)+'">').join('')+
  '<script type="application/ld+json">'+json(info)+'</script>'
 // Bound edge parsing work for very large manuscripts. The client renders the full Markdown.
 const html=text.length<16000?markdown.render(text):'<pre class="long-note">'+escape(text)+'</pre>'
 const main='<section id="notes" class="note-reader"><a href="notes.html">← 全部文章与笔记</a>'+
  '<h1>'+escape(title)+'</h1><small>'+escape(category)+'　/　<time datetime="'+date+'">'+new Date(stamp+28800000).toISOString().slice(0,10)+'</time></small>'+
  '<article class="prose">'+html+'</article></section><script type="application/json" id="published-note">'+json(data)+'</script>'
 const meta=/<title>[\s\S]*?<script type="application\/ld\+json">[\s\S]*?<\/script>/
 const content=/<main id="main" tabindex="-1">[\s\S]*?<\/main>/
 if(!meta.test(template)||!content.test(template))throw Error('Incompatible note template')
 return template.replace(content,()=>'<main id="main" tabindex="-1">'+main+'</main>').replace(meta,()=>head)
}
export async function notePage(request,env,load=fetch){
 const url=new URL(request.url)
 if(!['GET','HEAD'].includes(request.method))return error(405,'Method not allowed')
 const sitemap=url.pathname==='/sitemap-notes.xml'
 if(!sitemap&&(url.pathname!=='/notes.html'||!url.searchParams.has('id')))return load(request)
 const id=url.searchParams.get('id')
 if(!sitemap&&!valid(id))return error(404,'文章不存在或已下架。')
 try{
  if(!await allow(request,env.READ_LIMIT))return error(429,'请稍后重试。')
  const reply=(body,type)=>new Response(request.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':type+'; charset=UTF-8'}})
  if(sitemap){
   const {results}=await env.DB.prepare('SELECT id,published_at stamp FROM manuscripts WHERE published IS NOT NULL AND removed IS NULL ORDER BY id').all()
   const rows=results.filter(r=>valid(r.id)).map(r=>'<url><loc>'+articleURL(r.id)+'</loc><lastmod>'+new Date(r.stamp).toISOString()+'</lastmod></url>')
   return reply('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+rows.join('')+'</urlset>','application/xml')
  }
  const data=await publicContent(env.DB,'notes/'+id)
  if(!data)return error(404,'文章不存在或已下架。')
  const page=await load(new Request(origin+'/notes.html',{redirect:'error'}))
  if(!page.ok)throw Error('No template')
  return reply(render(await page.text(),id,data),'text/html')
 }catch{return error(503,'暂时无法加载，请稍后再试。')}
}
