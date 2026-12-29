// Subscription preferences never leave this browser. The catalogue is public.
(()=>{
  'use strict'
  const en=document.documentElement.lang==='en',t=(zh,english)=>en?english:zh
  const get=id=>document.getElementById(id)
  const form=get('sub-prefs'),key='sz.following.v1',live='https://strivezs.com/'
  const inputs=form?[...form.querySelectorAll('input')]:[]
  const read=()=>{
    try{
      const list=JSON.parse(localStorage.getItem(key))
      return Array.isArray(list)?list.filter(x=>typeof x==='string').slice(0,9):[]
    }catch{return []}
  }
  const root=new URL('.',document.currentScript.src)
  let catalogue,version=0
  const add=(parent,tag,text)=>{
    const n=document.createElement(tag);n.textContent=text;parent.append(n);return n
  }
  async function show(values){
    const request=++version
    let box=get('sub-sample')
    if(!form&&!box){
      if(!values.length)return
      box=document.createElement('section');box.id='sub-sample'
      const bar=add(box,'div','');bar.className='bar'
      add(bar,'h2',t('我的订阅','Following'))
      add(bar,'a',t('管理订阅 →','Edit feeds →')).href='subscribe.html'
      add(box,'div','')
      get('today').before(box)
    }
    box.hidden=!values.length
    if(box.hidden)return
    const out=box.lastElementChild
    out.textContent=t('正在读取已出刊简报…','Loading…')
    try{
      if(!catalogue)catalogue=fetch(new URL('brief-data/following.json',root),{credentials:'omit'}).then(r=>{if(!r.ok)throw Error();return r.json()})
      const rows=await catalogue
      if(request!==version)return
      out.textContent=''
      for(const [file,title,translated,feeds] of rows){
        if(!feeds.some(k=>values.includes(k))||! /^(ai|finance)-(daily|weekly|monthly)-20\d\d-\d\d-\d\d\.html$/.test(file))continue
        const [channel,period]=file.split('-')
        const a=add(out,'a','')
        a.href=new URL((en&&translated?'en/':'')+file,root)
        add(a,'time',file.slice(-15,-5))
        add(a,'small',(channel==='ai'?'AI':t('金融','Finance'))+' '+t({daily:'日报',weekly:'周报',monthly:'月报'}[period],period))
        add(a,'strong',en&&translated?translated:title)
        if(out.childElementCount>=(form?8:3))break
      }
      if(!out.children.length)out.textContent=t('所选订阅还没有出刊内容。','No published issues for these feeds yet.')
    }catch{
      catalogue=null
      if(request===version)out.textContent=t('暂时无法加载，RSS 仍可使用。','Could not load issues. RSS links remain available.')
    }
  }
  if(!form){
    show(read())
    addEventListener('storage',e=>{if(e.key===key||!e.key)show(read())})
    addEventListener('pageshow',e=>{if(e.persisted)show(read())})
    return
  }
  const status=get('sub-status'),output=get('rss-status')
  const chosen=()=>inputs.filter(b=>b.checked)
  const sync=()=>{
    const values=chosen().map(b=>b.value)
    for(const li of form.parentElement.querySelectorAll('li[data-feed]'))li.hidden=li.dataset.feed!=='reports'&&!values.includes(li.dataset.feed)
    get('sub-export').disabled=!values.length
    output.textContent=''
    show(values)
  }
  async function copy(text,where){
    try{await navigator.clipboard.writeText(text);where.textContent=t('已复制','Copied')}
    catch{where.textContent=text;const r=document.createRange();r.selectNodeContents(where);getSelection().removeAllRanges();getSelection().addRange(r)}
  }
  get('wx-copy').onclick=e=>copy(e.currentTarget.dataset.name,get('wx-status'))
  for(const li of document.querySelectorAll('[data-feed]'))li.querySelector('button').onclick=()=>copy(live+li.dataset.feed+'.xml',output)
  const stored=read()
  let configured=false
  try{configured=localStorage.getItem(key)!==null}catch{}
  for(const b of inputs)b.checked=(configured?stored:['ai-daily','finance-weekly']).includes(b.value)
  form.onchange=()=>{status.textContent=t('更改尚未保存。','Unsaved preferences.');sync()}
  get('sub-clear').onclick=()=>{for(const b of inputs)b.checked=false;form.onchange()}
  form.onsubmit=e=>{
    e.preventDefault()
    const values=chosen().map(b=>b.value)
    try{
      localStorage.setItem(key,JSON.stringify(values))
      status.textContent=values.length?t('已保存，返回首页即可查看。','Saved. See your home page.'):t('已清空订阅。','Subscriptions cleared.')
    }catch{status.textContent=t('浏览器禁止了存储，仍可导出 OPML。','Storage unavailable. OPML export still works.')}
  }
  get('sub-export').onclick=()=>{
    if(!chosen().length)return
    const doc=document.implementation.createDocument('','opml')
    doc.documentElement.setAttribute('version','2.0')
    const head=doc.createElement('head'),body=doc.createElement('body')
    doc.documentElement.append(head,body)
    const title=doc.createElement('title');title.textContent='StriveZs';head.append(title)
    for(const box of chosen()){
      const item=doc.createElement('outline')
      for(const [k,v] of Object.entries({type:'rss',text:box.dataset.label,title:box.dataset.label,xmlUrl:live+box.value+'.xml'}))item.setAttribute(k,v)
      body.append(item)
    }
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)],{type:'text/xml;charset=utf-8'}))
    a.download='StriveZs.opml';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  sync()
})()
