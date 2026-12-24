(function(){
 'use strict'
 const base=new URL('.',document.currentScript?.src||document.baseURI)
 const en=document.documentElement.lang==='en'
 const libs={}
 function library(name,key){
  if(window[key])return Promise.resolve(window[key])
  if(!libs[name])libs[name]=new Promise(resolve=>{
   const s=document.createElement('script')
   s.onload=()=>resolve(window[key]);s.onerror=()=>resolve(null)
   s.src=new URL(name+'.min.js',base).href
   document.head.append(s)
  })
  return libs[name]
 }
 function node(tag,cls,text=''){
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n
 }
 function formula(tex,display){
  const n=node('span',display?'tex display':'tex',tex)
  n.dataset.formula=display?'block':'inline'
  return n
 }
 // Parse TeX before Markdown can consume backslashes, underscores or line breaks.
 function mathRules(md){
  const emit=(tex,display)=>formula(tex,display).outerHTML
  md.inline.ruler.before('escape','tex',(state,silent)=>{
   const start=state.pos,s=state.src
   const delimiter=s.startsWith('\\(',start)?'\\(':s.startsWith('\\[',start)?'\\[':s.startsWith('$$',start)?'$$':s[start]==='$'?'$':''
   if(!delimiter)return false
   const end=({'\\(':'\\)','\\[':'\\]'})[delimiter]||delimiter
   const from=start+delimiter.length
   if(delimiter==='$'&&/\s/.test(s[from]))return false
   let stop=s.indexOf(end,from)
   while(stop>0&&s[stop-1]==='\\')stop=s.indexOf(end,stop+end.length)
   if(stop<=from||stop+end.length>state.posMax||stop-from>5000)return false
   const text=s.slice(from,stop)
   if(delimiter==='$'&&(/\s$|\n/.test(text)||/\d/.test(s[stop+1])||/^\d[\d,.]*$/.test(text)))return false
   if(!silent){
    const token=state.push('tex','',0)
    token.content=emit(text,delimiter==='$$'||delimiter==='\\[')
   }
   state.pos=stop+end.length;return true
  })
  md.renderer.rules.tex=(tokens,i)=>tokens[i].content
 }
 function legacyMath(root){
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[]
  while(walker.nextNode()){
   const n=walker.currentNode
   if(n.data.includes('$')&&!n.parentElement.closest('pre,code,math,script,style,textarea,a,.tex'))nodes.push(n)
  }
  for(const n of nodes){
   const fragment=document.createDocumentFragment()
   let last=0
   for(const m of n.data.matchAll(/([$]{1,2})([^$\n]{1,5000}?)\1/g)){
    if(n.data[m.index-1]==='\\'||!/[a-zA-Z\\^_{}]/.test(m[2])||/^\s|\s$/.test(m[2])&&m[1]==='$')continue
    fragment.append(n.data.slice(last,m.index),formula(m[2],m[1]==='$$'));last=m.index+m[0].length
   }
   if(last){fragment.append(n.data.slice(last));n.replaceWith(fragment)}
  }
 }
 function langFor(src,code){
  const lang=code?.className.match(/language-([\w#+.-]+)/i)?.[1]
  if(lang)return lang.toLowerCase()
  if(/^\s*(?:#include\b|using namespace std|(?:std::)?vector<)|\bcout\s*<</m.test(src))return 'cpp'
  if(/^\s*(?:def \w+\(|class \w+.*:|from [\w.]+ import |import (?:numpy|torch)|print\()/m.test(src))return 'python'
  if(/public (?:static |class )|System\.out\./.test(src))return 'java'
  if(/^\s*(?:const |let |function |console\.log)/m.test(src))return 'javascript'
  if(/^\s*(?:sudo |pip |git |conda |curl |mkdir |cd |#!\/bin\/(?:ba)?sh)/m.test(src))return 'bash'
  if(/^\s*(?:SELECT .* FROM|CREATE TABLE|INSERT INTO)\b/im.test(src))return 'sql'
  if(/\bclass Solution\s*\{/.test(src))return 'cpp'
  return ''
 }
 function format(root,legacy=false){
  if(legacy)legacyMath(root)
  const pending=[...root.querySelectorAll('[data-formula]')]
  if(pending.length)library('katex','katex').then(katex=>{
   if(!root.isConnected)return
   for(const el of pending){
    const src=el.textContent
    if(!root.contains(el))continue
    try{
     if(!katex)throw Error('TeX unavailable')
     // Native MathML works under the strict admin and archive style policies.
     const math=katex.renderToString(src,{displayMode:el.dataset.formula==='block',output:'mathml',trust:false,strict:'error',maxExpand:400,maxSize:12})
     el.innerHTML=math;el.title=src
    }catch{el.textContent=(el.classList.contains('display')?'$$':'$')+src+(el.classList.contains('display')?'$$':'$')}
   }
  })
  for(const pre of root.querySelectorAll('pre')){
   if(pre.closest('.code-frame'))continue
   for(const br of pre.querySelectorAll('br'))br.replaceWith('\n')
   const src=pre.textContent
   const lang=langFor(src,pre.querySelector('code'))
   const frame=node('div','code-frame'),bar=node('div','code-label')
   const copy=node('button','copy-source',(en?'Copy code':'复制代码'))
   copy.type='button'
   copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(src);copy.textContent=(en?'Copied':'已复制')}
    catch{const selection=getSelection();selection.removeAllRanges();selection.selectAllChildren(pre);copy.textContent=(en?'Selected. Copy now':'已选中，请复制')}
    setTimeout(()=>copy.textContent=(en?'Copy code':'复制代码'),1800)
   }
   bar.append(node('span','',({cpp:'C++',js:'JavaScript',javascript:'JavaScript',py:'Python',python:'Python'})[lang]||lang.toUpperCase()||'TEXT'),copy)
   const fig=pre.closest('figure')
   const target=fig&&fig.querySelectorAll('pre').length===1&&fig.textContent.trim()===src.trim()?fig:pre
   target.replaceWith(frame)
   const code=node('code','',src);pre.replaceChildren(code);pre.tabIndex=0
   frame.append(bar,pre)
   if(lang&&src.length<=45000)library('highlight','hljs').then(lib=>{
    if(!lib||!root.contains(pre)||!lib.getLanguage(lang))return
    try{code.innerHTML=lib.highlight(src,{language:lang,ignoreIllegals:true}).value}catch{}
   })
  }
 }
 function attach(root,legacy=false){
  if(root.dataset.reader)return
  root.dataset.reader='yes'
  const words=root.textContent
  const minutes=Math.max(1,Math.ceil((words.match(/[一-龥]/g)||[]).length/360+(words.match(/[a-z0-9]+/ig)||[]).length/190))
  if(legacy){
   for(const marker of root.querySelectorAll('a:not([href])'))if(marker.textContent==='¶')marker.remove()
   for(const img of root.querySelectorAll('img')){
    const missing=()=>{
     if(!img.isConnected)return
     const alt=node('span','archived-image-missing',(img.alt||'历史配图')+' · 暂时无法加载')
     img.replaceWith(alt)
    }
    img.addEventListener('error',missing,{once:true})
    if(img.complete&&!img.naturalWidth)missing()
   }
   format(root,true)
  }
  const headings=[...root.querySelectorAll('h1,h2,h3,h4')].filter(h=>h.textContent.trim())
  const shell=node('div','reading-layout'),rail=node('aside','chapter-rail')
  const panel=node('details','chapter-index'),toggle=node('summary','',(en?'Contents':'目录'))
  const list=node('div','chapter-links')
  const meter=node('progress','reading-meter');meter.max=100;meter.value=0;meter.setAttribute('aria-label',(en?'Reading progress':'阅读进度'))
  const stats=node('div','reading-stats'),percent=node('span','','0%')
  stats.append(node('span','',en?minutes+' min read':'约 '+minutes+' 分钟'),percent)
  const top=node('a','reading-top',(en?'Back to top ↑':'返回开头 ↑'));top.href='#main'
  const baseLevel=Math.min(...headings.map(h=>Number(h.tagName[1])))
  const links=headings.map((h,i)=>{
   h.id=h.id||'part-'+(i+1)
   const a=node('a','',h.textContent.trim())
   a.href='#'+h.id;a.dataset.depth=Math.min(2,Number(h.tagName[1])-baseLevel)
   a.onclick=()=>{if(!wide.matches)panel.open=false}
   list.append(a)
   return a
  })
  panel.append(toggle,list);panel.hidden=!headings.length
  rail.setAttribute('aria-label',(en?'Article navigation':'文章导航'))
  rail.append(stats,meter,panel,top)
  root.replaceWith(shell);shell.append(root,rail)
  const wide=matchMedia('(min-width: 1000px)')
  const adjust=()=>{panel.open=wide.matches}
  adjust();wide.addEventListener?wide.addEventListener('change',adjust):wide.addListener(adjust)
  let active=-1,raf=0
  function update(){
   raf=0
   const rect=root.getBoundingClientRect()
   const progress=rect.bottom<=innerHeight?100:Math.max(0,Math.min(100,Math.round((80-rect.top)*100/Math.max(1,rect.height-innerHeight+80))))
   if(meter.value!==progress){meter.value=progress;percent.textContent=progress+'%'}
   let current=0
   for(let i=0;i<headings.length&&headings[i].getBoundingClientRect().top<=115;i++)current=i
   if(progress===100&&scrollY>0)current=links.length-1
   if(active===current||!links.length)return
   links[active]?.removeAttribute('aria-current')
   const link=links[current];link.setAttribute('aria-current','location');active=current
   if(wide.matches)list.scrollTop=Math.max(0,link.offsetTop-list.clientHeight/2)
  }
  const schedule=()=>{if(!raf)raf=requestAnimationFrame(update)}
  addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule)
  if(window.ResizeObserver)new ResizeObserver(schedule).observe(root)
  if(/^#part-\d+$/.test(location.hash))requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView())
  schedule()
 }
 window.noteReading={mathRules,format,attach}
 const article=document.querySelector('#szd.reader main>article')
 if(article)attach(article,true)
})()
