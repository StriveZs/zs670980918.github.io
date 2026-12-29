'use strict'
const $=s=>document.querySelector(s), view=$('#view'), notice=$('#notice'), modal=$('#editor')
let state,mode,editing,busy=false,currentPage='home'
const root='https://strivezs.com/',repo='https://github.com/StriveZs/zs670980918.github.io/actions/workflows/strivezs.yml'
const theme=localStorage.getItem('ops-theme')||'auto'
document.documentElement.dataset.theme=theme
$('#theme').onclick=()=>{
 const next=getComputedStyle(document.documentElement).colorScheme==='dark'?'light':'dark'
 document.documentElement.dataset.theme=next;localStorage.setItem('ops-theme',next)
}
function element(tag,content='',cls=''){
 const n=document.createElement(tag);n.className=cls;n.textContent=content;return n
}
function button(label,click,cls=''){
 const n=element('button',label,cls);n.onclick=click;return n
}
function link(label,url){
 const a=element('a',label+' ↗')
 if(url.startsWith('https://')){a.href=url;a.target='_blank';a.rel='noopener noreferrer'}
 return a
}
function panel(title,container=view){
 const n=element('section');n.append(element('h2',title));container.append(n);return n
}
function line(section,label,value){
 const row=element('div','','row');row.append(element('span',label),typeof value==='object'&&value?value:element('b',value??'—'));section.append(row)
}
function date(v){return v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'等待检查'}
function metrics(...pairs){
 const grid=element('div','','metrics')
 for(const [label,num] of pairs){
   const cell=element('section');cell.append(element('small',label),element('strong',num??'—'));grid.append(cell)
 }
 view.append(grid)
}
function bars(parent,rows){
 const max=Math.max(1,...rows.map(row=>row[1]))
 for(const [name,value] of rows){
  const r=element('div','','bar'),p=element('progress');p.max=max;p.value=value
  r.append(element('span',name),p,element('b',value));parent.append(r)
 }
 if(!rows.length)parent.append(element('p','还没有可展示的数据'))
}
function health(){
 const s=state.health
 const card=panel('监控摘要')
 if(!s){card.append(element('p','等待首次定时检查'));return}
 line(card,'上次检查',date(s.stamp))
 line(card,'主站 HTTPS',s.web?'正常':'异常')
 line(card,'学术站 HTTPS',s.academic?'正常':'异常')
 for(const error of s.errors)card.append(element('p',error,'warn'))
}
function overview(){
 const today=state.daily.find(r=>r.day===state.day)
 metrics(['今日浏览',today?.pv||0],['今日访客',today?.uv||0],['已归档简报',state.total],['等待审核',state.inbox.length])
 const actions=element('div','','dash-actions')
 for(const [key,label] of [['analytics','访问分析 · 来源与热门文章 →'],['operations','运营中心 · 任务与日志 →']]){
  const a=element('a',label);a.href='#'+key;actions.append(a)
 }
 view.append(actions)
 const chart=panel('近 14 天浏览趋势'),g=element('div','','trend')
 const data=Array.from({length:14},(_,i)=>{
   const day=new Date(Date.parse(state.day)-(13-i)*86400000).toISOString().slice(0,10)
   return state.daily.find(r=>r.day===day)||{day,pv:0,uv:0}
 })
 const max=Math.max(1,...data.map(r=>r.pv))
 for(const r of data){
  const col=element('div'),v=element('progress')
  v.value=r.pv;v.max=max;v.title=r.day+' · 浏览 '+r.pv+' · 访客 '+r.uv
  col.append(element('b',r.pv),v,element('small',r.day.slice(-2)));g.append(col)
 }
 chart.append(g,element('p','北京时间 · 柱高表示浏览量，访客按每日网络地址估算。'))
 const section=panel('近 30 天 · 地区浏览量')
 const names=new Intl.DisplayNames(['zh-CN'],{type:'region'})
 bars(section,state.countries.map(c=>[c.country==='XX'?'未知':names.of(c.country),c.pv]))
 health()
}
function security(){
 const guard=panel('接口防护')
 for(const [k,v] of [['访问记录','15 次 / 分钟'],['统计与友链查询','20 次 / 分钟'],['简报 API','20 次 / 分钟'],['申请提交','5 次 / 分钟'],['Turnstile',state.verification?'已启用':'待配置']])line(guard,k,v)
 const card=panel('近 24 小时 · 保护记录')
 const names={'bot':'机器人访问信号','read-limit':'查询限流','visit-limit':'访问记录限流','apply-limit':'表单限流','challenge':'验证未通过','sample':'采样或暂停'}
 card.append(element('p','相同事件每 10 分钟最多记一次。这里只显示主站接口观察到的信号，不包含全部 CDN 拦截。'))
 for(const r of state.events)line(card,date(r.slot*600000),names[r.reason]||r.reason)
 if(!state.events.length)card.append(element('p','暂未记录到异常事件'))
}
function edit(data={},cmd='save'){
 mode=cmd;editing=data.id||''
 for(const input of modal.querySelectorAll('input'))input.value=data[input.name]||''
 modal.showModal()
}
$('#cancel').onclick=()=>modal.close()
$('form').onsubmit=e=>{
 e.preventDefault()
 const req={action:mode,id:editing,...Object.fromEntries(new FormData(e.target))}
 submit(req,req.name,true)
}
function friends(){
 const pending=panel('待审核 · '+state.inbox.length)
 if(!state.inbox.length)pending.append(element('p','暂无新申请'))
 for(const a of state.inbox){
   const item=panel(a.payload.name,pending)
   item.append(element('p',a.payload.url),element('p',a.payload.bio),element('p',date(a.created)+' · 通知状态 '+a.state))
   item.append(button('审核并编辑',()=>edit({...a.payload,id:a.id},'approve'),'primary'),button('拒绝',()=>{
     submit({action:'reject',id:a.id},a.payload.name)
   }))
 }
 const active=panel('已展示的网站')
 active.append(button('＋ 新增友链',()=>edit(),'primary'))
 for(const p of state.links){
  const actions=element('div')
  actions.append(button('修改',()=>edit(p)),button('下架',()=>{submit({action:'remove',id:p.id},p.name)}))
  line(active,p.name,actions);active.append(link(p.url,p.url))
 }
}
function briefs(){
 const h=state.health,box=panel('归档与发布')
 box.append(button('生成公众号图文',()=>{location.hash='wechat'}))
 line(box,'历史总数',state.total+' 期');line(box,'待补录',h?.missing)
 line(box,'最近备份',date(h?.backup));line(box,'历史阅读',link('打开简报档案',root+'briefs.html'))
 box.append(button('补录已出刊简报',()=>submit({action:'sync'}),'primary'))
 if(state.dispatch)box.append(button('立即采集并发布',()=>{submit({action:'publish'})}))
 else box.append(link('在 GitHub 手动运行更新',repo))
}
function scholar(){
 const s=state.health?.scholar
 if(s)metrics(['总引用',s.citations],['h 指数',s.h],['i10 指数',s.i10],['论文数',s.papers])
 const paper=panel('学术主页')
 line(paper,'引用快照',s?.date);line(paper,'研究成果',link('论文与逐篇引用','https://research.strivezs.com/'))
 line(paper,'同步记录',link('查看 GitHub Actions','https://github.com/StriveZs/research/actions/workflows/scholar.yml'))
 if(s)bars(panel('年度引用'),Object.entries(s.years))
}
function system(){
 const h=state.health;health()
 const mediaPanel=panel('R2 图床与用量保护')
 if(state.images)renderBudget(mediaPanel,state.images)
 else mediaPanel.append(element('p','图床尚未启用或用量暂时不可用。'))
 mediaPanel.append(button('进入图片管理',()=>location.hash='media'))
 const box=panel('资源与发布')
 line(box,'今日访客统计预算',state.usage+' / '+state.budget)
 box.append(element('p','按 UTC 每日重置。此项是本站为访客统计预留的事件数，达到 85% 后降采样，95% 后停止。'))
 for(const [name,bytes] of [['社区数据库',state.dbBytes],['简报数据库',state.archiveBytes]])line(box,name,bytes?(bytes/1048576).toFixed(2)+' MiB':'暂无数据')
 line(box,'账户请求与读写额度',link('Cloudflare 控制台','https://dash.cloudflare.com/'))
 if(h?.job?.source==='pages'){
   line(box,'GitHub 任务','暂时无法读取')
   line(box,'简报目录发布时间',date(h.job.at))
 }else{
   line(box,'主站更新',h?.job?.status);line(box,'上次运行',date(h?.job?.at))
 }
 line(box,'学术站同步',h?.research?.status);line(box,'域名到期',h?.expires?.slice(0,10))
 line(box,'最近告警',h?.reported?date(h.reported):'暂无')
 const history=panel('近期管理操作')
 for(const event of state.history)line(history,date(event.stamp),event.action)
 if(!state.history.length)history.append(element('p','暂无操作记录'))
}
function draw(){
 if(!state)return
 const pages={...studioPages,home:overview,seo:()=>searchPage(),models:()=>maintenancePage('models'),storage:()=>maintenancePage('storage'),analytics:()=>dashboard("analytics"),operations:()=>dashboard("operations"),security,friends,briefs,wechat:wechatPage,scholar,system}
 const key=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'home'
 if(!leaveStudio()){
  history.replaceState(null,'','#'+currentPage)
  return
 }
 currentPage=key
 for(const a of document.querySelectorAll('nav a')){
   a.classList.toggle('active',a.hash==='#'+key)
   if(a.classList.contains('active'))$('h1').textContent=a.textContent
 }
 view.onpaste=null;view.textContent='';pages[key]()
}
function expired(){
 state=null
 view.textContent=''
 location.replace('/login')
}
$('#logout').onclick=async()=>{
 if(dirty&&!confirm('退出登录将丢失未保存的修改。仍要退出吗？'))return
 try{
  const r=await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Operation':'1'},body:'{}',redirect:'error'})
  if(!r.ok)throw Error()
  dirty=false;expired()
 }catch{notice.textContent='退出失败，请检查网络后重试。'}
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
async function reload(){
 try{
   const r=await fetch('/api/overview',{cache:'no-store',redirect:'error'})
   if(r.status===403){
    if(dirty){notice.textContent='登录已过期，未保存的内容仍在本页。请先导出文稿或记录修改，再重新登录。';return}
    return expired()
   }
   if(!r.ok)throw Error()
   state=await r.json();draw();notice.textContent='更新时间 '+date(Date.now())+' · 北京时间'
 }catch{notice.textContent='暂时无法读取。请检查网络和登录状态。'}
}
function submit(input,name,editingLink=false){
 if(busy)return
 const [label,description]={
  save:['发布友链',name+' · '+input.url],
  approve:['通过并发布友链',name+' · '+input.url],
  reject:['拒绝申请',name+' 将从待审核列表中移除。'],
  remove:['下架友链',name+' 将从友链页移除。'],
  sync:['补录简报','将已出刊的简报写入归档库。'],
  publish:['采集并发布','将立即触发一次主站采集和发布流程。']
 }[input.action]
 confirmOperation(label,description,async password=>{
  busy=true
  try{
   const r=await fetch('/api/action',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Admin-Operation':'1'},body:JSON.stringify({...input,password}),redirect:'error'})
   const result=await r.json()
   if(r.status===403&&result.error==='Forbidden')return expired()
   if(!r.ok)throw Error(result.error||'操作未确认，请检查资料并刷新后核对。')
   if(editingLink)modal.close()
   await reload()
   if(state)notice.textContent=input.action==='sync'?'新增归档 '+result.added+' 期':'操作已完成'
  }finally{busy=false}
 },{danger:['reject','remove'].includes(input.action)})
}
window.onhashchange=draw;$('#refresh').onclick=reload;reload()
