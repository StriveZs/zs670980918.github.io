(function(){
 'use strict'
 const root=new URL('.',document.currentScript.src)
 const isEnglish=document.documentElement.lang==='en'
 const tr=(a,b)=>isEnglish?b:a
 const $=(selector,node=document)=>node.querySelector(selector)
 function make(tag,cls,text){
   const el=document.createElement(tag)
   if(cls)el.className=cls
   if(text)el.textContent=text
   return el
 }
 function button(label,fn){
   const b=make('button','share-action',label)
   b.type='button';b.onclick=fn
   return b
 }
 function load(file){
   return new Promise((ok,fail)=>{
     const script=make('script')
     script.src=new URL(file,root).href
     script.onload=ok;script.onerror=fail
     document.head.append(script)
   })
 }
 const rank=$('#most-read')
 if(rank){
   const list=$('.rank-rows',rank),status=$('.rank-status',rank)
   let current=0
   async function refresh(period){
     const request=++current
     for(const b of rank.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.window===period))
     list.setAttribute('aria-busy','true')
     status.textContent='正在更新榜单…'
     let rows=[],offline=false
     try{
       const r=await fetch('/api/community/popular?window='+period,{credentials:'omit',referrerPolicy:'no-referrer',signal:window.AbortSignal&&AbortSignal.timeout?AbortSignal.timeout(5500):undefined})
       if(!r.ok)throw Error()
       rows=(await r.json()).entries.filter(row=>typeof row.path==='string'&&new URL(row.path,root).origin===root.origin)
     }catch{offline=true}
     if(request!==current)return
     list.replaceChildren()
     list.setAttribute('aria-busy','false')
     status.textContent=rows.length?'每小时更新 · 按有效阅读排序，同一网络每篇每小时计一次':(offline?'榜单暂时不可用。':'这个时段的有效阅读还不够。')+'先看看近期简报。'
     if(!rows.length){
       for(const a of document.querySelectorAll('.feature[data-period-art]')){
         const path=a.getAttribute('href')
         if(!rows.some(r=>r.path===path))rows.push({path,title:$('p',a).textContent,label:$('h3',a).textContent,recent:true})
         if(rows.length===3)break
       }
     }
     rows.forEach((row,i)=>{
       const a=make('a');a.href=new URL(row.path,root).href
       a.append(make('em','',row.recent?'→':String(i+1).padStart(2,'0')),make('span','',row.title),make('small','',row.label))
       list.append(a)
     })
   }
   for(const b of rank.querySelectorAll('button'))b.onclick=()=>refresh(b.dataset.window)
   refresh('7d')
   return
 }
 const edition=$('.save-edition'),storyRoot=$('.issue-body,.en-copy')
 const prose=$('.note-reader article,.reader main article,article.essay')
 if(!edition&&!prose)return
 const path=edition?edition.dataset.path:new URL($('link[rel=canonical]').href).pathname.slice(1)
 const canonical=edition?'https://strivezs.com/'+path:$('link[rel=canonical]').href
 const kind=/(^|\/)finance-/.test(path)?'finance':edition?'ai':'research'
 const label=edition?edition.dataset.title:tr('研究手记','Field notes')
 const title=edition?edition.dataset.title:($('h1')||$('title')).textContent.trim()
 const intro=($('meta[name=description]')||{}).content||''
 const host=$('#szd')
 const node=storyRoot||prose
 if(!node||!host)return
 const box=make('section','read-more')
 if(storyRoot)storyRoot.append(box)
 else ($('.related',host)||prose.closest('.reading-layout')||prose).after(box)
 const groups=[
   /(?:大模型|语言模型|gpt|llm|claude|gemini|qwen|deepseek)/i,
   /(?:多模态|图文|视觉|vision|multimodal|图像|mvsnet|点云|3d)/i,
   /(?:ai 视频|视频生成|文生图|生成式|aigc|diffusion|video generation)/i,
   /(?:智能体|agent|工具调用|mcp\b)/i,/(?:央行|美联储|利率|国债|降息|逆回购)/,
   /(?:沪指|a 股|股市|创业板|上证|个股)/i,/(?:通胀|cpi|物价|ppi)/i,
   /(?:算力|gpu|芯片|显卡|cuda|带宽|内存|台积电)/i,/(?:神经网络|深度学习|训练|pytorch|tensor|learning)/i
 ]
 function keywords(s){
   const words=new Set(s.toLowerCase().match(/[a-z][a-z0-9+#-]{1,}/g)||[])
   for(const part of s.match(/[一-龥]+/g)||[])for(let i=1;i<part.length;i++)words.add(part.slice(i-1,i+1))
   for(const w of '人工 智能 发布 今日 日报 公司 技术 研究 观察 模型 一个 什么 如何 中国 报道 内容 the an and in to on with from of ai for that is how'.split(' '))words.delete(w)
   groups.forEach((p,i)=>{if(p.test(s))words.add('@'+i)})
   return words
 }
 async function related(){
   try{await load('reading-links.js')}catch{return}
   const storyTitles=Array.from(node.querySelectorAll('article[id] strong')).slice(0,4).map(x=>x.textContent)
   const query=keywords(storyTitles.length?storyTitles.join(' '):title+' '+intro.slice(0,150))
   const allHeadlines=new Set(Array.from(node.querySelectorAll('article[id] h4 strong,article[id] h2 strong')).map(x=>x.textContent.trim()))
   const existing=new Set(Array.from(document.querySelectorAll('.related a')).map(a=>a.href))
   const rows=window.readingLinks.slice()
   if(typeof publishedNotes==='function'&&!isEnglish){
     const notes=await publishedNotes().catch(()=>null)
     for(const r of notes||[])rows.push([r.url,r.title,r.category+' '+r.summary.slice(0,120),'原创',r.date])
   }
   const candidates=[]
   for(const [href,name,extra,category,date] of rows){
     const paper=category==='论文',link=new URL(href,root)
     if(!paper&&isEnglish!==href.startsWith('en/'))continue
     if(href.split('#')[0]===path||link.href===canonical||existing.has(link.href)||allHeadlines.has(name)||name===title)continue
     let score=0
     for(const word of keywords(name+' '+extra)){
       if(query.has(word))score+=word.startsWith('@')?5:word.length>3?4:1
     }
     if(score<2)continue
     candidates.push({score,link,name,category,date,paper})
   }
   candidates.sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date))
   const chosen=[],types=new Set(),pages=new Set(),names=new Set()
   for(const repeat of [false,true])for(const r of candidates){
     const key=r.link.pathname+r.link.search
     if(chosen.length===3||(!repeat&&types.has(r.category))||pages.has(key)||names.has(r.name))continue
     types.add(r.category);pages.add(key);names.add(r.name);chosen.push(r)
   }
   if(!chosen.length)return
   box.append(make('h2','',tr('接着读','Continue reading')))
   for(const r of chosen){
     const a=make('a');a.href=r.link.href
     if(r.paper){a.rel='noopener noreferrer';a.target='_blank'}
     const label=tr(r.category,({'专题':'Topic','笔记':'Notes','论文':'Paper','金融':'Finance'})[r.category]||r.category)
     a.append(make('small','',label),make('span','',r.name),make('em','',r.paper?'↗':'→'))
     box.append(a)
   }
 }
 if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){observer.disconnect();related()}},{rootMargin:'900px'})
   observer.observe(box)
 }else related()

 // The share URL uses the original source's stable anchor, never tracking parameters.
 function shareButton(headline,summary,url,story=false){
   return button(story?tr('分享','Share'):tr('分享海报','Share poster'),()=>openShare(headline,summary,url,story))
 }
 const lead=edition&&$('article[id] h4 strong,article[id] h2 strong',node)
 const summary=edition&&$('.standfirst,article[id] p',node)
 const mainShare=shareButton(lead?lead.textContent.trim():title,summary?summary.textContent.trim():intro,canonical)
 if(edition)$('.issue-meta,.en-tools').append(mainShare)
 else{
   const toolbar=make('div','poster-bar')
   toolbar.append(mainShare)
   const target=$('.essay-info,.note-reader>small,.reader main>h1')||prose
   if(target===prose)target.before(toolbar)
   else target.after(toolbar)
 }
 for(const item of node.querySelectorAll('article[id^="story-"]')){
   const anchor=$('.share-anchor',item)
   const headline=$('h4,h2',item).textContent.trim()
   const body=$('p',item)
   $('.byline,.en-links',item).append(shareButton(headline,body?body.textContent:item.dataset.source,canonical+'#'+(anchor||item).id,true))
 }
 let dialog,qrLoader
 function openShare(headline,summary,url,story){
   if(dialog)dialog.remove()
   dialog=make('dialog','poster-pop')
   dialog.setAttribute('aria-label',tr('分享文章','Share article'))
   const bar=make('div','poster-head')
   bar.append(make('strong','',tr('分享文章','Share article')),button(tr('关闭 ×','Close ×'),()=>dialog.close()))
   const modes=make('div','wx-modes')
   const qr=make('canvas','wx-article-qr')
   qr.width=qr.height=600
   qr.setAttribute('aria-label',tr('微信扫码读这篇文章','Scan in WeChat to read'))
   const note=make('small','wx-hint')
   const poster=button(tr('朋友圈海报','Poster'),()=>switchView(false))
   const scan=button(tr('微信扫码','WeChat QR'),()=>switchView(true))
   modes.append(poster,scan)
   const canvas=make('canvas')
   canvas.width=960;canvas.height=1280
   canvas.setAttribute('aria-label',headline)
   const field=make('input');field.readOnly=true;field.value=url;field.setAttribute('aria-label',tr('文章链接','Article URL'))
   const msg=make('small');msg.setAttribute('role','status')
   const copy=button(tr('复制链接','Copy link'),async()=>{
     try{await navigator.clipboard.writeText(url);msg.textContent=tr('链接已复制','Link copied')}
     catch{field.select();msg.textContent=tr('请复制选中的链接','Copy the selected URL')}
   })
   let scanning=false
   const save=button('',()=>{
     const current=scanning?qr:canvas
     current.toBlob(blob=>{
       if(!blob){msg.textContent=tr('未能导出图片','Could not export image');return}
       const a=make('a');a.href=URL.createObjectURL(blob);a.download='StriveZs-'+kind+(current===qr?'-qr':'-poster')+'.png'
       a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
     })
   })
   save.disabled=true
   const actions=make('div','poster-actions');actions.append(copy,save)
   function switchView(isQR){
     scanning=isQR
     canvas.hidden=isQR;qr.hidden=!isQR
     scan.setAttribute('aria-pressed',String(isQR));poster.setAttribute('aria-pressed',String(!isQR))
     note.textContent=isQR?tr('用微信扫一扫打开原文。关注公众号请用下方入口。','Scan to open this article. Use the link below to follow us.'):tr('保存图片后，可在微信朋友圈中分享。','Save this image to share on WeChat Moments.')
     save.textContent=isQR?tr('下载二维码','Save QR'):tr('下载海报','Save poster')
   }
   const follow=make('a','poster-follow',tr('关注微信公众号 →','Follow on WeChat →'))
   follow.href=new URL((isEnglish?'en/':'')+'subscribe.html',root).href
   switchView(false)
   dialog.append(bar,modes,canvas,qr,note,field,actions,msg,follow);host.append(dialog)
   if(dialog.showModal)dialog.showModal()
   else{dialog.setAttribute('open','');bar.lastChild.onclick=()=>dialog.remove()}
   dialog.onclick=e=>{if(e.target===dialog&&dialog.close){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}}
   const img=new Image()
   const fragment=story&&url.split('#')[1]
   const selected=fragment&&document.getElementById(fragment)
   const visual=selected?$('img[src*="article-images/"]',selected.closest('article')):edition&&$('article[id] img[src*="article-images/"]',node)
   const cover=new Promise(resolve=>{
     img.onload=()=>resolve(img);img.onerror=()=>resolve(null)
     const fallback=new URL('media/'+kind+'-900.jpg',root).href
     if(visual&&new URL(visual.src).origin===root.origin){
       img.onerror=()=>{img.onerror=()=>resolve(null);img.src=fallback}
       img.src=visual.src
     }else img.src=fallback
   })
   if(!qrLoader)qrLoader=load('qrcode.js').catch(e=>{qrLoader=null;throw e})
   Promise.all([cover,qrLoader]).then(([image])=>{
     render(canvas,image,headline,summary,url)
     drawCode(qr.getContext('2d'),url,0,0,600)
     save.disabled=false
   }).catch(()=>{canvas.hidden=qr.hidden=modes.hidden=note.hidden=true;msg.textContent=tr('海报生成失败，仍可复制链接。','Poster unavailable. You can still copy the link.')})
 }
 function render(canvas,image,headline,summary,url){
   const ctx=canvas.getContext('2d')
   const fill=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
   fill('#f6f4ec',0,0,960,1280);fill('#102443',0,0,960,390)
   if(image){
     const ratio=Math.max(960/image.width,390/image.height)
     ctx.save();ctx.beginPath();ctx.rect(0,0,960,390);ctx.clip()
     ctx.drawImage(image,(960-image.width*ratio)/2,(390-image.height*ratio)/2,image.width*ratio,image.height*ratio)
     ctx.restore();fill('rgba(9,23,45,.27)',0,0,960,390)
   }
   ctx.fillStyle='#fff';ctx.font='italic bold 60px Georgia,serif';ctx.fillText('StriveZs',62,94)
   ctx.font='600 24px monospace';ctx.fillText('FIELD NOTES    /    '+kind.toUpperCase(),65,340)
   fill('#de633e',64,440,60,6)
   ctx.fillStyle='#3a536d';ctx.font='bold 26px sans-serif';ctx.fillText(label,64,496,832)
   function block(text,y,lineHeight,limit){
     let line='',used=0
     const words=text.replace(/\s+/g,' ').trim().match(/[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*|./gu)||[]
     for(const ch of words){
       if(ctx.measureText(line+ch).width>822&&line&&!/^[。，、！：？）》]/.test(ch)){
         if(++used===limit){ctx.fillText(line.slice(0,-1)+'…',64,y,830);return y+lineHeight}
         ctx.fillText(line,64,y,830);line='';y+=lineHeight
       }
       if(line||ch!==' ')line+=ch
     }
     ctx.fillText(line,64,y,830);return y+lineHeight
   }
   ctx.fillStyle='#14293f';ctx.font='bold 52px "Songti SC",serif'
   const y=block(headline,578,71,4)
   ctx.fillStyle='#405269';ctx.font='32px sans-serif'
   block(summary.replace(headline,'').replace(/^[· ｜]+/,''),y+4,48,Math.max(2,Math.min(5,Math.floor((1015-y)/48))))
   fill('#c4cbcc',64,1000,832,2)
   ctx.fillStyle='#192f47';ctx.font='bold 38px Georgia';ctx.fillText('strivezs.com',64,1124)
   ctx.fillStyle='#536272';ctx.font='26px sans-serif';ctx.fillText(tr('扫码阅读全文  →','Scan to read  →'),64,1180)
   drawCode(ctx,url,644,1010,252)
 }
 function drawCode(ctx,url,x,y,space){
   const fill=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
   const code=window.qrcode(0,'M');code.addData(url);code.make()
   const size=code.getModuleCount(),scale=Math.floor(space/(size+8)),side=(size+8)*scale
   if(!scale)throw Error()
   const left=x+Math.floor((space-side)/2),top=y+Math.floor((space-side)/2)
   fill('#fff',left,top,side,side)
   for(let r=0;r<size;r++)for(let c=0;c<size;c++)if(code.isDark(r,c))fill('#0a2037',left+(c+4)*scale,top+(r+4)*scale,scale,scale)
 }
})()
