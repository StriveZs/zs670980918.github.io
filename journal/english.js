(()=>{
  const essay=document.querySelector('.essay');
  if(essay)window.noteReading.attach(essay,true);
  const filters=document.querySelector('.en-filter');
  if(!filters)return;
  const rows=Array.from(document.querySelectorAll('.en-row'));
  const notice=document.createElement('span'),more=document.createElement('button');
  notice.setAttribute('role','status');filters.append(notice);
  more.className='en-more';more.textContent='Show more ↓';
  document.querySelector('.en-list').after(more);
  const params=new URLSearchParams(location.search);
  const inputs=[...filters.querySelectorAll('input,select')];
  for(const input of inputs){
    const key=input.id.replace('en-','')||(input.tagName==='INPUT'?'q':'topic');
    input.dataset.param=key;
    input.value=params.get(key)||'';
    if(input.selectedIndex===-1)input.selectedIndex=0;
  }
  let limit=18;
  function draw(){
    const terms=inputs[0].value.trim().toLowerCase().split(/\s+/);
    let count=0;
    for(const row of rows){
      const match=inputs.slice(1).every(select=>!select.value||row.dataset.topic.includes(select.value))
        && terms.every(t=>row.textContent.toLowerCase().includes(t));
      row.hidden=!match||++count>limit;
    }
    notice.textContent=count?count+' results':'No matches';
    more.hidden=count<=limit;
  }
  filters.oninput=()=>{
    const p=new URLSearchParams();
    for(const input of inputs)if(input.value)p.set(input.dataset.param,input.value);
    if(location.protocol!=='file:')history.replaceState(null,'',location.pathname+(p.size?'?'+p:'')+location.hash);
    limit=18;draw();
  };
  more.onclick=()=>{limit+=24;draw()};
  draw();
})();
