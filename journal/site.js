'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));

const englishHome=document.documentElement.lang==='en';
const basePath=englishHome?'../':'';
const language=$('.language');
if(language){
  if(location.protocol==='file:'&&!englishHome)language.href='en/index.html';
  language.addEventListener('click',()=>persist('language',{code:englishHome?'zh':'en'}));
}
// Use the sibling preview only on a local copy of the site.
function academicURL(url){
  const host='https://research.strivezs.com/';
  const preview=location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname);
  return preview && url.startsWith(host)?basePath+'research/index.html'+url.slice(host.length):url;
}
const academicLink=$('.academic-link');
if(academicLink)academicLink.href=academicURL(academicLink.href);

// Persist public links and viewing preferences on this device only.
const memory = new Map();
function stored(key) {
  if (memory.has(key)) return memory.get(key);
  try {return JSON.parse(localStorage.getItem('sz.'+key)) || {}} catch (error) {return {}}
}
function persist(key,value) {
  memory.set(key,value);
  try {localStorage.setItem('sz.'+key,JSON.stringify(value))} catch (error) {
    if (!$('#temporary')) {
      const warning=document.createElement('p');
      warning.id='temporary';warning.setAttribute('role','status');
      warning.textContent='浏览器禁止了本地存储，本次更改仅在当前页面有效。';
      $('header').after(warning);
    }
  }
}

if(!englishHome&&!$('#hero-search')&&stored('language').code==='en'){
  for(const home of $$('.brand, #navigation a[href="index.html"]'))home.href=location.protocol==='file:'?'en/index.html':'en/';
}
const menu=$('#menu-toggle');
if(menu){
  menu.closest('header').classList.add('menu-ready');
  function toggle(open){
    menu.setAttribute('aria-expanded',String(open));
    menu.textContent=open?'×':'☰';
  }
  menu.onclick=()=>toggle(menu.getAttribute('aria-expanded')!=='true');
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){toggle(false);menu.focus()}
  });
  document.addEventListener('click',e=>{if(!menu.closest('header').contains(e.target))toggle(false)});
}
// The first edition and first 20 stream items are static, including without JS.
const downloads=new Map();
function onDemand(file,key,done,status,current=()=>true){
  if(window[key]){done(window[key]);return}
  status.textContent='正在加载…';
  if(!downloads.has(file)){
    downloads.set(file,new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=file;
      s.onload=()=>window[key]?resolve(window[key]):reject();
      s.onerror=reject;
      document.head.append(s);
    }));
  }
  downloads.get(file).then(rows=>{if(current()){status.textContent='';done(rows)}},()=>{
    downloads.delete(file);
    if(current())status.textContent='加载失败，请重试';
  });
}
function element(type,text){
  const node=document.createElement(type);
  if(text!==undefined)node.textContent=text;
  return node;
}
function newsRow([kind,source,title,stamp,excerpt,url]){
  const row=element('details'), head=element('summary'), body=element('p',excerpt+'　');
  row.dataset.kind=kind;row.dataset.source=source;row.dataset.day=stamp.slice(0,10);
  head.append(element('em',source),element('strong',title),element('small',stamp.slice(5)));
  if(url.startsWith('https://')){
    const a=element('a','原文 ↗'),save=element('button','收藏');
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';
    save.className='save-news';save.dataset.url=url;
    body.append(a,document.createTextNode('　'),save);
  }
  row.append(head,body);return row;
}
const edition=$('#edition');
if(edition){
  const first=$('.edition'),status=$('#edition-status');
  const groups={2:['ai','AI 前沿'],3:['finance','金融前沿'],4:['cinema','夜间放映室']};
  edition.onchange=()=>{
    const date=edition.value;
    if(!first)return;
    const show=node=>{$$('.edition').forEach(el=>el.hidden=el!==node);status.textContent=''};
    if(first.dataset.day===date){show(first);return}
    $$('.edition').forEach(el=>el.hidden=true);
    onDemand('editions.js','olderDays',days=>{
      if(!days[date]){status.textContent='暂无当日数据';return}
      const previous=$('#previous-day');
      if(previous)previous.remove();
      const node=element('div');
      node.className='edition';node.id='previous-day';node.dataset.day=date;
      for(const [key,rows] of Object.entries(days[date])){
        const [slug,name]=groups[key],h=element('h3'),a=element('a',name+' →');
        h.className='group-title';a.href=slug+'.html';h.append(a);node.append(h,...rows.map(newsRow));
      }
      first.after(node);show(node);updateStars();
    },status,()=>date===edition.value);
  };
}
const bookmarks=stored('favorites');
// A reader can return via the back/forward cache after starring a different page.
function refreshFavorites(){
  memory.delete('favorites');
  const fresh=stored('favorites');
  for(const url of Object.keys(bookmarks))delete bookmarks[url];
  Object.assign(bookmarks,fresh);
  updateStars();
  document.dispatchEvent(new Event('favorites-changed'));
}
window.addEventListener('pageshow',e=>{if(e.persisted&& !$('#temporary'))refreshFavorites();});
window.addEventListener('storage',e=>{if(e.key==='sz.favorites')refreshFavorites();});
function updateStars(){
  for(const b of $$('.save-edition')){
    const saved=!!bookmarks[b.dataset.path];
    b.textContent=saved?'★ 已收藏':'☆ 收藏本期';
    b.setAttribute('aria-pressed',String(saved));
  }
  for(const b of $$('.save-news')){
    const saved=!!bookmarks[b.dataset.url];
    b.textContent=saved?'★ 已收藏':'☆ 收藏';
    b.setAttribute('aria-pressed',String(saved));
  }
}
document.addEventListener('click',event=>{
  const issue=event.target.closest('.save-edition');
  if(issue){
    const path=issue.dataset.path;
    if(bookmarks[path])delete bookmarks[path];
    else bookmarks[path]=['简报',issue.dataset.title,path,path.slice(-15,-5),''];
    persist('favorites',bookmarks);updateStars();
    document.dispatchEvent(new Event('favorites-changed'));
    return;
  }
  const b=event.target.closest('.save-news');
  if(!b)return;
  const row=b.closest('details,article'),url=b.dataset.url;
  if(bookmarks[url]) delete bookmarks[url];
  else {
    const parent=row.closest('.dispatch'),issue=parent&&parent.querySelector('.save-edition');
    const link=issue&&row.id?issue.dataset.path+'#'+row.id:url;
    bookmarks[url]=[row.dataset.source,row.querySelector('strong').textContent,link,row.dataset.day,'',url];
  }
  persist('favorites',bookmarks);updateStars();
});
updateStars();
if(edition)edition.onchange();

