for(const box of document.querySelectorAll('.md-tools')){
  const text=box.querySelector('textarea'), notice=box.querySelector('[role=status]');
  box.querySelector('[data-copy-md]').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(text.value);
      text.hidden=true;notice.textContent='已复制';
    }catch{
      text.hidden=false;text.focus();text.select();
      notice.textContent='已选中正文，请使用 ⌘/Ctrl+C 复制';
    }
  };
  box.querySelector('[data-save-md]').onclick=()=>{
    const a=document.createElement('a');
    a.download=text.dataset.title.replace(/[\\/:*?"<>|]/g,'-')+'.md';
    a.href=URL.createObjectURL(new Blob([text.value],{type:'text/markdown;charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
}
