(function(){
  'use strict';
  var live=location.origin==='https://strivezs.com', panel=document.getElementById('visitors');
  var base='/api/community/', visited=Promise.resolve();
  function source(){
    if(!document.referrer)return 'direct';
    var host;
    try{host=new URL(document.referrer).hostname.toLowerCase().replace(/\.$/,'');}catch(e){return 'direct';}
    if(/(^|\.)strivezs\.com$/.test(host))return 'internal';
    if(host==='gemini.google.com'||host==='copilot.microsoft.com')return 'ai';
    if(/(^|\.)(google\.(com|com\.hk|co\.jp|co\.uk|com\.sg|com\.tw|de|fr|ca|com\.au)|bing\.com|baidu\.com|duckduckgo\.com|sogou\.com|yahoo\.com|so\.com)$/.test(host))return 'search';
    if(/(^|\.)(chatgpt\.com|perplexity\.ai|claude\.ai|deepseek\.com|kimi\.com|doubao\.com)$/.test(host))return 'ai';
    if(/(^|\.)(github\.com|github\.io)$/.test(host))return 'github';
    if(/(^|\.)(t\.co|x\.com|twitter\.com|facebook\.com|reddit\.com|linkedin\.com|weibo\.com|zhihu\.com|weixin\.qq\.com|bilibili\.com|xiaohongshu\.com)$/.test(host))return 'social';
    return 'other';
  }
  function article(){
    var key=document.currentScript && document.currentScript.getAttribute('data-article');
    if(key && /^t:[a-f0-9]{16}$/.test(key))return key;
    var path=location.pathname;
    var page=path.match(/^\/(en\/)?((?:ai|finance)-(?:daily|weekly|monthly)-20\d\d-\d\d-\d\d)\.html$/);
    if(page)return (page[1]?'e:':'z:')+page[2];
    if(location.pathname==='/notes.html' && document.getElementById('published-note')){
      var id=new URL(location.href).searchParams.get('id');
      if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))return 'm:'+id;
    }
    return '';
  }
  function post(path,body){
    return fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},
      referrerPolicy:'no-referrer',credentials:'omit',body:JSON.stringify(body),keepalive:true});
  }
  if(live && window.fetch && window.top===window && navigator.doNotTrack!=='1' &&
     !navigator.globalPrivacyControl && !navigator.webdriver && !/bot|spider|crawler|headless|preview/i.test(navigator.userAgent)){
    var id=article(), channel=location.pathname.match(/^\/(ai|finance)\.html$/);
    var data=channel?{source:source(),channel:channel[1]}:{source:source(),article:id};
    visited=post('visit',data).catch(function(){});
    if(id&&window.addEventListener)visited.then(function(res){
      if(res&&res.headers.get('X-Read-Receipt'))watchReading(id,visited);
    });
  }
  function watchReading(id,request){
    var content=document.querySelector('.issue-body,.en-copy,.note-reader article,article.essay,.reader main article');
    if(!content)return;
    var day=new Date(Date.now()+28800000).toISOString().slice(0,10),back=0;
    try{
      var previous=localStorage.getItem('sz-read-day');
      back=Number(!!previous&&previous<day);
    }catch(e){}
    var started=Date.now(),active=0,last=started,done=false,end=0,reported=false;
    function update(){
      var now=Date.now();
      if(!document.hidden&&document.hasFocus())active+=Math.min(1500,Math.max(0,now-last));
      last=now;
      var rect=content.getBoundingClientRect();
      if(rect.height>0&&rect.top+rect.height*.9<=window.innerHeight)end=1;
      if(active>=10000&&!reported){
        reported=true;
        report(true);
      }
      if(now-started>=1800000)finish();
    }
    function finish(){
      if(done)return;
      if(active<10000&&Date.now()-started<1800000)return;
      done=true;clearInterval(timer);
      report(false);
    }
    function report(partial){
      var seconds=Math.min(1800,Math.floor(active/1000));
      if(seconds<10)return;
      try{localStorage.setItem('sz-read-day',day)}catch(e){}
      request.then(function(res){
        var receipt=res&&res.headers.get('X-Read-Receipt');
        if(!receipt)return;
        var payload={article:id,receipt:receipt,seconds:seconds,end:end,back:back};
        if(partial)payload.checkpoint=1;
        return post('read',payload);
      }).catch(function(){});
    }
    var timer=setInterval(update,1000);
    window.addEventListener('pagehide',finish);
    document.addEventListener('visibilitychange',function(){
      last=Date.now();
      if(document.hidden)finish();
    });
  }
  if(!panel)return;
  function load(name,done){
    var el=document.createElement('script');
    el.src=name+'.js?v=20261222';
    el.onload=done;
    el.onerror=function(){document.getElementById('world-state').textContent='地图暂时无法加载';};
    document.head.appendChild(el);
  }
  function init(){
    load('atlas',function(){load('globe',function(){
      window.drawAtlas(visited,live?base+'stats':null);
    });});
  }
  if('IntersectionObserver' in window){
    var observer=new IntersectionObserver(function(list){
      if(list[0].isIntersecting){observer.disconnect();init();}
    },{rootMargin:'250px'});
    observer.observe(panel);
  }else init();
})();

// Keep reading tools available when analytics is disabled or blocked.
(function(){
  if(!document.currentScript||!document.currentScript.src)return;
  if(!document.querySelector('#most-read,.save-edition,.reader main article,.essay,#published-note,.note-reader'))return;
  var script=document.createElement('script');
  script.src=new URL('engage.js?v=2',document.currentScript.src).href;
  document.head.appendChild(script);
})();