if ($('#szd-items')) {
  const container=$('#szd-items'),tags=$$('#szd-tags button'),hits=$('#hits'),more=$('#next-items');
  const initial=$$('#szd-items details').map(el=>({el,kind:el.dataset.kind,source:el.dataset.source,text:el.textContent.toLowerCase()}));
  const total=Number(container.dataset.total);
  let items=initial,kind='',limit=20;
  function countMatches(count){
    hits.textContent=count?count+' 条':'没有匹配的资讯';
    more.hidden=count<=limit;
    more.textContent='再看 '+Math.max(0,Math.min(20,count-limit))+' 条 ↓';
  }
  function renderRows(){
    const term=$('#keyword').value.trim().toLowerCase(),origin=$('#origin').value;
    let count=0;
    const fragment=document.createDocumentFragment();
    for(const item of items){
      if((kind&&item.kind!==kind)||(origin&&item.source!==origin)||!item.text.includes(term))continue;
      if(++count>limit)continue;
      if(!item.el)item.el=newsRow(item.data);
      fragment.append(item.el);
    }
    container.textContent='';container.append(fragment);
    countMatches(count);updateStars();
  }
  function filterNews(reset=true){
    if(reset)limit=20;
    if(items!==initial||total<=20){renderRows();return}
    onDemand(container.dataset.src,'moreRows',rows=>{
      if(items===initial)items=initial.concat(rows.map(data=>({data,kind:data[0],source:data[1],text:data.slice(1,5).join(' ').toLowerCase()})));
      renderRows();
    },hits);
  }
  tags.forEach(b=>b.onclick=()=>{
    tags.forEach(x=>x.setAttribute('aria-pressed',String(b===x)));
    kind=b.dataset.kind;$('#origin').value='';filterNews();
  });
  $('#keyword').oninput=$('#origin').onchange=()=>filterNews();
  more.onclick=()=>{limit=items===initial?40:limit+20;filterNews(false)};
  countMatches(total);
}

