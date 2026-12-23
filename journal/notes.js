(async function(){
 const el=(tag,text='',cls='')=>{
   const n=document.createElement(tag);n.textContent=text;n.className=cls;return n
 }
 const link=(url,text)=>{const a=el('a',text);a.href=url;return a}
 function card(row,featured=false){
   const a=link(row.url,'')
   a.className='note-card'+(featured?' lead-note':'')
   const label=row.historical?'历史笔记 · '+row.topic:row.category
   const meta=el('small')
   meta.append(el('span',label),el('time',row.date))
   a.append(meta,el('h3',row.title))
   if(row.summary)a.append(el('p',row.summary))
   if(featured)a.append(el('span','阅读全文 →','read-note'))
   return a
 }
 const latest=document.getElementById('latest-notes')
 if(latest){
   const rows=await publishedNotes()
   if(rows&&rows.length){
     latest.textContent=''
     for(const row of rows.slice(0,3))latest.append(card(row))
   }else{
     latest.parentNode.querySelector('h2').textContent='历史笔记'
   }
   return
 }
 const box=document.getElementById('notes')
 const params=new URLSearchParams(location.search)
 if(params.has('id')){
   const id=params.get('id')
   const embedded=document.getElementById('published-note')
   if(embedded){
     const prose=box.querySelector('article.prose')
     const data=JSON.parse(embedded.textContent)
     window.renderNote(prose,data.body)
     window.noteReading?.attach(prose)
     return
   }
   box.className='note-reader'
   box.textContent=''
   const back=link('notes.html','← 全部文章与笔记'),status=el('p','正在读取文章…')
   box.append(back,status)
   document.querySelector('.notes .cover').hidden=true
   try{
     if(!/^[a-f0-9-]{36}$/.test(id))throw Error()
     const res=await fetch('/api/community/notes/'+id,{cache:'no-store',redirect:'error'})
     if(!res.ok)throw Error()
     const data=await res.json()
     document.title=data.title+' · StriveZs'
     const prose=el('article','','prose')
     window.renderNote(prose,data.body)
     status.remove()
     box.append(el('h1',data.title),el('small',data.category+'　/　'+new Date(data.stamp+28800000).toISOString().slice(0,10)),prose)
     window.noteReading?.attach(prose)
   }catch{status.textContent='文章已下架或暂时无法读取。'}
   return
 }
 const tabs=$('#note-tabs'),query=$('#note-query'),order=$('#note-order')
 const shelf=$('#note-list'),count=$('#note-count'),more=$('#note-more')
 const categories=['全部文章','研究手记','论文精读','工程实践','博士随笔','历史笔记']
 let selected=categories.includes(params.get('category'))?params.get('category'):categories[0]
 query.value=params.get('q')||''
 order.value=params.get('order')==='old'?'old':'new'
 let originals=[],historical=[],limit=12,loading=true,warning=''
 function draw(){
   const terms=query.value.trim().toLowerCase().split(/\s+/)
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===selected))
   const rows=originals.concat(historical).filter(r=>
     (selected===categories[0]||r.category===selected)&&
     terms.every(t=>[r.title,r.summary,r.category,r.topic,r.date].join(' ').toLowerCase().includes(t)))
   if(order.value==='old')rows.reverse()
   count.textContent=(loading?'正在加载…　':warning)+'共 '+rows.length+' 篇'
   shelf.textContent=''
   for(const [i,r] of rows.slice(0,limit).entries()){
     shelf.append(card(r,!i&&!r.historical&&!query.value.trim()&&order.value==='new'))
   }
   if(!rows.length&&!loading){
     const message=el('p',query.value.trim()?'没有匹配的文章。':'这个分类暂时没有文章。','note-empty')
     const reset=el('button','查看全部文章 →')
     reset.onclick=()=>{selected=categories[0];query.value='';update()}
     message.append(reset);shelf.append(message)
   }
   more.hidden=rows.length<=limit
 }
 function update(){
   const state=new URLSearchParams()
   if(selected!==categories[0])state.set('category',selected)
   if(query.value.trim())state.set('q',query.value.trim())
   if(order.value==='old')state.set('order','old')
   if(location.protocol!=='file:')history.replaceState(null,'',location.pathname+(state.toString()?'?'+state:''))
   limit=12;draw()
 }
 for(const name of categories){
   const b=el('button',name)
   b.onclick=()=>{selected=name;update()};tabs.append(b)
 }
 query.oninput=order.onchange=update
 more.onclick=()=>{limit+=12;draw()}
 draw()
 const old=new Promise(resolve=>{
   const script=el('script')
   script.onload=()=>resolve(window.noteIndex)
   script.onerror=()=>resolve(null)
   script.src='note-index.js';document.head.append(script)
 })
 let remaining=2
 function done(){loading=--remaining>0;draw()}
 old.then(data=>{
   if(!data)warning+='历史笔记暂不可用　'
   historical=(data||[]).map(([url,title,date,topic,tags])=>({
     url,title,date,topic,category:'历史笔记',historical:true,summary:tags.join(' · ')
   }))
   done()
 })
 publishedNotes().then(data=>{
   if(!data)warning+='原创列表暂不可用　'
   originals=data||[];done()
 })
})()
