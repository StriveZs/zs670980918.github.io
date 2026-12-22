(function(){
  'use strict';
  const catalog=window.briefCatalog||[],params=new URLSearchParams(location.search);
  const labels={ai:'AI 前沿',finance:'金融前沿',daily:'日报',weekly:'周报',monthly:'月报'};
  const issues=catalog.map(([path,headline,count])=>{
    const [channel,period]=path.split('-'),date=path.slice(-15,-5),month=date.slice(0,7);
    const title=labels[channel]+' '+labels[period]+' · '+date;
    return {path,channel,period,date,month,title,headline,count};
  });
  const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
  const months=[...new Set(issues.map(e=>e.month))],years=[...new Set(months.map(m=>m.slice(0,4)))];
  const channel=$('#brief-channel'),period=$('#brief-period'),year=$('#brief-year'),month=$('#brief-month');
  const query=$('#brief-query'),stars=$('#brief-stars'),result=$('#brief-results'),more=$('#brief-more');
  const status=$('#brief-status'),grid=$('#brief-grid'),prev=$('#brief-prev'),next=$('#brief-next');
  if(!months.length){status.textContent='暂无已出刊简报。';return;}
  let range=params.get('date')||'',saved=params.get('saved')==='1',limit=12,revision=0,timer;
  if(!issues.some(r=>[r.month,r.date,r.date.slice(0,4)].includes(range)))range='';
  let current=months.find(m=>m.startsWith(range.slice(0,7)))||months[0];
  for(const y of years)year.add(new Option(y+' 年',y));
  for(const [select,name] of [[channel,'channel'],[period,'period']]){
    select.value=params.get(name)||'';
    if(select.selectedIndex<0)select.selectedIndex=0;
  }
  query.value=params.get('q')||'';
  const filter=e=>(!channel.value||channel.value===e.channel)&&(!period.value||period.value===e.period)&&(!saved||bookmarks[e.path]);
  function calendar(){
    year.value=current.slice(0,4);
    month.textContent='';
    if(!range)month.add(new Option('所有月','*'));
    month.add(new Option('全年',''));
    for(const key of months.filter(m=>m.startsWith(year.value)).reverse())month.add(new Option(Number(key.slice(-2))+' 月',key));
    month.value=!range?'*':range.length===4?'':current;
    prev.disabled=months.indexOf(current)===months.length-1;next.disabled=months.indexOf(current)===0;
    grid.textContent='';
    const [y,m]=current.split('-').map(Number);
    for(const label of '一二三四五六日')grid.append(el('small',label));
    for(let j=0;j<(new Date(y,m-1,1).getDay()+6)%7;j++)grid.append(el('span'));
    const available=issues.filter(e=>e.month===current&&filter(e));
    for(let j=1;j<=new Date(y,m,0).getDate();j++){
      const date=current+'-'+String(j).padStart(2,'0'),matches=available.filter(e=>e.date===date);
      const b=el('button',j);b.disabled=!matches.length;
      b.setAttribute('aria-label',date+'，'+matches.length+' 期');
      b.setAttribute('aria-pressed',String(range===date));
      const dots=el('span');
      for(const name of ['ai','finance'])if(matches.some(e=>e.channel===name)){
        const dot=el('i');dot.className='ink-'+name;dots.append(dot);
      }
      b.append(dots);b.onclick=()=>{range=range===date?current:date;refresh();};
      grid.append(b);
    }
    grid.setAttribute('aria-label',current+' 出刊日期');
    $('#brief-grid-month').textContent=Number(current.slice(-2))+' 月';
  }
  const loaded=new Map();
  function monthData(key){
    if(!loaded.has(key)){
      const request=fetch('brief-data/'+key+'.json').then(reply=>{
        if(!reply.ok)throw Error();
        return reply.json();
      }).then(rows=>new Map(rows.map(r=>[r.path,r]))).catch(err=>{loaded.delete(key);throw err;});
      loaded.set(key,request);
    }
    return loaded.get(key);
  }
  function render(rows,notice){
    result.textContent='';
    status.textContent='共 '+rows.length+' 期'+notice;
    if(!rows.length)result.append(el('p',saved?'当前筛选下还没有收藏的简报。':'没有匹配的简报，请换个关键词或日期。'));
    for(const {issue:e,story} of rows.slice(0,limit)){
      const row=el('article'),link=el('a'),meta=el('div'),type=el('span',labels[e.channel]);
      type.className='ink-'+e.channel;
      meta.append(type,el('span',labels[e.period]),el('time',e.date));
      link.href=e.path+(story>=0?'#story-'+story:'');
      const title=story>=0?e.match:e.headline;
      link.append(meta,el('h3',title),el('small',(story>=0?'匹配条目 · ':'')+'本期 '+e.count+' 条　→'));
      const button=el('button');button.className='save-edition';
      button.dataset.path=e.path;button.dataset.title=e.title;
      row.append(link,button);result.append(row);
    }
    more.hidden=rows.length<=limit;
    more.onclick=()=>{limit+=12;render(rows,notice);};
    updateStars();
  }
  async function search(rows,terms,id){
    const months=[...new Set(rows.map(r=>r.month))],store=new Map();
    const match=text=>terms.every(t=>text.toLowerCase().includes(t));
    async function read(){
      while(months.length&&id===revision){
        const key=months.shift();
        try{store.set(key,await monthData(key));}catch{store.set(key,null);}
      }
    }
    if(location.protocol!=='file:')await Promise.all([read(),read(),read()]);
    if(id!==revision)return;
    const hits=[];let partial=false;
    for(const e of rows){
      const data=store.get(e.month),record=data&&data.get(e.path);
      if(!record)partial=true;
      const story=record?record.stories.findIndex(s=>match([e.title,...s.slice(0,5)].join(' '))):-1;
      if(story>=0)e.match=record.stories[story][2];
      if(story>=0||match(e.title+' '+e.headline+' '+(record?record.overview:'')))hits.push({issue:e,story});
    }
    render(hits,partial?' · 部分正文未载入，已检索可用内容':'');
  }
  function refresh(){
    const id=++revision;clearTimeout(timer);limit=12;
    stars.setAttribute('aria-pressed',String(saved));stars.textContent=saved?'★ 只看收藏':'☆ 只看收藏';
    calendar();
    const state=new URLSearchParams();
    for(const [key,value] of Object.entries({channel:channel.value,period:period.value,date:range,q:query.value.trim(),saved:saved?'1':''}))if(value)state.set(key,value);
    if(location.protocol!=='file:')history.replaceState(null,'',location.pathname+(state.toString()?'?'+state:''));
    $('#brief-heading').textContent=range||'全部期次';
    const rows=issues.filter(e=>filter(e)&&e.date.startsWith(range));
    if(!query.value.trim()){render(rows.map(issue=>({issue,story:-1})),'');return;}
    status.textContent='正在检索历期正文…';more.hidden=true;result.textContent='';
    timer=setTimeout(()=>search(rows,query.value.toLowerCase().trim().split(/\s+/),id),240);
  }
  prev.onclick=()=>{current=range=months[months.indexOf(current)+1];refresh();};
  next.onclick=()=>{current=range=months[months.indexOf(current)-1];refresh();};
  year.onchange=()=>{range=year.value;current=months.find(m=>m.startsWith(range));refresh();};
  month.onchange=()=>{range=month.value||year.value;if(month.value)current=month.value;refresh();};
  query.oninput=channel.onchange=period.onchange=refresh;
  $('#brief-all').onclick=()=>{range='';refresh();};
  $('#brief-reset').onclick=()=>{range=query.value=period.value=channel.value='';current=months[0];saved=false;refresh();};
  stars.onclick=()=>{saved=!saved;refresh();};
  document.addEventListener('favorites-changed',()=>{if(saved)refresh();});
  refresh();
})();
