'use strict'

// Read only public editions. Nothing here authenticates to or posts to WeChat.
async function wechatPage(){
 const generation=epoch
 const active=()=>currentPage==='wechat'&&generation===epoch
 const local=['127.0.0.1','localhost'].includes(location.hostname)
 const imageRoot=local?'/':root
 const periods={daily:'日报',weekly:'周报',monthly:'月报'}
 const channels={ai:'AI',finance:'金融'}
 const valid=/^(ai|finance)-(daily|weekly|monthly)-(20\d\d-\d\d-\d\d)\.html$/
 const cache=new Map()
 async function read(file){
  if(cache.has(file))return cache.get(file)
  const res=await fetch('/api/wechat?file='+file,{cache:'no-store',redirect:'error'})
  if(res.status===403)expired()
  if(!res.ok)throw Error('unavailable')
  const data=await res.json()
  cache.set(file,data)
  return data
 }
 const top=panel('从已出刊简报生成公众号图文')
 top.append(element('p','选好内容后复制到微信公众号编辑器。复制不会提交草稿或群发，请在微信内核对排版、图片和来源。'))
 const filters=element('div','','wx-filters'),message=element('p','正在读取出刊目录…')
 message.setAttribute('role','status')
 top.append(filters,message)
 const workspace=element('div','','wx-layout')
 view.append(workspace)
 try{
  const [files,{account,photos,photoRefs={}}]=await Promise.all([read('index'),read('wechat')])
  if(!active())return
  const list=files.map(file=>valid.exec(file)).filter(Boolean)
  const period=optionList(Object.entries(periods),'daily')
  const group=optionList([['both','AI + 金融'],['ai','AI'],['finance','金融']],'both')
  const dateBox=element('select')
  for(const [label,control] of [['版面',group],['周期',period],['出刊日',dateBox]])field(filters,label,control)
  let revision=0
  function refresh(){
   const previous=dateBox.value
   const dates=[...new Set(list.filter(([,ch,p])=>p===period.value&&(group.value==='both'||ch===group.value)).map(m=>m[3]))]
    .filter(d=>group.value!=='both'||Object.keys(channels).every(k=>files.includes(k+'-'+period.value+'-'+d+'.html'))).sort().reverse()
   dateBox.replaceChildren(...dates.map(d=>new Option(d,d)))
   if(dates.includes(previous))dateBox.value=previous
   load()
  }
  async function load(){
   const id=++revision,day=dateBox.value
   workspace.replaceChildren()
   if(!day){message.textContent='该组合暂无完整的已出刊简报，请选择其他版面。';return}
   message.textContent='正在载入…'
   try{
    const data=await read(day.slice(0,7))
    if(!active()||id!==revision)return
    const keys=group.value==='both'?['ai','finance']:[group.value]
    const issues=keys.map(key=>data.find(e=>e.path===key+'-'+period.value+'-'+day+'.html'))
    if(issues.some(e=>!e?.stories?.length))throw Error()
    compose(issues,keys,day)
   }catch{if(id===revision)message.textContent='本期数据暂不可用，请刷新后重试。'}
  }
  group.onchange=period.onchange=refresh
  dateBox.onchange=load
  refresh()
  function compose(issues,keys,day){
   const labels=keys.map(key=>channels[key])
   const banner=labels.join(' 与 ')+periods[period.value]
   const titleBase=banner+'｜'+day
   const left=panel('选稿与排版',workspace),right=panel('手机阅读预览',workspace)
   const title=field(left,'图文标题',element('input'))
   title.maxLength=64
   const intro=field(left,'编者按（可选）',element('textarea'))
   intro.rows=3;intro.maxLength=360;intro.placeholder='可在这里补充本期导读'
   const controls=element('div','','wx-tools')
   const limit=optionList([['full','完整正文'],['short','精简版 · 首段']],'full')
   const pictures=element('input');pictures.type='checkbox';pictures.checked=true
   const include=element('label','配图');include.prepend(pictures)
   controls.append(limit,include)
   left.append(controls)
   // A comparison is publishable only with both underlying articles selected.
   const opinion=issues.find(e=>e.viewpoint)?.viewpoint
   let opinionBox,opinionText,opinionHint
   if(opinion){
    opinionBox=element('input');opinionBox.type='checkbox';opinionBox.checked=true
    const label=element('label','加入本站观察');label.prepend(opinionBox)
    controls.append(label)
    opinionText=field(left,'本站观察（可修改，仅本次排版有效）',element('textarea'))
    opinionText.rows=8;opinionText.maxLength=1200
    opinionText.value=[opinion.claim,opinion.reason,'如何验证 · '+opinion.test].join('\n')
    opinionHint=element('small');left.append(opinionHint)
   }
   const rows=[],seen=new Set()
   for(const [i,issue] of issues.entries()){
    left.append(element('h3',labels[i]+periods[period.value]))
    let n=0,section=''
    const daily=issue.path.startsWith('ai-daily-')
    const order=['产品与功能','前沿研究','产业与社会','开源项目','社区观点']
    const signals=new Map((issue.signals||[]).map(s=>[s.url,s]))
    const group=url=>signals.get(url)?.section||issue.groups?.[url]||''
    const list=[...issue.stories,...Array.from(signals.values(),s=>['社区','二手线索',s.title,s.day,s.question||'',s.url,false])]
    if(daily)list.sort((a,b)=>order.indexOf(group(a[5]))-order.indexOf(group(b[5])))
    for(const story of list){
     const [,source,heading,,body,url]=story
     if(seen.has(url))continue
     seen.add(url)
     const signal=signals.get(url)
     if(section!==group(url)){section=group(url);left.append(element('h4',section))}
     const photo=photos[url]
     const hasImage=photo&&/^article-images\/[0-9a-f]{64}\.(?:jpg|png|webp|avif)$/.test(photo[0])
     const checkbox=element('input');checkbox.type='checkbox';checkbox.checked=daily||n++<3
     const basis=opinion?.refs.includes(url)
     if(basis)checkbox.checked=true
     const line=element('label','','wx-choice')
     const text=element('span',heading)
     text.append(element('small',source+(basis?' · 观察依据':'')+(hasImage?' · 配图':'')+(signal?' · 待核实':!body?' · 仅标题':'')))
     line.append(checkbox,text);left.append(line)
     rows.push({i,story,checkbox,section,signal,image:hasImage?photo:null})
    }
   }
   controls.append(button('全部选中',()=>{for(const r of rows)r.checkbox.checked=true;render()}),
    button('仅保留报道',()=>{for(const r of rows)r.checkbox.checked=!r.signal;render()}))
   const paper=element('article','','wx-paper'),tools=element('div','','wx-tools')
   const hint=element('p'),feedback=element('p')
   feedback.setAttribute('role','status')
   const more=keys.length>1?root+'briefs.html':root+issues[0].path
   const copyText=async value=>{
    try{await navigator.clipboard.writeText(value);feedback.textContent='已复制'}
    catch{feedback.textContent=value}
   }
   function markup(){
    const clone=paper.cloneNode(true)
    for(const img of clone.querySelectorAll('img'))img.src=new URL(img.getAttribute('src'),root).href
    return clone.outerHTML
   }
   const copy=button('复制公众号正文',async()=>{
    const html=markup(),text=paper.innerText
    try{
     await navigator.clipboard.write([new ClipboardItem({
       'text/html':new Blob([html],{type:'text/html'}),
       'text/plain':new Blob([text],{type:'text/plain'})})])
     feedback.textContent='正文已复制。请粘贴到公众号编辑器，检查图片是否转存成功。'
    }catch{
     const range=document.createRange()
     range.selectNodeContents(paper)
     const selection=getSelection();selection.removeAllRanges();selection.addRange(range)
     feedback.textContent='已选中正文，请按 ⌘C 或 Ctrl+C 复制。也可下载排版文件。'
    }
   },'primary')
   const save=button('下载 HTML',()=>download('StriveZs-'+day+'.html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+markup()))
   const titleButton=button('复制标题',()=>copyText(title.value.trim()||titleBase))
   tools.append(copy,titleButton,button('复制原文链接',()=>copyText(more)),save)
   const assets=element('div','','wx-assets')
   right.append(tools,hint,feedback,paper,assets)
   const append=(tag,text,css)=>{
    const n=element(tag,text)
    n.style.cssText=css
    paper.append(n);return n
   }
   const photo=(path,desc)=>{
    const img=append('img','','display:block;max-width:100%;height:auto;margin:18px auto 6px')
    img.src=imageRoot+path;img.alt=desc;img.referrerPolicy='no-referrer'
    img.onerror=()=>{if(paper.contains(img)){img.remove();feedback.textContent='部分图片暂时不可用，请核对后再复制。'}}
    assets.append(link(desc,root+path))
    return img
   }
   let lastTitle=''
   function render(){
    const selected=rows.filter(r=>r.checkbox.checked)
    const headline=selected[0]?.story[2]
    if(!title.value||title.value===lastTitle){
     lastTitle=title.value=headline?(banner+'｜'+headline).slice(0,64):titleBase
    }
    paper.replaceChildren();assets.replaceChildren(element('small','图片原件 · 若微信未自动转存，可打开后手动上传'))
    feedback.textContent=''
    copy.disabled=save.disabled=titleButton.disabled=!selected.length
    assets.hidden=!pictures.checked||!selected.length
    paper.hidden=!selected.length
    message.textContent='已选 '+selected.length+' / '+rows.length+' 条 · '+day+' · '+account.name
    const supported=opinion&&opinion.refs.every(url=>selected.some(r=>r.story[5]===url))
    const addView=supported&&opinionBox.checked&&opinionText.value.trim()
    if(opinion){
     opinionHint.textContent=supported?'两条依据已选。修改后请核对事实与观点。':'已隐藏观察，请同时选中标有「观察依据」的两条报道。'
     opinionBox.disabled=!supported
    }
    if(!selected.length){hint.textContent='至少选择一条报道。';return}
    paper.style.cssText='max-width:560px;margin:auto;background:#fff;padding:18px;color:#243544;line-height:1.85;font:16px/1.85 sans-serif;word-break:break-word'
    const muted='font-size:12px;color:#647585;line-height:1.7;margin:6px 0 16px'
    const body='margin:12px 0;color:#253548;font:16px/1.85 sans-serif;text-align:left'
    const accent='color:#0c7461;font-size:14px;font-weight:700;margin:18px 0 10px'
    append('p',account.name+'　/　'+day,accent)
    append('h2',banner,'font-size:26px;margin:0 0 12px;color:#102d3a;border-bottom:2px solid #127965;padding-bottom:12px')
    if(intro.value.trim())append('p',intro.value.trim(),body+';white-space:pre-wrap')
    if(addView){
     append('p','本站观察'+(opinion.ai?' · AI 辅助':''),accent)
     for(const [n,p] of addView.split('\n').filter(p=>p.trim()).entries()){
      append('p',p,n===0?'font:bold 20px/1.55 sans-serif;color:#102d3a':body)
     }
    }
    const used=new Set()
    let index=0,last=-1
    let chapter=''
    const ai=selected.filter(r=>!r.signal&&issues[r.i].path.startsWith('ai-daily-'))
    if(ai.length){
     append('p','今日摘要',accent)
     for(const row of ai.slice(0,5))append('p','· '+row.story[2],body)
    }
    for(const {story,i,image,section,signal} of selected){
     const [kind,source,headline,stamp,copy,url]=story
     if(last!==i){append('p',labels[i]+'　/　'+periods[period.value],accent);last=i}
     if(section&&section!==chapter){chapter=section;append('h2',section,'font:bold 21px/1.5 sans-serif;color:#0c7461;border-bottom:2px solid #0c7461;margin:26px 0 16px')}
     append('h3',String(++index).padStart(2,'0')+'　'+headline+(signal?'（待核实）':''),'margin:8px 0;font:bold 19px/1.55 sans-serif;color:#142b43')
     const dayFound=signal?.day||issues[i].via?.[url]
     const citation=append('a',source+(story[6]?' · 原文摘录':'')+(dayFound?' · 收录于 ':' · ')+stamp.slice(0,10),muted+';text-decoration:underline')
     if(/^https:\/\//i.test(url))citation.href=url
     const paragraphs=copy.split('\n').map(s=>s.trim()).filter(Boolean)
     for(const para of paragraphs.slice(0,limit.value==='short'?1:undefined))append('p',para,body)
     if(pictures.checked&&image&&!used.has(image[0])){
      used.add(image[0]);photo(image[0],image[1]||headline)
      const ref=photoRefs[image[0]]
      if(typeof ref==='string'&&/^https:\/\//i.test(ref)){
       append('a','图片来源 ↗',muted+';display:block;text-align:center').href=ref
      }else append('p',image[2]||source,muted+';text-align:center')
     }
    }
    append('p','延伸阅读',accent)
    for(const [i,e] of issues.entries()){
     if(!selected.some(s=>s.i===i))continue
     append('a',labels[i]+periods[period.value]+' · strivezs.com',muted+';display:block').href=root+e.path
    }
    if(issues.some(e=>e.generated))append('p','部分内容由 AI 辅助整理，请以原始报道为准。',muted)
    if(pictures.checked&&/^media\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(account.qr)){
     photo(account.qr,account.name+' 公众号二维码').style.width='156px'
     append('p','长按识别二维码，关注「'+account.name+'」',muted+';text-align:center')
    }
    hint.textContent=paper.textContent.length+' 字符 · '+used.size+' 张报道配图 · '+(keys.length===1?'原文链接指向本期简报':'合刊原文链接指向简报档案')
   }
   for(const control of [limit,pictures,...rows.map(r=>r.checkbox)])control.onchange=render
   if(opinion){opinionBox.onchange=render;opinionText.oninput=render}
   intro.oninput=render
   render()
  }
 }catch{if(active())message.textContent='无法读取简报档案，请刷新重试。'}
}
