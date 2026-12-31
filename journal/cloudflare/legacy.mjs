// Frozen public Hexo directories. Never infer a target from an unrecognised URL.
import pages from './legacy-index.json' with {type:'json'}
import catalog from './reading-catalog.json' with {type:'json'}

export function legacyTarget(pathname){
  if(!/^\/(?:tags|categories|archives|page)(?:\/|$)/.test(pathname))return null
  if(pathname.length>2048||/%(?:2f|5c|00)/i.test(pathname))return null
  let path
  try{path=decodeURIComponent(pathname.slice(1)).replace(/\/(?:index\.html)?$/,'')}
  catch{return null}
  // The old theme sometimes resolved a scheme-less canonical relative to itself.
  const parts=path.split('/www.strivezs.com/')
  if(parts.length===2&&parts[0]===parts[1])path=parts[0]
  if(!Object.hasOwn(pages,path))return null
  if(['categories','tags','archives'].includes(path))return '/archive.html'
  const ids=pages[path]
  if(ids.length===1)return '/'+catalog['t:'+ids[0]][0]
  if(/^(archives|page)\//.test(path))return '/archive.html#note-'+ids[0]
  return '/archive.html#'+path.split('/').map(encodeURIComponent).join('/')
}

// Only the three confirmed duplicates have dedicated edge routes. The rest
// of the static archive stays independent of Worker availability and quota.
const notes=['ac4902be35bed3bf','b71db8f98c021d55','2b37da220d9dcbb1'].map(id=>'/'+catalog['t:'+id][0])
const bySlug=new Map(notes.map(path=>[decodeURIComponent(path),path]))
export function noteTarget(path){
  if(!path.startsWith('/20')||path.length>2048||/%2f|%5c/i.test(path))return null
  try{
    const slug=decodeURIComponent(path).replace(/\/index\.html$/,'/').replace(/\/?$/,'/')
    return bySlug.get(slug)||null
  }catch{return null}
}

const root='https://strivezs.com'
const aliases=['http://strivezs.com','http://www.strivezs.com','https://www.strivezs.com']
export function canonicalResponse(url,method){
  const alias=aliases.includes(url.origin)
  if(!alias&&url.origin!==root)return null
  const path=url.pathname
  const index=path==='/index.html'||path==='/en/index.html'
  const old=/^\/(?:tags|categories|archives|page)(?:\/|$)/.test(path)
  const note=noteTarget(path)
  const academic=path==='/research.html'
  if(!academic&&!alias&&!index&&!old&&(!note||note===path))return null
  if(method!=='GET'&&method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
  // Browsers inherit #p-… when Location has no fragment. Do not forward the old query.
  if(academic)return new Response(null,{status:301,headers:{
    Location:'https://research.strivezs.com/','Cache-Control':'public, max-age=600'}})
  // Old filters no longer apply. Do not propagate them to canonical articles.
  const target=old?legacyTarget(path):(index?path.slice(0,-'index.html'.length):note||path)+url.search
  if(!target)return new Response(method==='HEAD'?null:'找不到该页面。',{status:404,headers:{
    'Content-Type':'text/plain; charset=utf-8','X-Robots-Tag':'noindex','Cache-Control':'public, max-age=300'}})
  return new Response(null,{status:301,headers:{Location:root+target,'Cache-Control':'public, max-age=600'}})
}