// One public projection per page, shared by the home shelf, catalogue and search.
let noteRequest, noteRows=[], notesPending=false;
function publishedNotes(){
  if(!noteRequest){
    notesPending=true;
    noteRequest=(async()=>{
      if(location.protocol==='file:'||!window.fetch)return null;
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),8000);
      try{
        const response=await fetch('/api/community/notes',{cache:'no-store',redirect:'error',signal:controller.signal});
        if(!response.ok)return null;
        const data=await response.json();
        return data.filter(row=>/^[a-f0-9-]{36}$/.test(row.id)&&Number.isFinite(row.stamp)).map(row=>({
          url:'notes.html?id='+row.id, title:row.title, category:row.category, summary:row.summary||'',
          date:new Date(row.stamp+28800000).toISOString().slice(0,10)
        }));
      }finally{clearTimeout(timer)}
    })().catch(()=>null).then(rows=>{
      notesPending=false;
      noteRows=(rows||[]).map(r=>['文章与笔记',r.title,r.url,r.date,r.category+' '+r.summary]);
      if(window.document&&finder.open)displayMatches();
      return rows;
    });
  }
  return noteRequest;
}

// Build the search index only when the user opens search.
const finder=$('#finder'), searchBox=$('#query');
const scopeNames={'全部':'All','学术':'Research','AI 前沿':'AI','金融前沿':'Finance','夜间放映室':'Screen','文章与笔记':'Notes','实验室':'Lab','收藏':'Saved','简报档案':'Archive','友情链接':'Blogroll','站点':'Site','工具':'Tool'};
const labelFor=key=>englishHome?(scopeNames[key]||key):key;
let scope='全部', matchLimit=25, pending=false;
function displayMatches(){
  const term=searchBox.value.trim().toLowerCase().split(/\s+/);
  const rows=scope==='收藏'?Object.values(bookmarks).reverse():noteRows.concat(window.siteIndex||[]);
  const results=rows.filter(r=>(scope==='全部'||scope==='收藏'||scope===r[0])&&term.every(t=>(labelFor(r[0])+' '+r[0]+' '+r[1]+' '+r[3]+' '+r[4]).toLowerCase().includes(t)));
  const list=$('#matches');
  list.textContent='';
  if(!results.length)list.textContent=englishHome?(pending||notesPending?'Loading…':'No matches'):scope==='收藏'?'没有符合条件的收藏':pending||notesPending?'正在载入…':'没有匹配结果';
  for(const [group,title,url,when,,key] of results.slice(0,matchLimit)){
    const row=document.createElement('div'), a=document.createElement('a'), by=document.createElement('small');
    const external=url.startsWith('https://');
    if(!external&&!/^((ai|finance)-(daily|weekly|monthly)-\d{4}-\d{2}-\d{2}\.html(?:#story-\d+)?|briefs\.html|timeline\.html|notes\.html(?:\?id=[a-f0-9-]{36})?|lab-[a-z]+\.html|friends\.html|research\.html#p-[\w-]+|20\d\d\/\d\d\/\d\d\/[^/]+\/index\.html)$/.test(url)) continue;
    a.href=external?academicURL(url):basePath+url;
    if(external){a.target='_blank';a.rel='noopener noreferrer'}
    by.textContent=labelFor(group)+' · '+labelFor(when)+(englishHome&&!external?' · In Chinese':'');
    a.append(by,document.createTextNode(title+(external?' ↗':'')));
    a.onclick=()=>finder.close();
    row.append(a);
    if(scope==='收藏'){
      const remove=document.createElement('button');remove.textContent=englishHome?'Remove':'移除';
      remove.onclick=()=>{delete bookmarks[key||url];persist('favorites',bookmarks);updateStars();displayMatches();document.dispatchEvent(new Event('favorites-changed'))};
      row.append(remove);
    }
    list.append(row);
  }
  if(results.length>matchLimit){
    const more=document.createElement('button');more.textContent=englishHome?'Show more ↓':'显示更多 ↓';
    more.onclick=()=>{matchLimit+=25;displayMatches()};
    list.append(more);
  }
}
function setScope(next) {
  scope=next;matchLimit=25;
  if(scope==='全部'||scope==='文章与笔记')publishedNotes();
  $$('#scope button').forEach(b=>b.setAttribute('aria-pressed',String(labelFor(scope)===b.textContent)));
  if(scope!=='收藏'&&!window.siteIndex&&!pending){
    pending=true;
    const script=document.createElement('script');script.src=basePath+'search-index.js';
    script.onload=()=>{pending=false;displayMatches()};
    script.onerror=()=>{pending=false;$('#matches').textContent=englishHome?'Search is unavailable. Please try again.':'索引载入失败，请重新打开搜索。'};
    document.head.append(script);
  }
  displayMatches();$('#matches').scrollTop=0;
}
for(const name of ['全部','学术','AI 前沿','金融前沿','夜间放映室','文章与笔记','实验室','收藏']){
  const b=document.createElement('button');b.textContent=labelFor(name);
  b.onclick=()=>setScope(name);$('#scope').append(b);
}
function find(group='全部'){
  if(!finder.open)finder.showModal();
  searchBox.value='';setScope(group);searchBox.focus();
}
$('#find').onclick=()=>find();
$('#saved').onclick=()=>find('收藏');
$('#quit').onclick=()=>finder.close();
searchBox.oninput=()=>setScope(scope);
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();find()}
});

