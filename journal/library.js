(() => {
  const list=$('#posts'), year=$('#year'), subject=$('#subject'), tag=$('#tag'), terms=$('#terms');
  const rows=$$('.post').map(el=>({el,date:el.dataset.date,topic:el.dataset.topic,tags:JSON.parse(el.dataset.tags),
    text:[el.textContent,...JSON.parse(el.dataset.tags)].join(' ').toLowerCase()}));
  const query=new URLSearchParams(location.search);
  const filters={year,topic:subject,tag,q:terms};
  for(const [key,field] of Object.entries(filters))field.value=query.get(key)||'';
  let month='',day='',view=query.get('view')==='map'?'map':'heat',reverse=false,visible=[];
  const initial=query.get('date');
  if(initial&&rows.some(r=>r.date.startsWith(initial))&&/^\d{4}-\d\d(-\d\d)?$/.test(initial)){
    month=initial.slice(0,7);day=initial.length===10?initial:'';
  }
  // Legacy links use fragments so each collection shares the archive canonical.
  let legacy=null;
  function restorePage(){
    let anchor;
    try{anchor=document.getElementById(decodeURIComponent(location.hash.slice(1)))}catch{}
    legacy=anchor?.classList.contains('legacy-jump')?anchor:null;
    if(legacy){
      for(const field of Object.values(filters))field.value='';
      month=day='';
    }
    update();
    if(legacy)$('#selection').scrollIntoView({block:'start'});
  }
  function leavePage(){
    if(!legacy)return;
    legacy=null;
    try{history.replaceState(null,'',location.pathname+location.search)}catch{}
  }
  function button(parent,label,action){
    const b=document.createElement('button');b.textContent=label;b.onclick=action;parent.append(b);return b;
  }
  function calendar(pool){
    const grid=$('#months'),detail=$('#dates'),counts={};
    grid.textContent=detail.textContent='';
    for(const r of pool)for(const key of [r.date,r.date.slice(0,7)])counts[key]=(counts[key]||0)+1;
    function cell(parent,date,label){
      const n=counts[date]||0,monthly=date.length===7;
      const b=button(parent,label,()=>{
        if(monthly){month=month===date?'':date;day=''}
        else day=day===date?'':date;
        update();
      });
      b.disabled=!n;
      b.title=date+' · '+n+' 篇';
      b.setAttribute('aria-label',b.title);
      b.setAttribute('aria-pressed',String(date===(monthly?month:day)));
      b.dataset.level=n?1+Number(n>1)+Number(n>(monthly?5:2))+Number(n>(monthly?12:4)):0;
    }
    const years=year.value?[year.value]:Array.from(year.options).slice(1).map(o=>o.value);
    for(const y of years){
      const row=document.createElement('div');grid.append(row);
      button(row,y,()=>{year.value=year.value?'':y;month=day='';update()});
      for(let m=1;m<=12;m++)cell(row,y+'-'+String(m).padStart(2,'0'),m);
    }
    if(month){
      const [y,m]=month.split('-').map(Number);
      for(let d=1;d<=new Date(y,m,0).getDate();d++)cell(detail,month+'-'+String(d).padStart(2,'0'),d);
    }
    $('#heat-note').textContent=month?month+' · 选择日期查看当天文章，再次点击取消。':'颜色越深，发布越多。点击月份展开每日记录。';
  }
  const graph=$('#graph'),svg=graph.querySelector('svg');
  let scale=1;
  function zoom(value){
    scale=Math.max(.75,Math.min(2,value));
    svg.style.width=900*scale+'px';svg.style.height=380*scale+'px';
  }
  function center(){
    zoom(Math.min(1,(graph.clientWidth||900)/900));
    graph.scrollLeft=Math.max(0,(900*scale-graph.clientWidth)/2);graph.scrollTop=0;
  }
  $('#center').onclick=center;
  $('#plus').onclick=()=>zoom(scale+.25);
  $('#minus').onclick=()=>zoom(scale-.25);
  graph.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||e.target.closest('button'))return;
    const x=e.clientX+graph.scrollLeft,y=e.clientY+graph.scrollTop;
    graph.setPointerCapture(e.pointerId);
    graph.onpointermove=move=>{graph.scrollLeft=x-move.clientX;graph.scrollTop=y-move.clientY};
  };
  graph.onlostpointercapture=()=>{graph.onpointermove=null};
  function map(pool){
    const counts=new Map();
    const drill=!!subject.value;
    for(const r of pool)for(const name of drill?r.tags:[r.topic])counts.set(name,(counts.get(name)||0)+1);
    const nodes=Array.from(counts).sort((a,b)=>b[1]-a[1]).slice(0,10);
    $('#map-note').textContent=drill?'选择常用标签查看文章，点击中心返回全部主题。':'点击主题展开标签，节点大小表示文章数。';
    svg.textContent='';
    function shape(type,attrs){
      const el=document.createElementNS('http://www.w3.org/2000/svg',type);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      svg.append(el);return el;
    }
    function node(x,y,label,n,action,root=false){
      const radius=root?47:Math.min(35,12+Math.sqrt(n)*1.8);
      shape('circle',{cx:x,cy:y,r:radius+6,class:'halo'});
      shape('circle',{cx:x,cy:y,r:radius,class:root?'hub':'branch'});
      const g=shape('foreignObject',{x:x-76,y:y-radius,width:152,height:radius*2+36});
      const b=button(g,n,action);b.className='node';b.style.paddingTop=radius*2+'px';
      b.title=label+' · '+n+' 篇';b.setAttribute('aria-label',b.title);
      const text=document.createElement('span');text.textContent=label;
      const count=document.createElement('b');count.textContent=n;count.style.height=radius*2+'px';
      b.textContent='';b.append(text,count);
    }
    const layout=nodes.map(([label,n],i)=>{
      const side=i%2===0?-1:1, k=Math.floor(i/2), total=Math.ceil((nodes.length-(i%2))/2);
      const y=total===1?175:50+250*k/(total-1);
      const x=450+side*(k%2?353:190);
      shape('path',{d:'M450 175 Q'+(450+side*100)+' '+y+' '+x+' '+y,class:'edge'});
      return [x,y,label,n];
    });
    for(const [x,y,label,n] of layout)node(x,y,label,n,()=>{
      if(drill){tag.value=tag.value===label?'':label}
      else{subject.value=label;tag.value=''}
      update();
    });
    node(450,175,subject.value||'全部笔记',pool.length,()=>{subject.value=tag.value='';update()},true);
    center();
  }
  function update(){
    const words=terms.value.trim().toLowerCase().split(/\s+/);
    const matches=legacy?new Set(legacy.dataset.notes.split(' ')):null;
    const pool=rows.filter(r=>(!matches||matches.has(r.el.id.slice(5)))&&r.date.startsWith(year.value)&&(!subject.value||subject.value===r.topic)&&
      (!tag.value||r.tags.includes(tag.value))&&words.every(w=>r.text.includes(w)));
    visible=pool.filter(r=>r.date.startsWith(day||month));
    const show=new Set(visible);
    rows.forEach(r=>r.el.hidden=!show.has(r));
    $('#empty').hidden=!!visible.length;
    $('#results').textContent=visible.length+' / '+rows.length;
    $('#selection').textContent=[legacy?.dataset.label,day||month||year.value,subject.value,tag.value,terms.value.trim()].filter(Boolean).join(' · ')||'全部笔记';
    if(legacy){
      const all=button($('#selection'),'查看全部笔记',()=>$('#clear').click());
      all.className='legacy-clear';
    }
    $('#roll').disabled=!visible.length;
    for(const b of $$('[data-view]'))b.setAttribute('aria-pressed',String(view===b.dataset.view));
    $('#heat').hidden=view!=='heat';$('#map').hidden=view!=='map';
    if(view==='heat')calendar(pool);else map(visible);
    const params=new URLSearchParams();
    for(const [key,field] of Object.entries(filters))if(field.value)params.set(key,field.value);
    if(day||month)params.set('date',day||month);
    if(view==='map')params.set('view',view);
    try{history.replaceState(null,'',location.pathname+(params.toString()?'?'+params:'')+location.hash)}catch{}
  }
  for(const b of $$('[data-view]'))b.onclick=()=>{view=b.dataset.view;update()};
  terms.oninput=subject.onchange=tag.onchange=year.onchange=()=>{leavePage();month=day='';update()};
  $('#clear').onclick=()=>{leavePage();for(const f of Object.values(filters))f.value='';month=day='';update()};
  $('#roll').onclick=()=>{if(visible.length)location.href=visible[Math.floor(Math.random()*visible.length)].el.href};
  $('#order').onclick=()=>{
    reverse=!reverse;
    for(const r of reverse?rows.slice().reverse():rows)list.append(r.el);
    $('#order').textContent=reverse?'最早在前 ↑':'最新在前 ↓';
  };
  window.addEventListener('hashchange',restorePage);
  restorePage();
})();
