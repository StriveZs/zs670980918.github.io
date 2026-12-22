(() => {
  if($('#board-filter')){
    const input=$('#board-filter'),buttons=$$('[data-board]');
    function filter(){
      const words=input.value.trim().toLowerCase().split(/\s+/);
      let shown=0;
      for(const el of $$('.board:not([hidden]) article')){
        el.hidden=!words.every(w=>el.textContent.toLowerCase().includes(w));
        if(!el.hidden)shown++;
      }
      $('#board-empty').hidden=!!shown;
    }
    function openBoard(){
      const name=buttons.some(b=>b.dataset.board===location.hash.slice(1))?location.hash.slice(1):'papers';
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.board===name)));
      $$('.board').forEach(x=>x.hidden=x.id!==name);
      input.value='';filter();
    }
    for(const b of buttons)b.onclick=()=>{
      try{history.pushState(null,'','#'+b.dataset.board)}catch{location.hash=b.dataset.board}
      openBoard();
    };
    input.oninput=filter;window.addEventListener('popstate',openBoard);openBoard();
  }
  if($('.bench')){
    function calc(){
      const n=id=>Number($('#'+id).value);
      const invalid=area=>$$(area+' input').some(f=>!f.value||!f.validity.valid||Number(f.value)>1e12);
      if($('#cost')){
      const cost=(n('tokens-in')*n('price-in')+n('tokens-out')*n('price-out'))/1e6;
      const bad=invalid('#cost');
      $('#bill').textContent=bad?'请检查输入':(cost*n('calls')*30).toFixed(4)+' '+$('#currency').value;
      $('#unit').textContent=bad?'请填写非负数，请求次数至少为 1。':'每次 '+cost.toFixed(6)+' · 每天 '+(cost*n('calls')).toFixed(4);
      }else if($('#memory')){
      const weights=n('params')*1e9*n('bits')/8/2**30;
      const cache=4*n('layers')*n('kv')*n('width')*n('length')/2**30;
      const err=invalid('#memory');
      $('#vram').textContent=err?'请检查输入':(weights+cache).toFixed(2)+' GiB';
      $('#parts').textContent=err?'参数应为正数。':'权重 '+weights.toFixed(2)+' GiB · KV '+cache.toFixed(2)+' GiB';
      }
    }
    for(const field of $$('.instrument input,.instrument select'))field.oninput=field.onchange=calc;
    calc();
    if(!$('#arxiv'))return;
    function guide(){
      const m=$('#arxiv').value.trim().match(/^(?:https?:\/\/(?:www\.)?arxiv\.org\/(?:pdf|abs)\/|arxiv:\s*)?(\d{4}\.\d{4,5})(v\d+)?(?:\.pdf)?$/i);
      const box=$('#paper-links');box.textContent='';
      $('#copy-guide').textContent='复制提纲';$('#copy-guide').disabled=!m;
      $('#guide').value='';
      if(!m){box.textContent='请输入形如 2612.29238 的编号或 arxiv.org 链接。';return}
      const id=m[1]+(m[2]||'');
      for(const [label,url] of [['摘要','https://arxiv.org/abs/'+id],['PDF','https://arxiv.org/pdf/'+id],['社区讨论','https://huggingface.co/papers/'+m[1]]]){
        const a=document.createElement('a');a.href=url;a.textContent=label+' ↗';a.rel='noopener noreferrer';a.target='_blank';box.append(a);
      }
      $('#guide').value='请阅读我提供的 arXiv:'+id+' 原文，用中文概括研究问题、关键假设和方法。列出最强基线、数据集、核心指标及表格编号。检查消融实验能否支持作者结论，区分实验证据与推断。最后给出最小复现步骤和两条局限。无法取得原文或证据不足时请明确说明。';
    }
    $('#arxiv').oninput=guide;guide();
    $('#copy-guide').onclick=async()=>{
      try{await navigator.clipboard.writeText($('#guide').value);$('#copy-guide').textContent='已复制'}
      catch{$('#guide').select();$('#copy-guide').textContent='提纲已选中，请按 ⌘/Ctrl+C'}
    };
  }
})();