for(const picker of $$('.issue-picker')) picker.onchange=()=>{
  location.href=picker.value;
};

if ($('#hero-search')) {
  const season=$('#season'),companion=$('.companion'),menu=$('#lumi-menu');
  const choice=stored('scene');
  function scene(){
    const month=new Date().getMonth();
    $('.cover').dataset.season=season.value||['winter','spring','summer','autumn'][Math.floor((month+1)%12/3)];
    companion.hidden=!!choice.hidden;
    $('#restore').hidden=!choice.hidden;
  }
  season.value=choice.season||'';
  season.onchange=()=>{choice.season=season.value;persist('scene',choice);scene()};
  function toggleMenu(open){
    menu.hidden=!open;$('#lumi').setAttribute('aria-expanded',String(open));
    if(open){
      const notes=$$('.story[href^="20"]');
      if(notes.length)$('#lucky').href=notes[Math.floor(Math.random()*notes.length)].href;
    }
  }
  $('#lumi').onclick=()=>toggleMenu(menu.hidden);
  $('#lumi-close').onclick=()=>toggleMenu(false);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)});
  document.addEventListener('click',e=>{if(!companion.contains(e.target))toggleMenu(false)});
  $('#lumi-hide').onclick=$('#restore').onclick=()=>{
    choice.hidden=!choice.hidden;persist('scene',choice);toggleMenu(false);scene();
  };
  scene();
  $('#hero-search').onclick=()=>find();
  if(!/Mac|iPhone|iPad/.test(navigator.platform))$('#hero-search kbd').textContent='Ctrl K';
  const motion=$('#motion'), lights=$('.lights');
  const preference=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  let override=stored('motion').enabled;
  function animate(on){
    lights.hidden=!on;
    $('.cover').classList.toggle('playing',on);
    motion.setAttribute('aria-pressed',String(on));
    motion.textContent=on?'Ⅱ':'▷';
    motion.title=englishHome?(on?'Pause animation':'Play animation'):on?'暂停动画':'开启动画';
    motion.setAttribute('aria-label',motion.title);
  }
  function applyMotion(){
    animate(typeof override==='boolean'?override:!(preference && preference.matches));
  }
  applyMotion();
  if(preference && preference.addEventListener)preference.addEventListener('change',applyMotion);
  else if(preference && preference.addListener)preference.addListener(applyMotion);
  motion.onclick=()=>{
    override=lights.hidden;
    persist('motion',{enabled:override});
    applyMotion();
  };
  function switcher(attr,show){
    const buttons=$$('[data-'+attr+']');
    for(const b of buttons)b.onclick=()=>{
      buttons.forEach(t=>t.setAttribute('aria-pressed',String(t===b)));
      show(b.dataset[attr]);
    };
  }
  switcher('period',p=>{
    $$('.pair').forEach(row=>row.hidden=row.dataset.pair!==p);
    $('#briefs .archive-link').href=basePath+'briefs.html?period='+p;
  });
  const stories=$$('.story'), reading=$('#reading');
  function selectStories(mode){
    const order=stories.slice();
    if(mode==='random'){
      for(let j=order.length-1;j>0;j--){
        const k=Math.floor(Math.random()*(j+1));
        [order[j],order[k]]=[order[k],order[j]];
      }
    }
    order.forEach((a,i)=>{
      a.hidden=mode==='pick'?a.dataset.pick!=='1':i>=5;
      reading.append(a);
    });
    $('#shuffle').hidden=mode!=='random';
  }
  switcher('mode',selectStories);
  if($('#shuffle'))$('#shuffle').onclick=()=>selectStories('random');
  for(const b of $$('.keywords button'))b.onclick=()=>{
    find('文章与笔记');searchBox.value=b.dataset.tag;displayMatches();
  };
}

