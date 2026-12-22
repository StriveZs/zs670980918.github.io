const days='一二三四五六日', platforms=$$('#szd-sites button');
const follows=stored('following');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
let site=0, day=Math.max(0,weekDates.indexOf(today)), expanded=false;
const pinned=$('#pinned');
function create(tag,text=''){
  const element=document.createElement(tag);element.textContent=text;return element;
}
function keyFor(name,links){
  const match=links.find(([label])=>/番组计划|作品页/.test(label));
  return match?match[1]:'name:'+name;
}
function entries(index){
  const all=schedule[site][index];
  return pinned.checked?all.filter(([,name,,links])=>follows[keyFor(name,links)]):all;
}
function calendar(){
  platforms.forEach((b,i)=>b.setAttribute('aria-pressed',String(site===i)));
  $$('#szd-week button').forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(i===day));
    b.setAttribute('aria-label',weekDates[i]+' 星期'+days[i]+'，'+entries(i).length+' 部');
    b.classList.toggle('following',schedule[site][i].some(([,name,,links])=>follows[keyFor(name,links)]));
  });
  const rows=entries(day),shows=$('#szd-shows');
  shows.textContent='';
  if(!rows.length)shows.textContent=pinned.checked?'当天没有已追番剧，日期下方的小圆点表示有追番。':'该日暂无排期数据';
  for(const [time,name,episode,links] of rows.slice(0,expanded?rows.length:6)){
    const cell=create('summary'),txt=create('span',name);cell.className='show';
    if(episode)txt.append(create('small',episode));
    const k=keyFor(name,links);
    cell.append(create('time',time),txt);
    const item=create('details'),options=create('div');options.className='options';
    for(const [label,url] of links){
      if(!url.startsWith('https://'))continue;
      const a=create('a',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';options.append(a);
    }
    const follow=create('button'),progress=create('input'),label=create('label','看到第 ');
    progress.type='number';progress.min='0';progress.max='9999';progress.value=follows[k]?.at||0;
    progress.setAttribute('aria-label',name+' 已看集数');
    label.append(progress,document.createTextNode(' 集'));
    function sync(){
      follow.textContent=follows[k]?'取消追番':'＋ 追番';
      label.hidden=!follows[k];
      txt.classList.toggle('tracked',!!follows[k]);
    }
    follow.onclick=()=>{
      if(follows[k])delete follows[k];
      else follows[k]={name,at:Number(progress.value)};
      persist('following',follows);
      if(pinned.checked){calendar();return}
      sync();$('#szd-week').children[day].classList.toggle('following',rows.some(([,n,,l])=>follows[keyFor(n,l)]));
    };
    progress.onchange=()=>{
      const at=Number(progress.value);
      if(Number.isInteger(at)&&at>=0&&at<=9999) {follows[k]={name,at};persist('following',follows)}
      progress.value=follows[k]?.at||0;
    };
    sync();options.append(follow,label);item.append(cell,options);shows.append(item);
  }
  $('#szd-more').hidden=rows.length<=6;
  $('#szd-more').textContent=expanded?'收起 ↑':'全部 '+rows.length+' 部 ↓';
  $('#szd-note').textContent=(site?'哔哩哔哩上架':'常规周播推算')+' · 北京时间 · 点番名追番或查看平台';
}
weekDates.forEach((date,i)=>{
  const b=create('button','周'+days[i]);b.append(create('strong',date.slice(8)));
  if(date===today)b.setAttribute('aria-current','date');
  b.onclick=()=>{day=i;expanded=false;calendar()};$('#szd-week').append(b);
});
platforms.forEach((b,i)=>b.onclick=()=>{site=i;expanded=false;calendar()});
$('#szd-more').onclick=()=>{expanded=!expanded;calendar()};
pinned.onchange=()=>{expanded=false;calendar()};
calendar();
