'use strict'
let periodQuery='days=14',dashRequest=0
async function dashboard(page){
 const request=++dashRequest,token=epoch
 const fresh=()=>request===dashRequest&&token===epoch&&currentPage===page
 const loading=element('p','正在读取…')
 view.replaceChildren(loading)
 const stats=page==='analytics'
 try{
  const r=await fetch(stats?'/api/analytics?'+periodQuery:'/api/operations',{cache:'no-store',redirect:'error'})
  if(!fresh())return
  if(r.status===403)return expired()
  if(!r.ok)throw Error()
  const data=await r.json()
  if(!fresh())return
  view.replaceChildren()
  if(stats)drawAnalytics(data)
  else drawOperations(data)
 }catch{
  if(fresh())view.replaceChildren(element('p','暂时无法读取，请稍后重试。','warn'),button('重试',()=>dashboard(page)))
 }
}
function dashTabs(items,active,select){
 const group=element('div','','dash-tabs')
 for(const [k,label] of items){
  const tab=button(label,()=>{
   for(const item of group.children)item.setAttribute('aria-pressed',String(item===tab))
   select(k)
  })
  tab.setAttribute('aria-pressed',String(k===active))
  group.append(tab)
 }
 return group
}
function dashHeader(parent,heading,control){
 const bar=element('div','','dash-head')
 bar.append(heading,control);parent.append(bar)
}
function dashLink(name,page){
 const a=element('a',name);a.href='#'+page;return a
}
function selectPeriod(data){
 const {first,last,today,preset}=data
 const action=button('导出 CSV',()=>confirmOperation('导出 CSV',first+' 至 '+last+' 的日、月、年趋势、对比基期、地区、来源和全部公开文章排行。',async password=>{
  const response=await fetch('/api/analytics?'+new URLSearchParams({days:'custom',from:first,to:last}),{
   method:'POST',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Admin-Operation':'1'},
   body:JSON.stringify({action:'export-analytics',password})
  })
  if(!response.ok)throw Error((await response.json()).error||'导出失败，请检查登录状态。')
  download('traffic-'+first+'-'+last+'.csv',await response.blob())
 }))
 const choices=[['7','7 天'],['14','14 天'],['30','30 天'],['90','90 天'],['month','本月'],['previousMonth','上月'],['year','今年'],['previousYear','去年'],['all','全部'],['custom','自定义']]
 const inputs=element('form','','dash-calendar')
 const dateField=(name,v)=>{
  const input=element('input')
  input.type='date';input.required=true;input.min='2000-01-01';input.max=today;input.value=v
  input.setAttribute('aria-label',name);return input
 }
 const from=dateField('开始日期',first),to=dateField('结束日期',last)
 const submit=element('button','查询','primary');submit.type='submit'
 inputs.append(from,element('span','至'),to,submit)
 from.oninput=to.oninput=()=>to.setCustomValidity('')
 inputs.onsubmit=e=>{
  e.preventDefault()
  if(from.value>to.value){to.setCustomValidity('结束日期不能早于开始日期');to.reportValidity();return}
  periodQuery=new URLSearchParams({days:'custom',from:from.value,to:to.value}).toString()
  dashboard('analytics')
 }
 const tabs=dashTabs(choices,preset,key=>{
  inputs.hidden=key!=='custom'
  if(!inputs.hidden){from.focus();return}
  if(key!==preset){periodQuery='days='+key;dashboard('analytics')}
 })
 tabs.classList.add('dash-periods')
 dashHeader(view,tabs,action)
 inputs.hidden=preset!=='custom'
 view.append(inputs)
 const coverage=data.daily.length
 const info=element('div','','dash-coverage')
 info.append(element('b',first+' 至 '+last),element('span','有记录 '+coverage+' / '+data.days+' 天'+(last===today?' · 今日统计中':'')))
 view.append(info)
 if(data.earliest&&first<data.earliest)view.append(element('p','全站最早记录为 '+data.earliest+'，此前的日期没有统计数据。','dash-help'))
}
function compareTraffic(data,pv,uv){
 const strip=element('div','','dash-compare')
 const change=(current,base)=>{
  if(base===0||base==null)return '—'
  const delta=(current/base-1)*100
  return (delta>0?'+':'')+delta.toFixed(1)+'%'
 }
 for(const [label,ref] of [['环比',data.previous],['同比',data.yearAgo]]){
  const row=element('div')
  const complete=data.daily.length===data.days&&ref.recorded===ref.days
  row.append(element('b',label),element('small',ref.first+' 至 '+ref.last))
  const detail=complete?'浏览量 '+change(pv,ref.pv)+'　日均访客 '+change(uv,ref.uv):
   '数据不完整 · 基期记录 '+ref.recorded+' / '+ref.days+' 天'
  row.append(element('span',detail))
  strip.append(row)
 }
 view.append(strip)
}
function drawAnalytics(data){
 const {daily,articles,days,sources,countries}=data
 const sum=(items,key='pv')=>items.reduce((s,r)=>s+r[key],0)
 const counted=sum(sources),pv=sum(daily),uv=daily.length?sum(daily,'uv')/daily.length:null
 const grid=element('div','','metrics dash-kpi')
 selectPeriod(data)
 const peak=daily.reduce((best,r)=>!best||r.pv>best.pv?r:best,null)
 for(const [label,value,note] of [
  ['总浏览量',daily.length?pv:null,'全站累计浏览'],
  ['日均访客',uv==null?null:Math.round(uv),'按有记录的 '+daily.length+' 天计算'],
  ['单日最高浏览',peak?.pv,peak?.day||'等待记录'],
  ['上榜文章浏览',articles.length?sum(articles):null,articles.length+' 篇公开文章']]){
  const k=element('section')
  k.append(element('small',label),element('strong',value?.toLocaleString()??'—'),element('small',note))
  grid.append(k)
 }
 view.append(grid)
 const activity=data.activity||[],reads=sum(activity,'reads')
 const summary=panel('阅读质量')
 const stats=element('div','','metrics dash-kpi reading-kpi')
 for(const [label,value,unit] of [
   ['栏目浏览',sum(activity,'ai')+' / '+sum(activity,'finance'),'AI / 金融，独立计数'],
   ['详情页浏览',data.detailViews??'—','简报、笔记及原创文章'],
   ['有效阅读',reads,'每篇每小时按网络去重'],
   ['到达文末',reads?Math.round(sum(activity,'finishes')*100/reads)+'%':'—','到达正文 90% 的有效阅读'],
   ['平均阅读时长',reads?Math.round(sum(activity,'seconds')/reads)+' 秒':'—','仅前台时间，最多 30 分钟'],
   ['回访阅读占比',reads?Math.round(sum(activity,'returns')*100/reads)+'%':'—','此前日期在本机读过文章']
 ]){
   const item=element('section')
   item.append(element('small',label),element('strong',activity.length?String(value):'—'),element('small',unit))
   stats.append(item)
 }
 summary.append(stats,element('p',(activity.length?'首条记录 '+activity[0].day+'。':'等待新版页面上报。')+'详情页前台满 10 秒记录一次，离开时补充时长与进度。每日 UTC 前 4500 次获准访问可参与阅读统计。旧数据可能将栏目访问计入当期日报。回访按浏览器本地标记估算。','dash-help'))
 if(data.detailViews>=20&&!reads&&activity.length)summary.append(element('p','已有详情浏览，尚无有效阅读。请核对前台停留时长、隐私设置和统计回执。仅凭来源缺失无法判断是否为爬虫。','warn'))
 if(reads>0&&reads<20)summary.append(element('p','样本较少，建议积累至少 20 次有效阅读后再比较阅读质量。','dash-help'))
 const spikes=data.spikes||[]
 if(spikes.length){
   summary.append(element('p','流量异常 · 与所选范围内前 7 天的中位数比较，至少 3 天有记录、当日达到 100 次且不低于中位数的 3 倍。仅提示核查，保留原始计数。','dash-help'))
   for(const row of spikes.slice(-8))summary.append(element('p',row.day+'　'+row.pv+' 次浏览 · 基准 '+row.median+' 次','warn'))
 }
 if(data.sampled)view.append(element('p','部分时段已降采样或暂停统计，浏览量和访客数可能偏低。','warn'))
 if(daily.length)compareTraffic(data,pv,uv)
 const chart=panel('访问趋势')
 if(daily.length){
  const plot=element('div')
  const initial=days>730?'year':days>90?'month':'day'
  const tabs=dashTabs([['day','按日'],['month','按月'],['year','按年']],initial,level=>render(level))
  dashHeader(chart,chart.firstChild,tabs)
  chart.append(plot)
  function render(level){
   plot.replaceChildren()
   drawTrend(plot,data,level)
  }
  render(initial)
  const help=element('details','','dash-help')
  help.append(element('summary','统计和对比口径'),element('p','按北京时间统计。环比取前一个等长时段，完整自然月或年按相同月数回溯。同比取上一年同期。含今天的时段仍在累计。缺少记录时不计算增幅，基数为零时显示横线。仅近 30 天可核实采样提示。'))
  chart.append(help)
 }else chart.append(element('p','所选日期没有浏览记录，可切换到全部查看历史数据。'))
 const columns=element('div','','dash-split');view.append(columns)
 const ranking=panel('热门文章',columns)
 const controls=element('div','','dash-filters')
 const category=optionList([['','全部内容'],['ai','AI 前沿'],['finance','金融观察'],['note','原创文章'],['tech','技术笔记']],'')
 const lang=optionList([['','全部语言'],['zh','中文'],['en','英文']],'')
 category.setAttribute('aria-label','内容分类');lang.setAttribute('aria-label','文章语言')
 controls.append(category,lang)
 const rows=element('div','','dash-rows')
 ranking.append(controls,rows)
 let limit=8
 function render(){
  const list=articles.filter(r=>(!category.value||r.kind===category.value)&&(!lang.value||r.lang===lang.value))
  rows.replaceChildren()
  for(const [i,r] of list.slice(0,limit).entries()){
   const a=element('a','','dash-rank')
   a.href=(location.hostname==='127.0.0.1'?'/site/':root)+r.path
   a.target='_blank';a.rel='noopener noreferrer'
   const desc=element('div')
   desc.append(element('b',r.title),element('small',({note:'原创文章',tech:'技术笔记',ai:'AI 前沿',finance:'金融观察'})[r.kind]+' · '+(r.lang==='zh'?'中文':'English')))
   a.append(element('span',String(i+1).padStart(2,'0')),desc,element('b',r.pv.toLocaleString()))
   rows.append(a)
  }
  if(!list.length)rows.append(element('p','暂无符合条件的文章浏览记录。'))
  if(limit<list.length)rows.append(button('再看 '+Math.min(list.length-limit,8)+' 篇',()=>{limit+=8;render()}))
 }
 category.onchange=lang.onchange=()=>{limit=8;render()};render()
 ranking.append(element('p','按文章详情页浏览量排序。仅展示仍公开的文章和已归档简报，中英文分开计数。','dash-help'))
 const labels={direct:'直接或未知',internal:'站内跳转',search:'搜索引擎',social:'社交平台',github:'GitHub',ai:'AI 助手',other:'其他外链'}
 const box=panel('访问来源',columns)
 for(const r of sources){
  const item=element('div','','dash-source'),progress=element('progress')
  progress.max=counted;progress.value=r.pv;progress.setAttribute('aria-label',labels[r.source])
  dashHeader(item,element('span',labels[r.source]),element('b',r.pv.toLocaleString()+' · '+(100*r.pv/counted).toFixed(1)+'%'))
  item.append(progress);box.append(item)
 }
 if(!counted)box.append(element('p','本期暂无来源数据。'))
 box.append(element('p','已分类 '+counted.toLocaleString()+' / '+pv.toLocaleString()+' 次浏览。按每次浏览的上一页归类。来源被隐藏时计入直接或未知。旧版页面没有分类数据。','dash-help'))
 const regions=panel('国家和地区 · 浏览量')
 const regionNames=new Intl.DisplayNames(['zh-CN'],{type:'region'})
 let expanded=false
 const list=element('div')
 const more=button('展开全部',()=>{expanded=!expanded;show()})
 function show(){
  list.replaceChildren()
  const rows=expanded?countries:countries.slice(0,6)
  bars(list,rows.map(r=>[r.country==='XX'?'未知':regionNames.of(r.country),r.pv]))
  more.textContent=expanded?'收起':'展开全部 '+countries.length+' 个地区'
 }
 show();regions.append(list)
 if(countries.length>6)regions.append(more)
}
function drawTrend(box,{first,days,daily},level){
 const width={day:10,month:7,year:4}[level]
 const dates=new Map(daily.map(r=>[r.day,r])),groups=new Map()
 const start=Date.parse(first)
 for(let i=0;i<days;i++){
  const date=new Date(start+86400000*i).toISOString().slice(0,10)
  const key=date.slice(0,width),row=dates.get(date)
  const group=groups.get(key)||{day:key,count:0,days:0,total:0}
  group.days++
  if(row){
   group.pv=(group.pv||0)+row.pv
   group.total+=row.uv;group.count++
   group.uv=Math.round(group.total/group.count)
  }
  groups.set(key,group)
 }
 const series=[...groups.values()]
 const length=series.length
 const split=level!=='day'
 const wrap=element('div','','dash-plot'+(split?' split':''))
 const legend=element('div','','dash-legend')
 const title=element('b'),pv=element('span'),uv=element('span')
 legend.append(title,pv,uv)
 const xaxis=element('div','','dash-dates')
 const svg=(tag,props)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v] of Object.entries(props))el.setAttribute(k,v)
  return el
 }
 const x=i=>length===1?500:1000*i/(length-1)
 const divisions=Math.max(1,Math.min(length-1,split?3:4))
 if(length===1)xaxis.classList.add('single')
 for(let i=0;i<=(length===1?0:divisions);i++){
  const label=series[Math.round(i*(length-1)/divisions)].day
  xaxis.append(element('span',level==='day'?label.slice(5).replace('-','/'):label))
 }
 const color=k=>k==='pv'?'var(--accent)':'var(--blue)'
 function track(keys){
  const layer=element('div','','dash-track '+keys[0])
  const plot=svg('svg',{viewBox:'0 0 1000 200',preserveAspectRatio:'none','aria-hidden':'true'})
  const yaxis=element('div','','dash-axis')
  const max=Math.max(...series.map(r=>r[keys[0]]||0))
  const unit=10**Math.floor(Math.log10(max||1)),lines=split?2:4
  const step=Math.max(1,Math.ceil(Math.ceil(max*10/(unit*lines))*unit/10))
  const y=v=>200-200*v/(step*lines)
  for(let i=0;i<=lines;i++){
   const n=step*(lines-i)
   yaxis.append(element('span',Math.round(n).toLocaleString()))
   plot.append(svg('path',{d:'M0 '+y(n)+'h1000',stroke:'var(--line)','stroke-dasharray':'5 5'}))
  }
  for(const key of keys){
   let d=''
   for(const [i,r] of series.entries()){
    if(r[key]==null)continue
    const start=series[i-1]?.[key]==null
    d+=(start?'M':'L')+x(i)+' '+y(r[key])+' '
    if(start&&series[i+1]?.[key]==null)plot.append(svg('circle',{cx:x(i),cy:y(r[key]),r:5,fill:color(key)}))
   }
   plot.append(svg('path',{d,fill:'none',stroke:color(key),'stroke-width':2.5,'vector-effect':'non-scaling-stroke','stroke-linejoin':'round'}))
  }
  const cursor=svg('g',{});plot.append(cursor)
  layer.append(yaxis,plot);wrap.append(layer)
  return (i,r)=>{
   cursor.replaceChildren(svg('path',{d:'M'+x(i)+' 0v200',stroke:'var(--mut)','stroke-dasharray':'4 4'}))
   if(r.pv!=null)for(const k of keys)cursor.append(svg('circle',{cx:x(i),cy:y(r[k]),r:split?7:5,fill:color(k),stroke:'var(--card)','stroke-width':2}))
  }
 }
 const tracks=split?[track(['pv']),track(['uv'])]:[track(['pv','uv'])]
 const slider=element('input');slider.type='range';slider.min=0;slider.max=length-1;slider.value=length-1
 slider.setAttribute('aria-label','查看趋势数据，使用左右方向键切换')
 function focus(i){
  const r=series[i]
  title.textContent=r.day;pv.textContent='浏览 '+(r.pv?.toLocaleString()??'—');uv.textContent=(level==='day'?'访客 ':'日均访客 ')+(r.uv?.toLocaleString()??'—')+(level==='day'?'':' · '+r.count+'/'+r.days+' 天')
  for(const draw of tracks)draw(i,r)
  slider.value=i;slider.setAttribute('aria-valuetext',[title,pv,uv].map(el=>el.textContent).join('，'))
 }
 slider.oninput=()=>focus(Number(slider.value))
 slider.onpointermove=e=>{
  const b=slider.getBoundingClientRect()
  focus(Math.max(0,Math.min(length-1,Math.round((e.clientX-b.left)/b.width*(length-1)))))
 }
 focus(series.map(r=>r.pv!=null).lastIndexOf(true))
 wrap.append(slider,xaxis)
 box.append(legend,wrap,element('p',split?'上图为浏览总量，下图为日均访客。仅统计所选日期内有记录的天数。':'北京时间 · 访客按网络地址每日去重估算。曲线断开表示当日无记录。','dash-help'))
}
function drawOperations({content,pending,audit,checks}){
 const h=state.health,img=state.images
 const shortcuts=element('div','','dash-shortcuts')
 for(const [label,num,description,key] of [
  ['待发布',content.drafts+content.changes,content.drafts+' 篇草稿 · '+content.changes+' 篇有修改','articles'],
  ['已发布',content.published,'查看原创文章','articles'],
  ['友链待审',pending,state.links.length+' 条已展示','friends'],
  ['简报归档',state.total,h?.missing==null?'尚未对账':h.missing+' 期待补录','briefs']]){
   const a=dashLink('',key)
   a.append(element('small',label+'  ↗'),element('strong',num),element('small',description))
   shortcuts.append(a)
 }
 view.append(shortcuts)
 const tools=element('div','','dash-actions')
 for(const [name,key] of [['＋ 写文章','write'],['图片管理','media'],['调整信息源','sources'],['模型监控','models'],['数据库容量','storage'],['备份内容','backup']])tools.append(dashLink(name,key))
 view.append(tools)
 const panelTasks=panel('自动任务')
 const stale=!h||Date.now()-h.stamp>2*3600000
 if(stale)panelTasks.append(element('p',h?'最近巡检已超过两小时，以下为上次记录。':'等待首次巡检，任务结果暂未核实。','warn'))
 for(const message of h?.errors||[])panelTasks.append(element('p',message,'warn'))
 const row=(name,plan,status,detail,page,level='')=>{
  const r=element('div','','dash-task')
  const label=element('div'),meta=element('div')
  label.append(element('b',name),element('small',plan))
  meta.append(element('span',status,'dash-pill '+level),element('small',detail))
  const dest=dashLink('查看 →',page)
  dest.setAttribute('aria-label','查看'+name)
  r.append(label,meta,dest)
  panelTasks.append(r)
  return meta
 }
 const job=(name,plan,run,key,extra='')=>{
  const success=run?.status==='success'
  const failed=['failure','timed_out','startup_failure','action_required'].includes(run?.status)
  const status=success?'成功':failed?'失败':run?.status==='cancelled'?'已取消':run?.status==='skipped'?'已跳过':'未核实'
  const meta=row(name,plan,status,(run?.at?date(run.at):'暂无任务记录')+extra,key,failed?'bad':success?'good':'')
  if(Number.isSafeInteger(run?.id)){
   const project=key==='scholar'?'research':'zs670980918.github.io'
   meta.lastChild.append(' · ',link('任务日志','https://github.com/StriveZs/'+project+'/actions/runs/'+run.id))
  }
 }
 job('主站采集与发布','每小时第 08 分',h?.workflow,'briefs',h?.job?.source==='pages'?' · 页面更新于 '+date(h.job.at):'')
 job('出刊补检','奇数小时第 39 分 · 按需补跑',h?.catchup,'briefs')
 row('简报归档','每小时第 48 分',h?.missing==null?'未核实':h.missing?'待补录 '+h.missing+' 期':'已对齐','目录核对于 '+date(h?.stamp),'briefs',h?.missing==null?'':h.missing?'bad':'good')
 row('站点巡检','每小时第 17 分',stale?'未核实':h.errors.length?'需关注':'正常',date(h?.stamp),'system',stale?'':h.errors.length?'bad':'good')
 row('图床核对','每 15 分钟',!img?'未核实':img.alerts.length?'需关注':'正常',date(img?.checked),'media',!img?'':img.alerts.length?'bad':'good')
 job('学术引用同步','月底更新',h?.research,'scholar',h?.scholar?.date?' · 快照 '+h.scholar.date:'')
 panelTasks.append(element('p','时间按北京时间显示。GitHub 仅显示最近一次已结束的任务。补检成功可能无需发布，归档状态取自最近一次目录核对。','dash-help'))
 const log=panel('运行记录')
 const events=[
  ...checks.map(r=>({stamp:r.stamp,kind:'check',bad:r.issues.length>0,
   message:(r.issues.join('、')||'站点巡检正常')+(r.alerted?' · 已提交通知':'')})),
  ...audit.map(r=>({stamp:r.stamp,kind:'admin',message:({
    'export-analytics':'导出访问统计','password-change':'更新操作密码',draft:'保存草稿','publish-note':'发布文章',restore:'恢复文稿',trash:'移入回收站',
    unpublish:'下架文章',sources:'更新信息源','image-upload':'上传图片','image-delete':'删除图片','image-edit':'修改图片资料',
    save:'保存友链',remove:'下架友链',approve:'通过友链',reject:'拒绝友链',sync:'补录简报',publish:'提交采集任务'
   })[r.action]||'管理操作'}))
 ].sort((a,b)=>b.stamp-a.stamp)
 let count=8,filter='all'
 const list=element('div')
 function show(){
  list.replaceChildren()
  const selected=events.filter(e=>filter==='all'||e.kind===filter||filter==='bad'&&e.bad)
  for(const r of selected.slice(0,count)){
   const item=element('div','','dash-event')
   item.append(element('small',date(r.stamp)),element('span',r.kind==='admin'?'管理':r.bad?'异常':'巡检','dash-pill '+(r.bad?'bad':'')),element('span',r.message))
   list.append(item)
  }
  if(!selected.length)list.append(element('p','本期没有匹配的记录。'))
  if(count<selected.length)list.append(button('加载更多',()=>{count+=12;show()}))
 }
 log.append(dashTabs([['all','全部'],['bad','异常'],['check','巡检'],['admin','管理操作']],'all',k=>{filter=k;count=8;show()}),list,
  element('p','近 30 天的每小时巡检及最近 200 次管理操作。仅显示操作类型，异常记录与告警邮件发送次数可能不同。','dash-help'))
 show()
}