// All stories are server-rendered. The reading guide is an optional enhancement.
if ($('.dispatch')) {
  const guide=$('.reader-nav'),button=guide.querySelector('button'),pop=$('#toc-pop');
  const meter=$('.read-progress i'),body=$('.issue-body');
  const links=$$('.toc a');
  const markers=links.map(a=>$(a.hash));
  const twins=$$('#toc-pop a');
  let ticking=false,active=-1;
  function openToc(on){
    pop.hidden=!on;
    button.setAttribute('aria-expanded',String(on));
  }
  button.onclick=()=>openToc(pop.hidden);
  document.addEventListener('click',e=>{if(!button.contains(e.target))openToc(false)});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!pop.hidden){openToc(false);button.focus()}
  });
  function updateReading(){
    const box=body.getBoundingClientRect();
    const available=window.innerHeight-65;
    const ratio=(65-box.top)/Math.max(1,box.height-available);
    meter.style.transform='scaleX('+Math.min(1,Math.max(0,ratio))+')';
    let current=0;
    markers.forEach((el,i)=>{if(el.getBoundingClientRect().top<=85)current=i});
    if(current!==active){
      links.forEach((a,i)=>[a,twins[i]].forEach(link=>{
        if(i===current)link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      }));
      active=current;
    }
    ticking=false;
  }
  function scheduleReading(){
    if(!ticking){ticking=true;window.setTimeout(updateReading,16)}
  }
  updateReading();
  window.addEventListener('scroll',scheduleReading,{passive:true});
  window.addEventListener('resize',scheduleReading);
}

