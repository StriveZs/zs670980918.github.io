window.drawAtlas=function(visited,endpoint){
  'use strict';
  const get=id=>document.getElementById(id), atlas=window.visitorAtlas;
  const earth=get('earth'), status=get('world-state'), spin=get('spin'), focus=get('world-focus');
  const ctx=earth.getContext('2d'), rad=Math.PI/180;
  const labels=window.Intl&&Intl.DisplayNames?new Intl.DisplayNames('zh-CN',{type:'region'}):null;
  const dots=[],marks=[],grid=[];
  let lon=106,lat=26,selected='',visible=false,down=null,last=0,frame=0;
  let play=get('motion').getAttribute('aria-pressed')==='true';
  function point(y,x){
    const r=Math.cos(y*rad);
    return [Math.sin(x*rad)*r,Math.sin(y*rad),Math.cos(x*rad)*r];
  }
  for(const [y,n,...line] of atlas.dots)for(const j of line)dots.push(point(y,j*360/n-180));
  for(let x=-180;x<180;x+=30){
    const arc=[];
    for(let y=-90;y<=90;y+=3)arc.push(point(y,x));
    grid.push(arc);
  }
  for(let y=-60;y<=60;y+=30){
    const arc=[];
    for(let x=-180;x<=180;x+=3)arc.push(point(y,x));
    grid.push(arc);
  }
  function draw(){
    if(!ctx)return;
    ctx.setTransform(2,0,0,2,340,340);
    ctx.clearRect(-170,-170,340,340);
    const c=Math.cos(lon*rad),s=Math.sin(lon*rad),a=Math.cos(lat*rad),b=Math.sin(lat*rad);
    let x,y,z;
    function project(p){
      const depth=p[0]*s+p[2]*c;
      x=(p[0]*c-p[2]*s)*146;y=(depth*b-p[1]*a)*146;z=p[1]*b+depth*a;
      return z>0;
    }
    function circle(cx,cy,r,color){
      ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    }
    const ocean=ctx.createRadialGradient(-56,-68,4,0,0,150);
    ['#225988','#163b69','#10284f','#244f79'].forEach((color,i)=>ocean.addColorStop([0,.63,.94,1][i],color));
    ctx.shadowColor='#599df877';ctx.shadowBlur=38;
    circle(0,0,146,ocean);ctx.shadowBlur=0;
    ctx.strokeStyle='#8ad5ff99';ctx.lineWidth=.8;ctx.stroke();
    ctx.beginPath();
    for(const arc of grid){
      let pen=false;
      for(const p of arc){
        if(!project(p)){pen=false;continue;}
        if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y);
        pen=true;
      }
    }
    ctx.strokeStyle='#9bcafa33';ctx.lineWidth=.55;ctx.stroke();
    ctx.beginPath();
    for(const p of dots)if(project(p)){
      const r=.5+z*.96;
      ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,Math.PI*2);
    }
    ctx.fillStyle='#90d8f6';ctx.fill();
    for(const item of marks){
      item.xy=null;
      if(!project(item.pos))continue;
      item.xy=[x,y];
      const r=3+Math.min(4,Math.log2(item.pv));
      circle(x,y,r+6,'#ff994949');circle(x,y,r,'#ff9958');
      circle(x,y,r*.54,'#fff5cb');
      if(item.country===selected){ctx.strokeStyle='#ffe2a5';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,r+6,0,Math.PI*2);ctx.stroke();}
    }
  }
  function tick(t){
    frame=0;
    if(!play||!visible||document.hidden||!ctx)return;
    if(t-last>=50){lon+=Math.min(100,t-last)*.004;last=t;draw();}
    frame=requestAnimationFrame(tick);
  }
  function update(){
    spin.setAttribute('aria-pressed',String(play));
    spin.textContent=play?'暂停旋转':'自动旋转';
    if(!frame&&visible&&play&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  function select(item){
    play=false;
    selected=item?item.country:'';
    focus.textContent=item?item.name+' · '+item.pv+' 次浏览':'拖动地球旋转';
    for(const mark of marks)mark.button.setAttribute('aria-pressed',String(mark===item));
    if(item){[lat,lon]=atlas.centers[item.country];draw();}
    update();
  }
  spin.onclick=()=>{const next=!play;select(null);play=next;update();draw();};
  earth.onpointerdown=e=>{
    if(down)return;
    earth.setPointerCapture(e.pointerId);down=[e.clientX,e.clientY,lon,lat];select(null);
  };
  earth.onpointermove=e=>{
    if(!down)return;
    lon=down[2]-(e.clientX-down[0])*.5;
    lat=Math.max(-85,Math.min(85,down[3]+(e.clientY-down[1])*.5));draw();
  };
  earth.onpointercancel=()=>{down=null;};
  earth.onpointerup=e=>{
    if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<5){
      const rect=earth.getBoundingClientRect(),x=(e.clientX-rect.left)*340/rect.width-170,y=(e.clientY-rect.top)*340/rect.height-170;
      const hit=marks.find(m=>m.xy&&Math.hypot(x-m.xy[0],y-m.xy[1])<13);
      if(hit)select(hit);
    }
    down=null;draw();
  };
  earth.onkeydown=e=>{
    if(!/^Arrow(Left|Right|Up|Down)$/.test(e.key))return;
    e.preventDefault();select(null);
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')lon+=e.key==='ArrowLeft'?-15:15;
    else lat=Math.min(85,Math.max(-85,lat+(e.key==='ArrowUp'?10:-10)));
    draw();
  };
  document.addEventListener('visibilitychange',update);
  if('IntersectionObserver' in window){
    new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;update();}).observe(earth);
  }else visible=true;
  draw();update();
  if(!endpoint){status.textContent='本地预览不记录访问。';return;}
  visited.then(()=>fetch(endpoint,{credentials:'omit',referrerPolicy:'no-referrer'})).then(reply=>{
    if(!reply.ok)throw Error();
    return reply.json();
  }).then(data=>{
    get('today-pv').textContent=data.today.pv.toLocaleString();
    get('today-uv').textContent=data.today.uv.toLocaleString();
    get('month-pv').textContent=data.pv.toLocaleString();
    get('place-count').textContent=data.regions.length;
    for(const region of data.regions){
      const {country,pv}=region,button=document.createElement('button'),name=labels?labels.of(country):country;
      button.type='button';button.textContent=name+'  '+pv.toLocaleString();
      get('places').appendChild(button);
      if(!atlas.centers[country]){button.disabled=true;continue;}
      const item={country,pv,name,button,pos:point(...atlas.centers[country])};
      marks.push(item);
      button.setAttribute('aria-pressed','false');button.onclick=()=>select(item);
    }
    status.textContent=data.regions.length?'选择地区，在地球上查看浏览量。':'还没有可显示的地区数据。';
    if(marks.length&&play){[lat,lon]=atlas.centers[marks[0].country];}
    draw();
  }).catch(()=>{status.textContent='统计暂时不可用，请稍后再试。';});
};
