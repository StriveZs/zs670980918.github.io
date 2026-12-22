(function(){
  'use strict';
  var live=location.origin==='https://strivezs.com', panel=document.getElementById('visitors');
  var base='/api/community/', visited=Promise.resolve();
  if(live && window.fetch && window.top===window && navigator.doNotTrack!=='1' &&
     !navigator.globalPrivacyControl && !navigator.webdriver && !/bot|spider|crawler|headless|preview/i.test(navigator.userAgent)){
    visited=fetch(base+'visit',{method:'POST',headers:{'Content-Type':'application/json'},
      referrerPolicy:'no-referrer',credentials:'omit',body:'{}',keepalive:true}).catch(function(){});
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