if ($('.source-image')) {
  const viewer=element('dialog'),photo=element('img'),bar=element('div');
  const caption=element('span'),original=element('a','查看原尺寸 ↗'),close=element('button','×');
  viewer.id='photo-viewer';viewer.setAttribute('aria-label','查看报道配图');
  close.setAttribute('aria-label','关闭大图');bar.className='photo-bar';
  original.target='_blank';original.rel='noopener';
  bar.append(caption,original,close);viewer.append(photo,bar);$('#szd').append(viewer);
  close.onclick=()=>viewer.close();
  viewer.onclick=e=>{if(e.target===viewer)viewer.close()};
  photo.onerror=()=>{if(viewer.open)viewer.close()};
  for(const a of $$('.zoom-image')){
    const img=a.querySelector('img');
    const failed=()=>{a.closest('figure').hidden=true};
    img.addEventListener('error',failed);
    if(img.complete&&!img.naturalWidth)failed();
    a.onclick=e=>{
      if(!viewer.showModal||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      photo.alt=caption.textContent=img.alt;
      photo.src=original.href=a.href;
      viewer.showModal();close.focus();
    };
    const expand=a.closest('figure').querySelector('.photo-expand');
    if(expand)expand.onclick=a.onclick;
  }
}

if ($('#friend-form')) {
  async function copyDetails(field,status){
    field.hidden=true;
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent='已复制';
    } catch {
      field.hidden=false;
      field.select();
      status.textContent='请手动复制下方内容';
    }
  }
  $('#copy-site').onclick=()=>copyDetails($('#site-info'),$('#site-status'));
  const form=$('#friend-form');
  let widget=null,token='',challengeReady=true;
  const status=$('#draft-status');
  const publicForm=location.origin==='https://strivezs.com'&&window.fetch&&window.isSecureContext;
  if(publicForm){
    challengeReady=false;
    fetch('/api/community/form',{credentials:'omit',cache:'no-store'}).then(r=>{
      if(!r.ok)throw Error();
      return r.json();
    }).then(config=>{
      if(!config.sitekey){challengeReady=true;return;}
      const script=document.createElement('script');
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onerror=()=>{status.textContent='验证组件不可用，可先复制资料留存。';};
      script.onload=()=>{
        widget=window.turnstile.render('#verification',{
          sitekey:config.sitekey,action:'apply',size:'flexible',
          callback:value=>{token=value;challengeReady=true;status.textContent='';},
          'expired-callback':()=>{token='';challengeReady=false;},
          'error-callback':()=>{token='';challengeReady=false;status.textContent='验证失败，请刷新重试。';}
        });
      };
      document.head.appendChild(script);
    }).catch(()=>{status.textContent='暂时无法读取验证设置，可复制资料后再试。';});
  }
  form.oninput=e=>{
    e.target.setCustomValidity('');
    $('#draft-status').textContent='';
    $('#draft-text').hidden=true;
    $('#draft-text').value='';
  };
  function details(){
    const lines=[],data={website:$('#friend-website').value};
    for(const field of form.querySelectorAll('label input,label textarea')){
      const value=field.value.trim();
      if(field.required&&!value)field.setCustomValidity('请填写此项');
      if(field.type==='url'&&value&&!/^https?:\/\/[^/\s]+/i.test(value))field.setCustomValidity('请填写完整的 http 或 https 地址');
      if(!field.reportValidity())return;
      data[field.id.slice(7)]=value;
      if(value)lines.push(field.parentNode.firstChild.textContent.trim()+'　'+value);
    }
    $('#draft-text').value=lines.join('\n');
    return data;
  }
  $('#copy-draft').onclick=()=>{
    if(details())copyDetails($('#draft-text'),$('#draft-status'));
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('[type=submit]'),msg=$('#draft-status');
    if(submit.disabled)return;
    const data=details();
    if(!data)return;
    if(location.origin!=='https://strivezs.com'||!window.fetch){
      msg.textContent='请在主站提交，也可先复制申请资料。';
      return;
    }
    if(!challengeReady){msg.textContent='请先完成安全验证，若未显示请刷新页面。';return;}
    if(token)data.token=token;
    const controls=Array.from(form.elements);
    controls.forEach(item=>item.disabled=true);
    msg.textContent='正在提交…';
    try{
      const reply=await fetch('/api/community/apply',{method:'POST',credentials:'omit',
        referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      if(reply.status===403){msg.textContent='请刷新页面并重新完成安全验证。';return;}
      if(reply.status===429){msg.textContent='请勿重复申请，同一网站 24 小时内限提交一次。';return;}
      if(reply.status===400){msg.textContent='请检查网址、站标和简介，使用单行文字。';return;}
      if(!reply.ok||!(await reply.json()).received)throw Error();
      form.reset();
      $('#draft-text').hidden=true;
      msg.textContent='申请已收到，等待站长审核。';
    }catch{
      msg.textContent='暂时无法确认提交结果，请复制资料留存，稍后再试。';
    }finally{
      controls.forEach(item=>item.disabled=false);
      if(widget!==null){token='';challengeReady=false;window.turnstile.reset(widget);}
    }
  };
}
for(const img of $$('.story img,.feature img')){
  const hideImage=()=>img.remove();
  img.addEventListener('error',hideImage);
  if(img.complete&&!img.naturalWidth)hideImage();
}

// Preserve the static list on network errors. Only approved records are returned here.
(function(){
  const strip=$('.friend-strip>div'),grid=$('.friend-grid');
  if((!strip&&!grid)||location.origin!=='https://strivezs.com'||!window.fetch||!window.isSecureContext)return;
  async function update(){
    const reply=await fetch('/api/community/friends',{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!reply.ok)return;
    const items=await reply.json();
    if(!Array.isArray(items))return;
    const nodes=document.createDocumentFragment();
    for(const item of items.slice(0,strip?4:100)){
      const url=new URL(item.url);
      if(url.protocol!=='https:')continue;
      const a=document.createElement('a'),image=document.createElement('img');
      a.href=url.href;a.className=strip?'strip-friend':'friend-card';a.target='_blank';a.rel='noopener noreferrer';
      image.width=image.height=strip?30:48;image.loading='lazy';image.alt='';image.referrerPolicy='no-referrer';
      image.src=item.logo==='omega.png'||/^https:\/\//.test(item.logo)?item.logo:'mark.svg';
      image.onerror=()=>{image.onerror=null;image.src='mark.svg';};
      a.append(image);
      if(strip)a.append(document.createTextNode(item.name));
      else{
        const heading=element('span',''),intro=element('span',item.bio);
        heading.className='friend-name';intro.className='friend-intro';
        heading.append(element('strong',item.name),element('small',url.hostname));
        a.append(heading,intro);
      }
      const go=element('span','↗');go.setAttribute('aria-hidden','true');
      if(!strip)go.className='friend-go';
      a.append(go);nodes.append(a);
    }
    const target=strip||grid;target.textContent='';target.append(nodes);
    if(grid)$('#friends-title small').textContent=items.length;
  }
  if(strip&&window.IntersectionObserver){
    const observer=new IntersectionObserver(entries=>{
      if(entries[0].isIntersecting){observer.disconnect();update().catch(()=>{});}
    });
    observer.observe(strip);
  }else update().catch(()=>{});
})();

// Charts use the observations embedded at build time. No live price requests.
(function(){
  const cards=$$('#markets .ticker'), chart=$('#series-plot'), slider=$('#plot-date');
  if (!cards.length || !chart) return;
  const ranges=$$('#markets [data-range]'), link=$('#plot-link');
  let active=cards[0], days=30, rows, coords, cursor, dot;
  const number=(v)=>v.toLocaleString('zh-CN',{minimumFractionDigits:+active.dataset.precision,maximumFractionDigits:+active.dataset.precision});
  function svg(tag,attrs) {
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.keys(attrs).forEach(k=>el.setAttribute(k,attrs[k]));
    chart.appendChild(el);
    return el;
  }
  function select(j){
    const [stamp,v]=rows[j], [x,y]=coords[j], unit=active.dataset.unit;
    const a=rows[0][1], change=unit==='%'?(v-a)*100:a?(v-a)*100/Math.abs(a):null;
    const amount=change===null?'—':(change>0?'+':'')+change.toFixed(unit==='%'?0:2)+(unit==='%'?' bp':'%');
    $('#plot-value').textContent=stamp+'　'+number(v)+' '+unit+'　较区间首日 '+amount;
    slider.value=j;
    slider.setAttribute('aria-valuetext',stamp+' '+number(v)+' '+unit);
    cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);
    dot.setAttribute('cx',x);dot.setAttribute('cy',y);
  }
  function draw(){
    const data=active.dataset, full=JSON.parse(data.series);
    const cutoff=Date.parse(full[full.length-1][0])-(days-1)*86400000;
    rows=full.filter(r=>Date.parse(r[0])>=cutoff);
    const values=rows.map(r=>r[1]), lo=Math.min(...values), hi=Math.max(...values);
    coords=values.map((v,j)=>[rows.length===1?420:6+828*j/(rows.length-1),hi===lo?90:166-(v-lo)*152/(hi-lo)]);
    cards.forEach(c=>c.setAttribute('aria-pressed',String(c===active)));
    ranges.forEach(c=>c.setAttribute('aria-pressed',String(+c.dataset.range===days)));
    $('#instrument').textContent=data.name;
    $('#plot-span').textContent=rows[0][0]+' — '+rows[rows.length-1][0]+' · '+rows.length+' 个观测日';
    link.href=data.url;link.textContent=data.src+' ↗';
    chart.textContent='';
    chart.setAttribute('aria-label',data.name+'，区间最低 '+number(lo)+'，最高 '+number(hi));
    [14,90,166].forEach(y=>svg('line',{x1:6,x2:834,y1:y,y2:y,stroke:'var(--line)','stroke-dasharray':'4 5'}));
    svg('polygon',{points:'6,176 '+coords.join(' ')+' 834,176',fill:'currentColor',opacity:'.055'});
    svg('polyline',{points:coords.join(' '),fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'});
    cursor=svg('line',{y1:0,y2:180,stroke:'currentColor','stroke-dasharray':'3 3'});
    dot=svg('circle',{r:5,fill:'currentColor'});
    slider.max=rows.length-1;
    select(rows.length-1);
    $('#markets .plot').hidden=false;
  }
  slider.oninput=()=>select(+slider.value);
  chart.onpointermove=chart.onclick=event=>{
    const rect=chart.getBoundingClientRect();
    const pos=((event.clientX-rect.left)/rect.width*840-6)/828;
    select(Math.round(Math.min(1,Math.max(0,pos))*(rows.length-1)));
  };
  ranges.forEach(button=>button.onclick=()=>{days=+button.dataset.range;draw()});
  cards.forEach(button=>button.onclick=()=>{active=button;draw()});
  draw();
})();
