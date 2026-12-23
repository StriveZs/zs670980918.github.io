// Set the preferred color scheme before the stylesheet paints.
(() => {
  const en=document.documentElement.lang==='en';
  const modes=['system','light','dark'],names=en?['System','Light','Dark']:['跟随系统','浅色','深色'];
  let mode='system';
  try {mode=localStorage.getItem('sz.theme')} catch {}
  let n=Math.max(0,modes.indexOf(mode));
  function apply(){
    document.documentElement.style.colorScheme=n?modes[n]:'light dark';
    document.documentElement.dataset.theme=modes[n];
  }
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    const button=document.getElementById('theme');
    if(!button)return;
    function describe(){
      button.title=en?names[n]+' · Switch to '+names[(n+1)%3]:'当前'+names[n]+'，切换至'+names[(n+1)%3];
      button.setAttribute('aria-label',button.title);
    }
    describe();
    button.onclick=()=>{
      n=(n+1)%3;
      apply();describe();
      try {localStorage.setItem('sz.theme',modes[n])} catch {}
    };
  });
})();
