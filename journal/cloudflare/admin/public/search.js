'use strict'
// CSV content stays in the tab. Never evaluate a cell or turn a query into a URL.
function parseSearchExport(raw){
 const sep=raw.split(/\r?\n/,1)[0].includes('\t')?'\t':','
 const lines=[]
 let row=[],cell='',quoted=false
 for(let i=0;i<raw.length;i++){
  const c=raw[i]
  if(c==='"'){
   if(quoted&&raw[i+1]==='"'){cell+='"';i++}
   else quoted=!quoted
  }else if(!quoted&&(c===sep||c==='\n')){
   row.push(cell.trim());cell=''
   if(c==='\n'){lines.push(row);row=[]}
  }else cell+=c
 }
 if(quoted)throw Error()
 row.push(cell.trim());lines.push(row)
 const names=lines.shift().map(c=>c.toLowerCase().replace(/^\ufeff/,''))
 const find=re=>names.findIndex(k=>re.test(k))
 const click=find(/^(?:total )?clicks$|点击次数|点击量|點擊次數/),impression=find(/^(?:total )?impressions$|展示次数|展示量|曝光|展现次数|展现量|呈现次数|顯示次數/)
 const position=find(/position|排名/),dimension=find(/query|queries|keyword|page|date|日期|关键字|关键词|查询|查詢|關鍵字|網頁|网页|页面|網址|url/)
 if(Math.min(click,impression,dimension)<0)throw Error()
 const number=v=>{
  if(!v||!/^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)$/.test(v))throw Error()
  const n=Number(v.replaceAll(',',''));if(!Number.isSafeInteger(n))throw Error()
  return n
 }
 const records=lines.filter(r=>r.some(Boolean)).map(r=>{
  if(!r[dimension])throw Error()
  const pos=Number(r[position])
  return {name:r[dimension],clicks:number(r[click]),views:number(r[impression]),pos:pos>0&&Number.isFinite(pos)?pos.toFixed(1):'—'}
 })
 if(!records.length)throw Error()
 return records
}
function searchImport(){
 const box=panel('分析站长报表')
 box.append(element('p','选择 Google 或 Bing 导出的 CSV。支持查询词、网页或日期报表。内容只在此页面处理，刷新即清除。','dash-help'))
 const input=element('input'),result=element('div')
 input.type='file';input.accept='.csv,.tsv,text/csv';input.setAttribute('aria-label','选择站长报表')
 box.append(input,result)
 input.onchange=async()=>{
  result.replaceChildren()
  const file=input.files[0]
  if(!file)return
  try{
   if(file.size>3000000)throw Error()
   const records=parseSearchExport(await file.text())
   if(file!==input.files[0])return
   const clicks=records.reduce((a,r)=>a+r.clicks,0),views=records.reduce((a,r)=>a+r.views,0)
   result.append(element('p',records.length+' 行合计 · '+clicks+' 点击 / '+views+' 展示 · 点击率 '+ratioSEO(clicks,views)+'。导出可能不含全部查询。'))
   const rows=element('div')
   function render(mode){
    rows.replaceChildren()
    const ranked=records.filter(r=>mode!=='zero'||(!r.clicks&&r.views)).sort((a,b)=>mode==='click'?b.clicks-a.clicks:b.views-a.views)
    for(const r of ranked.slice(0,15))line(rows,r.name,r.clicks+' 点击 · '+r.views+' 展示 · '+ratioSEO(r.clicks,r.views)+' · 平均排名 '+r.pos)
    if(!ranked.length)rows.append(element('p','没有符合条件的记录。'))
   }
   result.append(dashTabs([['all','展示最多'],['click','点击最多'],['zero','有展示但无点击']],'all',render),rows)
   render('all')
  }catch{result.textContent='请使用 3 MB 以内的 UTF-8 报表，包含查询词、页面或日期，以及点击和展示次数。'}
 }
}
function ratioSEO(a,b){return b?(100*a/b).toFixed(1)+'%':'—'}
function searchDetails(card,name,info){
 const missing=message=>element('p',message,'dash-help')
 const isGoogle=name==='Google'
 const body=element('div','','seo-list')
 const render=mode=>{
  body.replaceChildren()
  if(mode==='index'){
   if(isGoogle){
    if(info.submitted!=null)line(body,'已提交本站地图',info.submitted+' / 2')
    body.append(missing('Google 仅抽查下列网址，结果来自上次索引记录。'))
    for(const [path,label] of [['','首页'],['ai.html','AI 前沿'],['finance.html','金融前沿'],['archive.html','技术笔记']]){
     const check=info.checks.find(c=>c.path===path)
     line(body,label,check?[check.coverage||(check.verdict==='PASS'?'已编入索引':'状态未知'),check.different?'规范网址不同':'',check.lastCrawl].filter(Boolean).join(' · '):'未能查询')
    }
   }else if(info.crawl){
    line(body,'已编入索引',info.crawl.indexed)
    line(body,'抓取错误',info.crawl.errors)
    body.append(missing('Bing 抓取报告 · '+info.crawl.date+' · www.strivezs.com'))
   }else body.append(missing('没有可用的 Bing 抓取报告。'))
   return
  }
  const list=info[mode]
  if(!list?.length){
   body.append(missing(list?'平台还没有返回排名数据。':'榜单读取失败，其他数据仍可使用。'))
   return
  }
  const stamp=mode==='queries'?info.queryDate:info.pageDate
  body.append(missing((isGoogle?'近 28 天 · 网页搜索':'最新周报 · '+stamp)+' · 按点击次数排序'))
  for(const item of list){
   const row=element('div','','seo-item')
   const rank=item.position===null?'—':item.position.toFixed(1)
   row.append(element('b',item.name),element('small',item.clicks+' 点击 · '+item.impressions+' 展示 · '+ratioSEO(item.clicks,item.impressions)+' 点击率 · 平均排名 '+rank))
   body.append(row)
  }
 }
 card.append(dashTabs([['queries','关键词'],['pages','落地页'],['index','收录']], 'queries',render),body)
 render('queries')
}
function searchAlerts(monitor){
 const box=panel('搜索流量提醒')
 box.append(element('p','每日对比最近两周。前一周至少有 20 次点击或 100 次展示，相应指标连续两天较前周下降至少 50% 时发送邮件。同一平台 7 天内最多提醒一次。','dash-help'))
 if(!monitor){box.append(element('p','连接平台后，等待首次定时检查。','dash-help'));return}
 line(box,'上次检查（北京时间）',date(monitor.at))
 for(const name of ['Google','Bing']){
  const r=monitor[name]
  const status=({unconfigured:'未连接',error:'接口读取失败',empty:'平台尚无数据'})[r.status]
  line(box,name,status||(!r.drops?'未满连续 14 天':r.drops.length?'下降达到阈值':'未触发预警'))
  if(r.sent)line(box,name+' 最近提醒',date(r.sent))
 }
 if(monitor.mailFailed)box.append(element('p','上次提醒邮件未能发送。','warn'))
}
async function searchPage(){
 const active=epoch
 const current=()=>currentPage==='seo'&&epoch===active
 view.append(element('p','正在读取搜索数据…'))
 try{
  const res=await fetch('/api/search',{cache:'no-store',redirect:'error'})
  if(!current())return
  if(res.status===403)return expired()
  if(!res.ok)throw Error()
  const data=await res.json()
  if(!current())return
  view.replaceChildren()
  const {site,traffic}=data
  const total=traffic.reduce((s,r)=>s+r.total,0),search=traffic.reduce((s,r)=>s+r.search,0)
  const hero=element('div','','ops-banner')
  hero.append(element('b','搜索引擎带来的浏览 · 近 28 天'),element('span',traffic.length+' 天有来源记录 · 含今日'))
  view.append(hero)
  metrics(['搜索带来的浏览',total?search:'—'],['占已分类浏览',ratioSEO(search,total)],['已分类浏览',total||'—'],['站点地图内静态页',site?.pages??'—'])
  if(traffic.length){
   const chart=element('div','','seo-chart')
   const max=Math.max(1,...traffic.map(r=>r.search))
   for(const r of traffic){
    const bar=element('div');bar.title=r.day+' · '+r.search+' 次浏览'
    bar.setAttribute('aria-label',bar.title);bar.setAttribute('role','img')
    bar.style.height=(100*r.search/max)+'%';chart.append(bar)
   }
   const scale=element('div','','seo-scale')
   scale.append(element('small',traffic[0].day.slice(5)),element('small','每日搜索来源浏览量 · 最高 '+max),element('small',traffic.at(-1).day.slice(5)))
   view.append(chart,scale)
  }
  view.append(element('p','按上一页域名识别。缺失日期不补零，来源隐藏时可能低估。以下为平台自己的搜索数据，统计口径和日期不同。','dash-help'))
  const grids=element('div','','ops-pair')
  view.append(grids)
  for(const [name,info,url] of [
   ['Google',data.google,'https://search.google.com/search-console?resource_id=sc-domain%3Astrivezs.com'],
   ['Bing',data.bing,'https://www.bing.com/webmasters/home?siteUrl=https://www.strivezs.com/']]){
   const card=panel(name,grids)
   card.classList.add('seo-source')
   const connected=['ok','empty'].includes(info.status)
   const type=name==='Google'?'网页搜索':'全部搜索渠道'
   card.append(element('p',data.start+' 至 '+data.end+' · '+type,'dash-help'))
   if(info.status==='ok'){
    line(card,'展示次数',info.impressions)
    line(card,'搜索点击',info.clicks)
    line(card,'点击率',ratioSEO(info.clicks,info.impressions))
    line(card,'有数据的日期',info.days+' / 28 天')
   }else{
    const reason=({request:'请求未通过，请检查授权配置。',auth:'授权已失效。',permission:'权限不足，请核对资源权限和 API 启用状态。',property:'未找到已验证的站点资源。',quota:'达到平台请求上限，请稍后再试。'})[info.reason]
    const status=({unconfigured:'尚未连接平台 API，可在下方导入 CSV。',error:reason||'接口暂时不可用，请检查授权或稍后重试。',empty:'已连接，平台尚未返回这段时间的数据。'})[info.status]
    card.append(element('p',status,'dash-help'))
   }
   if(connected)searchDetails(card,name,info)
   card.append(link('打开 '+name+' 站长平台',url))
  }
  searchAlerts(data.monitor)
  searchImport()
  const health=panel('静态站点检查')
  if(site){
   line(health,'构建数据时间',site.checked+' · 北京时间')
   line(health,'中英文双向链接',site.paired+' 对')
   line(health,'简报标题唯一',site.issues+' 期 · '+site.dated+' 期已标注出刊时间')
   line(health,'英文简报有正文',site.englishIssues-site.headlines+' / '+site.englishIssues+' 期')
   line(health,'英文笔记与双语专题',site.guides+' 篇 · '+site.topics+' 个专题')
  }else health.append(element('p','暂未获取本次构建结果。'))
  line(health,'静态页面',link('sitemap.xml','https://strivezs.com/sitemap.xml'))
  line(health,'原创文章',link('sitemap-notes.xml','https://strivezs.com/sitemap-notes.xml'))
  health.append(element('p','页面数量来自构建检查。实际收录情况请到各平台查看。本站标准域名为 strivezs.com，Bing 当前关联 www 版本。','dash-help'))
 }catch{
  if(current())view.replaceChildren(element('p','搜索数据暂时无法读取。','warn'),button('重试',()=>{view.replaceChildren();searchPage()}))
 }
}
