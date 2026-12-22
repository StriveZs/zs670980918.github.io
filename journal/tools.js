(() => {
  function download(name,content,type='text/plain'){
    const a=document.createElement('a');
    a.download=name;a.href=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async function copy(el,status){
    try{await navigator.clipboard.writeText(el.value);status.textContent='已复制'}
    catch{el.select();status.textContent='已选中，请按 ⌘/Ctrl+C 复制'}
  }

  if($('#comparisons')){
    const host=$('#comparisons'), fields=['name','source','problem','method','data','scores','limits'];
    const column=(card,key)=>card.querySelector('.'+key);
    const read=(card,key)=>column(card,key).value.trim();
    const cards=()=>$$('#comparisons .note');
    const examples=[
      ['COOK-E · 人机协作评测','Are current embodied policies ready to collaborate with real humans? We introduce COOK-E (COllaborative Open Kitchen-Evaluation), an HRC benchmark comprising five long-horizon kitchen tasks designed to capture the diverse challenges of real-world collaboration.',
       '机器人在共享厨房中能否与人高效协作？','用五项长时厨房任务评估协作，结合视觉语言模型与状态引擎模拟协作伙伴。','COOK-E · 仿真与真实厨房','论文报告，人机组合平均表现低于人类独立完成。关注完成率、协作效率与人的负担。','需要同时核对操作精度、规划能力和推理延迟。'],
      ['PEAR-Go · 机器人使用效率','We propose PEAR-Go, an efficient post-training method that improves RUA capabilities while substantially reducing training costs. On LIBERO, PEAR-Go reduces training costs by over 80% and inference token costs by 78%, while improving success rates from 73.4% to 76.5%.',
       '如何降低机器人智能体的训练与推理成本？','拆分可验证的原子任务，设置推理预算奖励，并移除已完成子任务的上下文。','LIBERO · RoboLab','LIBERO 成功率从 73.4% 升至 76.5%，推理 Token 成本下降 78%。','核对任务分解方式与推理预算，避免跨基准直接比较成功率。']
    ];
    function refresh(){
      const list=cards();
      host.style.setProperty('--papers',String(list.length));
      list.forEach((c,i)=>{
        c.querySelector('b').textContent='论文 '+String.fromCharCode(65+i);
        column(c,'remove').disabled=list.length<=2;
      });
      $('#add-paper').disabled=list.length>=4;
      const sets=list.map(c=>read(c,'data').toLowerCase().split(/[,，、;；·\n/]+/).map(x=>x.trim()).filter(Boolean));
      const shared=sets[0].filter(x=>sets.every(t=>t.includes(x)));
      $('#findings').textContent=shared.length?'共同评测环境 · '+shared.join('、')+'。请继续核对数据划分和指标口径。':'尚未找到同名的共同评测环境，请勿直接比较数值高低。';
    }
    function fill(card,values,id=''){
      fields.forEach((key,i)=>column(card,key).value=values[i]||'');
      card.dataset.id=id;
      const original=column(card,'original');original.hidden=!id;
      if(id)original.href='https://arxiv.org/abs/'+id;
      else original.removeAttribute('href');
      refresh();
    }
    function extract(card){
      const text=read(card,'source');
      const sentences=text.split(/(?:[。！？]|\.\s+|\n+)/).map(x=>x.trim()).filter(Boolean);
      const lines={
        problem:sentences[0]||'',
        method:sentences.find(x=>/提出|采用|引入|propose|introduce|present|develop/i.test(x))||'',
        data:[...new Set(text.match(/\b(?:ImageNet|COCO|CIFAR-?\d+|DTU|ScanNet|KITTI|MMLU|GSM8K|LIBERO|RoboLab|HumanEval|VQAv2|MMMU|ShapeNet|NUSCENES)\b/gi)||[])].join(' · '),
        scores:sentences.filter(x=>/\d\s*%|PSNR|SSIM|LPIPS|FID\b|accuracy|成功率|准确率/i.test(x)).slice(0,3).join('。'),
        limits:sentences.find(x=>/局限|不足|仍需|limitation|however|fails to/i.test(x))||''
      };
      for(const [key,val] of Object.entries(lines))if(!read(card,key))column(card,key).value=val;
      refresh();
    }
    function add(values=[],id=''){
      if(cards().length>=4)return;
      const card=$('#paper-form').content.firstElementChild.cloneNode(true);
      host.append(card);
      column(card,'remove').onclick=()=>{if(cards().length>2){card.remove();refresh()}};
      column(card,'data').oninput=refresh;
      column(card,'extract').onclick=()=>extract(card);
      const select=column(card,'pool');
      select.onchange=()=>{
        const option=select.options[select.selectedIndex];
        fill(card,[option.dataset.title,option.dataset.summary],option.value);
        extract(card);
      };
      fill(card,values,id);
    }
    function reset(demo){
      host.textContent='';
      add(demo?examples[0]:[],demo?'2612.27404':'');
      add(demo?examples[1]:[],demo?'2612.29072':'');
    }
    $('#add-paper').onclick=()=>add();
    $('#demo').onclick=()=>reset(true);
    $('#clear-papers').onclick=()=>reset(false);
    $('#save-papers').onclick=()=>{
      const safe=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/\|/g,'\\|').replace(/\n/g,'<br>');
      const list=cards(),names=['论文','原文摘录','问题','方法','数据集','实验结果','局限与复现'];
      const lines=fields.map((k,i)=>'| '+names[i]+' | '+list.map(c=>safe(read(c,k))||'—').join(' | ')+' |');
      lines.splice(1,0,'|'+(' --- |').repeat(list.length+1));
      lines.push('| 原文 | '+list.map(c=>c.dataset.id?'https://arxiv.org/abs/'+c.dataset.id:'—').join(' | ')+' |');
      download('comparison.md','# 论文对比\n\n'+lines.join('\n')+'\n\n'+safe($('#findings').textContent));
    };
    reset(true);
  }

  if($('#raw')){
    const raw=$('#raw'),result=$('#clean'),status=$('#bib-status');
    // Preserve balanced braces and quoted LaTeX verbatim. Reject unsupported expressions.
    function parse(text){
      let pos=0;
      const entries=[];
      function fail(why){throw Error('第 '+text.slice(0,pos).split('\n').length+' 行 · '+why)}
      function skip(){
        while(pos<text.length){
          if(/\s/.test(text[pos]))pos++;
          else if(text[pos]==='%'){while(pos<text.length&&text[pos]!=='\n')pos++}
          else break;
        }
      }
      function match(rx,msg){
        skip();rx.lastIndex=pos;
        const m=rx.exec(text);if(!m)fail(msg);
        pos=rx.lastIndex;return m[0];
      }
      function value(){
        skip();
        if(text[pos]==='"'||text[pos]==='{'){
          const start=pos,quote=text[pos++]==='"';
          let depth=quote?0:1;
          while(pos<text.length){
            const ch=text[pos++];
            if(ch==='\\'){pos++;continue}
            if(ch==='{')depth++;
            if(ch==='}')depth--;
            if(depth<0)fail('括号不配对');
            if(depth===0&&ch===(quote?'"':'}'))return text.slice(start,pos);
          }
          fail('字段的引号或花括号未闭合');
        }
        return match(/(?:[0-9]+|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/iy,'请用花括号包住文本，暂不处理宏');
      }
      skip();
      while(pos<text.length){
        const type=match(/@[a-z]+/iy,'需要 @ 开头的条目').toLowerCase();
        if(['@string','@preamble','@comment'].includes(type))fail('请单独保留宏、前言及注释');
        const close=match(/[({]/y,'缺少左括号')==='('?')':'}';
        const key=match(/[^\s,{}()]+/y,'缺少引用键');
        match(/,/y,'引用键后需要逗号');skip();
        const fields=new Map();
        while(text[pos]!==close){
          const field=match(/[\w-]+/y,'缺少字段或结束括号').toLowerCase();
          if(fields.has(field))fail('字段重复 '+field);
          if(['crossref','xdata','xref'].includes(field))fail('暂不处理交叉引用');
          match(/=/y,'字段后需要等号');fields.set(field,value());skip();
          if(text[pos]===','){pos++;skip()}else if(text[pos]!==close)fail('缺少逗号或含有不支持的拼接表达式');
        }
        if(!fields.size)fail('文献没有字段');
        entries.push({type,key,fields});pos++;skip();
      }
      if(!entries.length)fail('请先粘贴文献');
      return entries;
    }
    function invalidate(){
      result.value='';status.textContent='';$('#bib-copy').disabled=$('#bib-save').disabled=true;
    }
    function tidy(){
      invalidate();
      try{
        const list=parse(raw.value),out=[],seen=new Map(),keys=new Set(),notes=[];
        const plain=(r,f)=>(r.fields.get(f)||'').replace(/[{}"]/g,'').trim().toLowerCase();
        for(const r of list){
          const doi=plain(r,'doi').replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/,'');
          const title=plain(r,'title').replace(/\s+/g,' '),year=plain(r,'year');
          const id=doi?'doi:'+doi:title&&year?'title:'+title+'|'+year:'';
          if($('#dedup').checked&&id&&seen.has(id)){
            const old=seen.get(id);
            const conflicts=[];
            for(const [k,v] of r.fields){
              if(!old.fields.has(k))old.fields.set(k,v);
              else if(plain(old,k)!==plain(r,k))conflicts.push(k);
            }
            notes.push(r.key+' → '+old.key+(conflicts.length?'（保留首条的 '+conflicts.join('、')+'）':''));
            continue;
          }
          const initial=r.key;let num=2;
          while(keys.has(r.key))r.key=initial+'_'+num++;
          if(initial!==r.key)notes.push(initial+' → '+r.key);
          keys.add(r.key);seen.set(id,r);out.push(r);
        }
        if($('#sort').value==='year')out.sort((a,b)=>plain(b,'year').localeCompare(plain(a,'year')));
        if($('#sort').value==='key')out.sort((a,b)=>a.key.localeCompare(b.key));
        const priority=['title','author','year','journal','booktitle','volume','number','pages','doi','url'];
        const rank=f=>priority.includes(f)?priority.indexOf(f):99;
        result.value=out.map(r=>r.type+'{'+r.key+',\n'+Array.from(r.fields).sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b)).map(([k,v])=>'  '+k+' = '+v).join(',\n')+'\n}').join('\n\n')+'\n';
        status.textContent='输入 '+list.length+' 条，输出 '+out.length+' 条。'+notes.join('；');
        $('#bib-save').disabled=$('#bib-copy').disabled=false;
      }catch(err){status.textContent=err.message}
    }
    raw.oninput=$('#dedup').onchange=$('#sort').onchange=invalidate;
    $('#tidy').onclick=tidy;
    $('#bib-demo').onclick=()=>{
      raw.value='@article{demo,year={2024},title={A Study of {3D} Models},doi={10.0000/example}}\n\n@article{copy,doi="https://doi.org/10.0000/example",author={Example, A.},year=2024}';
      tidy();
    };
    $('#bib-file').onchange=async e=>{
      const f=e.target.files[0];if(!f)return;
      invalidate();
      if(f.size>2000000){status.textContent='文件不能超过 2 MB';return}
      try{raw.value=await f.text();tidy()}catch{status.textContent='文件读取失败'}
    };
    $('#bib-copy').onclick=()=>copy(result,status);
    $('#bib-save').onclick=()=>download('library.bib',result.value);
    invalidate();
  }

  if($('#tex')){
    const tex=$('#tex'),display=$('#display'),target=$('#formula'),status=$('#tex-status');
    const source=()=>tex.value.trim().replace(/^\$\$([\s\S]*)\$\$$/,'$1').replace(/^\$([\s\S]*)\$$/,'$1').replace(/^\\\[([\s\S]*)\\\]$/,'$1').replace(/^\\\(([\s\S]*)\\\)$/,'$1');
    function render(){
      $('#save-tex').disabled=$('#save-math').disabled=true;
      target.textContent='';status.textContent='';
      if(!source())return;
      try{
        window.katex.render(source(),target,{displayMode:display.checked,throwOnError:true,trust:false,maxExpand:300,maxSize:20,strict:'ignore'});
        $('#save-tex').disabled=$('#save-math').disabled=false;
      }catch(err){target.textContent='';status.textContent=err.message}
    }
    const snippets={'分式':'\\frac{x}{y}','根号':'\\sqrt{x}','求和':'\\sum_{i=1}^{n} x_i','积分':'\\int_a^b f(x)\\,dx','极限':'\\lim_{x\\to 0}','矩阵':'\\begin{bmatrix}a & b \\\\ c & d\\end{bmatrix}','对齐':'\\begin{aligned}a&=b+c\\\\d&=e\\end{aligned}','希腊字母':'\\alpha,\\beta,\\gamma','向量':'\\mathbf{x}'};
    for(const [label,code] of Object.entries(snippets)){
      const b=document.createElement('button');b.textContent=label;b.title=code;
      b.onclick=()=>{
        const start=tex.selectionStart;
        tex.value=tex.value.slice(0,start)+code+tex.value.slice(tex.selectionEnd);
        tex.focus();tex.setSelectionRange(start,start+code.length);render();
      };
      $('#symbols').append(b);
    }
    tex.oninput=display.onchange=render;render();
    $('#copy-tex').onclick=()=>copy(tex,status);
    $('#save-tex').onclick=()=>download('formula.tex',display.checked?'\\[\n'+source()+'\n\\]':'\\('+source()+'\\)');
    $('#save-math').onclick=()=>download('formula.mml',target.querySelector('math').outerHTML,'application/mathml+xml');
  }

  if($('#growth')){
    const money=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
    const chart=$('#growth'),body=$('#yearly');
    let data=[];
    function draw(tag,attrs,text=''){
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      el.textContent=text;chart.append(el);return el;
    }
    function plot(){
      const max=Math.max(1,...data.map(row=>Math.max(row[1],row[3])));
      const x=i=>82+440*i/(data.length-1), y=n=>213-184*n/max;
      for(let j=0;j<=4;j++){
        const n=max*j/4;
        draw('line',{x1:82,x2:522,y1:y(n),y2:y(n),stroke:'var(--line)'});
        draw('text',{x:72,y:y(n)+4,'text-anchor':'end'},n>=1e12?n.toExponential(1):n>=1e8?+(n/1e8).toFixed(1)+'亿':n>=1e4?+(n/1e4).toFixed(1)+'万':String(+n.toFixed(2)));
      }
      for(const col of [3,1]){
        const color=col===3?'var(--accent)':'var(--mark)';
        draw('polyline',{points:data.map(row=>x(row[0])+','+y(row[col])).join(' '),stroke:color,fill:'none','stroke-width':col===3?3:2,'stroke-dasharray':col===3?'none':'5 4'});
      }
      for(const row of data){
        const i=row[0];
        if(i===data.length-1||i%Math.ceil((data.length-1)/6)===0&&data.length-1-i>=(data.length-1)/12)
          draw('text',{x:x(i),y:238,'text-anchor':'middle'},i+'年');
        const dot=draw('circle',{cx:x(i),cy:y(row[3]),r:3,fill:'var(--accent)'});
        const title=document.createElementNS(dot.namespaceURI,'title');
        title.textContent=i+' 年 · '+money(row[3])+' 元';dot.append(title);
      }
    }
    function calculate(){
      const value=id=>Number($('#'+id).value);
      const valid=$$('.finance-fields input').every(el=>el.value!==''&&el.validity.valid);
      body.textContent=chart.textContent=$('#totals').textContent='';
      $('#csv').disabled=!valid;data=[];
      $('#finance-status').textContent=valid?'实线为期末资产，虚线为累计投入。':'请检查输入。本金和追加金额不能为负，年化收益率应大于 −100% 且不高于 100%。';
      if(!valid){$('#balance').textContent='—';return}
      const principal=value('principal'),monthly=value('payment'),years=value('years-invested');
      const rate=Math.expm1(Math.log1p(value('rate')/100)/12);
      const first=$('#timing').value==='start';
      let balance=principal;
      data.push([0,principal,0,principal]);
      for(let i=1;i<=years*12;i++){
        if(first)balance+=monthly;
        balance+=balance*rate;
        if(!first)balance+=monthly;
        if(i%12)continue;
        const invested=principal+monthly*i;
        const row=[i/12,invested,balance-invested,balance];data.push(row);
        const tr=document.createElement('tr');
        row.forEach((n,j)=>{const td=document.createElement('td');td.textContent=j?money(n):n;tr.append(td)});
        body.append(tr);
      }
      $('#balance').textContent=money(balance);
      const last=data[data.length-1];
      $('#totals').textContent='累计投入 '+money(last[1])+' 元 · 累计收益 '+money(last[2])+' 元';
      plot();
    }
    for(const input of $$('.finance-fields input,.finance-fields select'))input.oninput=input.onchange=calculate;
    $('#csv').onclick=()=>download('compound.csv','\uFEFF年末,累计投入,累计收益,期末资产\r\n'+data.slice(1).map(row=>row.map((v,i)=>i?v.toFixed(2):v).join(',')).join('\r\n'),'text/csv');
    calculate();
  }
})();
