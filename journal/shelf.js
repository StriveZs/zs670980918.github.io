// Keep one canonical public link per item. No body text or account identifiers.
(()=>{
  const en=document.documentElement.lang==='en';
  const label=(zh,english)=>en?english:zh;
  const $=sel=>document.querySelector(sel);
  const legacy=$('#szd.reader');
  const edition=$('.save-edition');
  const article=$('article.prose');
  const area=$('.issue-body,.en-copy')||article||$('#szd.reader article');
  if(!area){
    // A static Pages preview can hydrate an original after the script loads.
    const notes=$('#notes');
    if(notes&&!notes.dataset.waiting){
      notes.dataset.waiting='1';
      const observer=new MutationObserver(()=>{
        if(!notes.querySelector('article.prose'))return;
        observer.disconnect();init();
      });
      observer.observe(notes,{childList:true,subtree:true});
      setTimeout(()=>observer.disconnect(),16000);
    }
    return;
  }
  init();
  function init(){
    const content=area||$('#notes article.prose');
    const canonical=$('link[rel=canonical]').href;
    const id=new URLSearchParams(location.search).get('id');
    const link=edition?.dataset.path||(id&&/^[a-f0-9-]{36}$/.test(id)?'notes.html?id='+id:
      new URL(canonical).pathname.slice(1).replace(/\/$/,'/index.html'));
    if(!link||content.dataset.shelf)return;
    content.dataset.shelf='1';
    const title=edition?.dataset.title||$('#notes h1,main h1')?.textContent||document.title;
    const stamp=edition?link.slice(-15,-5):legacy?link.slice(0,10).replaceAll('/','-'):
      $('.essay-info span')?.textContent.slice(-10)||$('#notes time')?.textContent||'';
    const row=[edition?'简报':'文章与笔记',title,link,stamp,'',link];
    const bar=document.createElement('div');
    bar.className='shelf-actions';
    if(legacy)document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();location.href='../../../../index.html#find'}
    });
    const get=key=>{try{return JSON.parse(localStorage.getItem('sz.'+key))||{}}catch{return {}}};
    const set=(key,value)=>{
      try{localStorage.setItem('sz.'+key,JSON.stringify(value));document.dispatchEvent(new Event('shelf-change'));return true}
      catch{warning.textContent=label('浏览器未允许保存。','Storage unavailable.');return false}
    };
    const warning=document.createElement('small');
    warning.setAttribute('role','status');
    const button=(text,fn)=>{
      const el=document.createElement('button');
      el.type='button';el.textContent=text;el.onclick=fn;bar.append(el);return el;
    };
    const toggle=(key,off,on)=>{
      const el=button('',()=>{
        const map=get(key);
        if(map[link])delete map[link];else map[link]=row;
        if(set(key,map)){
          if(key==='favorites'&&typeof refreshFavorites==='function')refreshFavorites();
          draw();
        }
      });
      el.dataset.shelfKey=key;
      function draw(){
        const active=!!get(key)[link];
        el.setAttribute('aria-pressed',String(active));el.textContent=active?on:off;
      }
      draw();addEventListener('storage',draw);addEventListener('pageshow',draw);
      document.addEventListener('shelf-change',draw);
    };
    if(!edition)toggle('favorites',label('☆ 收藏','☆ Save'),label('★ 已收藏','★ Saved'));
    toggle('later',label('＋ 稍后读','＋ Read later'),label('✓ 已加入稍后读','✓ In reading list'));
    const open=document.createElement('a');
    open.href=legacy?'../../../../index.html#library':'#library';
    open.textContent=label('我的阅读 →','My library →');
    if(!legacy)open.onclick=e=>{e.preventDefault();find('稍后读')};
    bar.append(open,warning);
    if(edition)edition.after(bar);
    else (content.closest('.reading-layout')||content).before(bar);
    const resume=get('history')[link]?.[6]||0;
    if(resume>=4&&resume<98&&(!location.hash||location.hash==='#resume')){
      const go=button(label('继续阅读 ','Resume ')+resume+'%',()=>{
        const r=content.getBoundingClientRect();
        scrollTo({top:scrollY+r.top-70+(r.height-innerHeight+70)*resume/100});
        go.remove();
      });
      if(location.hash==='#resume'){
        const restore=()=>requestAnimationFrame(()=>go.click());
        if(document.readyState==='complete')restore();
        else addEventListener('load',restore,{once:true});
      }
    }
    let touched=false,timer,recorded=false;
    function record(){
      if(get('preferences').pauseHistory)return;
      const map=get('history');
      if(recorded&&!map[link])return;
      const box=content.getBoundingClientRect();
      const percent=Math.min(100,Math.max(0,Math.round((70-box.top)*100/Math.max(1,box.height-innerHeight+70))));
      delete map[link];
      map[link]=[...row,touched?percent:resume,Date.now()];
      set('history',Object.fromEntries(Object.entries(map).slice(-100)));
      recorded=true;
    }
    record();
    addEventListener('scroll',()=>{
      touched=true;clearTimeout(timer);timer=setTimeout(record,400);
    },{passive:true});
    addEventListener('pagehide',()=>{clearTimeout(timer);if(touched)record()});
    document.addEventListener('history-resume',()=>{recorded=false;record()});
  }
})();
