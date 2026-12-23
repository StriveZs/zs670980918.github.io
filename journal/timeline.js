(function(){
 const rows=window.aiHistory, controls=Array.from(document.querySelectorAll('.history-tools input,.history-tools select'))
 const query=controls[0], list=document.getElementById('history-list'), months=document.getElementById('history-months')
 const more=document.getElementById('history-more'), status=document.querySelector('.history-summary b')
 const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text||'';if(cls)n.className=cls;return n}
 const names=['q','org','topic','type'], params=new URLSearchParams(location.search)
 let month=params.get('month')||'',visible=18
 controls.forEach((control,i)=>{
   if(i){
     const entries=new Set()
     rows.forEach(row=>[].concat(row[i+2]).forEach(value=>entries.add(value)))
     control.add(new Option(['','全部机构','全部方向','全部类型'][i],''))
     for(const item of Array.from(entries).sort())control.add(new Option(item,item))
   }
   control.value=params.get(names[i])||''
   if(i&&control.selectedIndex<0)control.selectedIndex=0
   control[i?'onchange':'oninput']=()=>{month='';visible=18;draw()}
 })
 function draw(){
   const terms=query.value.toLowerCase().trim().split(/\s+/)
   const found=rows.filter(r=>controls.slice(1).every((s,i)=>!s.value||[].concat(r[i+3]).includes(s.value))&&terms.every(t=>r.slice(0,6).concat(r[8]).join(' ').toLowerCase().includes(t)))
   const counts=new Map()
   for(const r of found){const k=r[0].slice(0,7);counts.set(k,(counts.get(k)||0)+1)}
   if(!counts.has(month))month=''
   months.textContent=''
   for(const [k,n] of [['',found.length],...counts]){
     const b=el('button',k||'全部月份');b.append(el('small',n.toString()))
     b.setAttribute('aria-pressed',String(k===month));b.onclick=()=>{month=k;visible=18;draw()}
     months.append(b)
   }
   const hits=found.filter(r=>r[0].startsWith(month))
   status.textContent=hits.length+' 条记录'
   list.textContent=''
   if(!hits.length)list.append(el('p','暂无匹配记录，试试减少筛选条件。','muted'))
   let last=''
   hits.slice(0,visible).forEach(([day,title,source,orgs,topics,type,href,url,desc])=>{
     if(last!==day){list.append(el('h3',day));last=day}
     const row=el('article'),a=el('a',title),sourceLink=el('a',source+' ↗')
     a.href=href;sourceLink.href=url;sourceLink.rel='noopener noreferrer';sourceLink.target='_blank'
     row.append(el('small',[type,...topics.slice(0,2),...orgs.slice(0,2)].join('　/　')),a)
     if(desc&&desc!==title)row.append(el('p',desc))
     row.append(sourceLink);list.append(row)
   })
   more.hidden=hits.length<=visible
   const p=new URLSearchParams()
   controls.forEach((input,i)=>{if(input.value)p.set(names[i],input.value)})
   if(month)p.set('month',month)
   try{history.replaceState(null,'',location.pathname+(p.toString()?'?'+p:'')+location.hash)}catch{}
 }
 more.onclick=()=>{visible+=18;draw()}
 document.getElementById('history-clear').onclick=()=>{controls.forEach(s=>s.value='');month='';visible=18;draw();query.focus()}
 draw()
})();
