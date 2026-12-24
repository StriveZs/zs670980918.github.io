'use strict'
async function maintenancePage(page){
 const token=epoch
 const current=()=>token===epoch&&currentPage===page
 view.append(element('p','正在读取运行记录…'))
 try{
  const r=await fetch('/api/maintenance',{cache:'no-store',redirect:'error'})
  if(!current())return
  if(r.status===403)return expired()
  if(!r.ok)throw Error()
  const data=await r.json()
  if(!current())return
  view.replaceChildren()
  if(page==='models')modelPage(data.models)
  else storagePage(data)
 }catch{
  if(current())view.replaceChildren(element('p','未能读取运行数据，请检查连接或数据库配置。','warn'),button('重新加载',()=>maintenancePage(page)))
 }
}
function modelPage(data){
 const {stamp,providers,complete,enabled,events}=data
 const fresh=stamp&&Date.now()-stamp<12*3600000
 const banner=element('div','','ops-banner')
 banner.append(element('b',!enabled?'等待配置上报密钥':!stamp?'等待首次上报':!fresh?'上报已超过 12 小时':!complete?'最近一次任务未完成':'最近一次上报完成'),
  element('span',stamp?date(stamp)+' · 北京时间':'暂无数据'))
 view.append(banner)
 const columns=element('div','','ops-pair');view.append(columns)
 for(const [i,p] of providers.entries()){
  const box=panel(p.name,columns)
  const available=enabled&&fresh&&complete&&p.cached!=null&&p.configured
  const used=available?Math.max(p.cached,p.count):null
  const status=p.configured===false?'未配置平台密钥':!available?'等待有效记录':used>=p.limit?'已达本站上限':used>=p.limit*.8?'接近本站上限':'本站预算内'
  const label=element('span',status,'dash-pill '+(!available||used>=p.limit*.8?'bad':'good'))
  dashHeader(box,box.firstChild,label)
  const info=element('div','','ops-meter')
  info.append(element('strong',used==null?'—':used),element('span',' / '+p.limit+' 次 · 近 24 小时'))
  box.append(info)
  if(available){
   const meter=element('progress');meter.max=p.limit;meter.value=used;meter.setAttribute('aria-label',p.name+' 站内请求预算')
   box.append(meter)
  }
  line(box,'本站剩余请求',available?Math.max(p.limit-used,0)+' 次':'未核实')
  line(box,'通过内容校验',p.count?p.ok+' / '+p.count+' 次':'暂无请求记录')
  line(box,'平均响应时间',p.mean!=null?(p.mean/1000).toFixed(1)+' 秒':'—')
  box.append(link('查看平台用量',i?'https://openrouter.ai/activity':'https://aistudio.google.com/usage'))
 }
 view.append(element('p','按出刊缓存和已上报的请求数取较大值，失败也计数。上限由本站设置，平台实际免费余额须到各自控制台核实。缓存丢失或上报中断可能导致低估。','dash-help'))
 const attempts=panel('调用记录')
 const filter=optionList([['','所有平台'],['gemini','Gemini'],['openrouter','OpenRouter']],'')
 filter.setAttribute('aria-label','模型平台')
 let mode='all',max=10
 const tabs=dashTabs([['all','全部'],['bad','失败'],['ok','通过'],['fallback','规则兜底']],'all',k=>{mode=k;max=10;filter.disabled=k==='fallback';render()})
 dashHeader(attempts,tabs,filter)
 const list=element('div')
 attempts.append(list,element('p','近 30 天最近 200 条。近 24 小时记录到 '+data.fallback+' 期改用原文与规则导读。仅记录生成环节，最终出刊以运营中心为准。','dash-help'))
 function render(){
  const labels={accepted:'通过',http429:'请求受限',http503:'服务暂不可用',http403:'权限不足',http401:'认证失败',http402:'额度不足',network:'网络或超时',rejected:'格式或内容未通过',failure:'生成异常'}
  const items=events.filter(r=>{
   const kind=r.type==='fallback'?'fallback':r.result==='accepted'?'ok':'bad'
   if(mode!=='all'&&kind!==mode)return false
   if(!filter.disabled&&filter.value)return r.type==='call'&&(r.model.startsWith('gemini')?'gemini':'openrouter')===filter.value
   return true
  })
  list.replaceChildren()
  for(const r of items.slice(0,max)){
   const row=element('div','','ops-event')
   const [channel,period]=r.issue.split('-')
   const name=(channel==='ai'?'AI':'金融')+({daily:'日报',weekly:'周报',monthly:'月报'})[period]
   const title=element('div')
   title.append(element('b',name+' · '+r.issue.slice(-15,-5)),element('small',date(r.at*1000)))
   const info=element('div')
   const fallback=r.type==='fallback',ok=r.result==='accepted'
   const http=r.result?.startsWith('http')?r.result.slice(4)+' · ':''
   info.append(element('b',fallback?'保留原文':r.model),element('small',fallback?'本期未采用模型解读':(r.ms/1000).toFixed(1)+' 秒'+(ok?' · '+r.notes+' 条解读':'')))
   row.append(title,info,element('span',fallback?'规则兜底':http+(labels[r.result]||'请求失败'),'dash-pill '+(fallback?'':ok?'good':'bad')))
   list.append(row)
  }
  if(!items.length)list.append(element('p','没有匹配的调用记录。'))
  if(max<items.length)list.append(button('查看更多',()=>{max+=15;render()}))
 }
 filter.onchange=()=>{max=10;render()};render()
}
function storagePage(data){
 const {history,errors,limit}=data
 const size=n=>n==null?'未核实':(n/1e6).toFixed(2)+' MB'
 const newest=history[0]
 const stale=!newest||Date.now()-newest.stamp>2*3600000
 const banner=element('div','','ops-banner')
 banner.append(element('b',stale?'容量记录尚未更新':errors.length?'有事项需要关注':'最近巡检正常'),element('span',date(newest?.stamp)))
 view.append(banner)
 for(const error of errors)view.append(element('p',error,'warn'))
 const columns=element('div','','ops-pair');view.append(columns)
 for(const [key,title] of [['community','社区数据库'],['briefs','简报数据库']]){
  const box=panel(title,columns),value=newest?.[key]
  const meter=element('div','','ops-meter')
  meter.append(element('strong',size(value)),element('span',' / '+limit/1e6+' MB'))
  box.append(meter)
  if(value!=null){
   const p=element('progress');p.max=limit;p.value=value;p.setAttribute('aria-label',title+'容量')
   box.append(p)
  }
  line(box,'占本站保护线',value==null?'未核实':(100*value/limit).toFixed(2)+'%')
  const old=history.find(r=>Date.parse(newest.day)-Date.parse(r.day)===7*86400000)
  const diff=value!=null&&old?.[key]!=null?value-old[key]:null
  line(box,'近 7 天变化',diff==null?'记录不足':(diff>0?'+':'')+size(diff))
 }
 view.append(element('p','按数据库分别监控，达到保护线的 70%、85%、95% 时纳入邮件告警。只反映本站库大小，账户读写和存储额度以 Cloudflare 为准。','dash-help'))
 const box=panel('数据库恢复')
 box.append(element('p','Cloudflare D1 Time Travel 可按时间点恢复单个数据库。免费版保留最近 7 天的恢复记录，实际可用时间以 Cloudflare 为准。'))
 box.append(element('p','整库恢复会一并回退所选时间之后的更改，包括社区库中的管理设置。请在 Cloudflare 单独核对数据库和恢复时间。本站后台不执行整库回滚。','dash-help'))
 box.append(link('查看 D1 恢复说明 ↗','https://developers.cloudflare.com/d1/reference/time-travel/'))
 const manual=panel('单独备份')
 manual.append(element('p','长期保留请手动导出文稿、信息源或各月简报。图床原图需另行保存。'),dashLink('进入手动备份 →','backup'))
}
