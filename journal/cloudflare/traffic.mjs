import catalog from './reading-catalog.json' with {type:'json'}
import {closed} from './briefs/worker.mjs'

const sources=new Set(['direct','internal','search','social','github','ai','other'])
export function dimensions(raw,now){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
 if(!Object.keys(raw).length)return {} // cached clients
 if(Object.hasOwn(raw,'channel')){
  if(!sources.has(raw.source)||!['ai','finance'].includes(raw.channel)||Object.keys(raw).length!==2)return null
  return {source:raw.source,channel:raw.channel}
 }
 if(Object.keys(raw).some(k=>k!=='article'&&k!=='source')||!sources.has(raw.source))return null
 const {source,article=''}=raw
 if(typeof article!=='string')return null
 if(!article||Object.hasOwn(catalog,article)||/^m:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(article))return {source,article}
 const issue=article.match(/^([ze]):((?:ai|finance)-(?:daily|weekly|monthly)-(20\d\d-\d\d-\d\d))$/)
 // Ongoing editions are readable before the 21:00 cutoff. Accept only
 // current or past periods, then wait for D1 archival before listing them.
 if(issue&&issue[3]>='2026-09-21'&&closed(issue[2]+'.html',now+31*86400000)){
  const today=new Date(now+28800000).toISOString().slice(0,10)
  const end=Date.parse(issue[3])
  const start=issue[2].includes('-weekly-')?end-6*86400000:
   issue[2].includes('-monthly-')?Date.parse(issue[3].slice(0,8)+'01'):end
  if(start<=Date.parse(today))return {source,article}
 }
 return null
}
