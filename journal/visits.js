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
    if(path==='/ai.html'||path==='/finance.html'){
      var current=document.querySelector('.save-edition[data-path]');
      if(current)path='/'+current.getAttribute('data-path');
    }
    var page=path.match(/^\/(en\/)?((?:ai|finance)-(?:daily|weekly|monthly)-20\d\d-\d\d-\d\d)\.html$/);
    if(page)return (page[1]?'e:':'z:')+page[2];
    if(location.pathname==='/notes.html' && document.getElementById('published-note')){
      var id=new URL(location.href).searchParams.get('id');
      if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))return 'm:'+id;
    }
    return '';
  }
  if(live && window.fetch && window.top===window && navigator.doNotTrack!=='1' &&
     !navigator.globalPrivacyControl && !navigator.webdriver && !/bot|spider|crawler|headless|preview/i.test(navigator.userAgent)){
    visited=fetch(base+'visit',{method:'POST',headers:{'Content-Type':'application/json'},
      referrerPolicy:'no-referrer',credentials:'omit',body:JSON.stringify({source:source(),article:article()}),keepalive:true}).catch(function(){});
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
