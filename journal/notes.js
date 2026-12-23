(async function(){
 const box=document.getElementById('notes')
 const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text||'';if(cls)n.className=cls;return n}
 const local=location.protocol==='file:'
 const id=new URLSearchParams(location.search).get('id')||''
 const date=t=>new Date(t+28800000).toISOString().slice(0,10)
 if(local){box.textContent='原创文章在网站服务中读取。下方归档可离线浏览。';return}
 try{
   if(id&&!/^[a-f0-9-]{36}$/.test(id))throw Error()
   const res=await fetch('/api/community/notes'+(id?'/'+id:''),{cache:'no-store',redirect:'error'})
   if(!res.ok)throw Error()
   const data=await res.json()
   box.textContent=''
   if(id){
     document.title=data.title+' · StriveZs'
     const prose=el('article','','prose')
     box.append(el('small',data.category+'　/　'+date(data.stamp)),el('h2',data.title),prose)
     window.renderNote(prose,data.body)
     return
   }
   const shelf=el('div','','note-shelf'), tabs=el('div','','switches')
   function filter(category){
     shelf.textContent=''
     Array.from(tabs.children).forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===category)))
     for(const row of data.filter(x=>category==='全部'||x.category===category)){
       const a=el('a');a.href='notes.html?id='+row.id
       a.append(el('small',date(row.stamp)+'　/　'+row.category),el('h3',row.title))
       if(row.summary)a.append(el('p',row.summary))
       shelf.append(a)
     }
   }
   if(!data.length){box.textContent='研究手记、论文精读、工程实践和博士随笔将在这里更新。';return}
   for(const category of new Set(['全部',...data.map(x=>x.category)])){
     const b=el('button',category);b.onclick=()=>filter(category);tabs.append(b)
   }
   box.append(tabs,shelf);filter('全部')
 }catch{box.textContent=id?'文章已下架或暂时无法读取。':'文章列表暂时无法读取，请稍后再试。'}
})()
