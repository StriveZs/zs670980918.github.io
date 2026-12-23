'use strict'
let pendingArticle=null,dirty=false,epoch=0
function leaveStudio(){
 if(dirty&&!confirm('有未保存的修改，离开将丢失这些修改。仍要离开吗？'))return false
 dirty=false;epoch++;return true
}
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}})
async function studioRequest(query='',value){
 const init={cache:'no-store',redirect:'error'}
 if(value)Object.assign(init,{method:'POST',headers:{'X-Admin-Operation':'1','Content-Type':'application/json'},body:JSON.stringify(value)})
 const response=await fetch('/api/studio'+query,init)
 const data=await response.json()
 if(!response.ok)throw Error(response.status===403&&data.error==='Forbidden'?'请先导出文稿，重新登录后再保存。':data.error||'请求失败，请稍后再试。')
 return data
}
function reportError(err){notice.textContent=err.message||'暂时无法读取数据'}
function optionList(entries,current){
 const n=element('select')
 for(const [k,v] of entries)n.add(new Option(v,k))
 n.value=current;return n
}
function field(container,title,input){
 const l=element('label',title,'studio-field');l.append(input);container.append(l);return input
}
function download(name,content){
 const a=element('a')
 a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}));a.download=name
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function openArticle(item){
 pendingArticle=item;location.hash='write'
}
function articles(data){
 const all=data.posts.filter(r=>!r.removed), bin=data.posts.filter(r=>r.removed)
 const active=all.filter(r=>r.published_at)
 metrics(['全部文稿',all.length],['已发布',active.length],['未发布',all.length-active.length],['有新草稿',active.filter(r=>r.live_revision!==r.revision).length])
 const box=panel('文稿与公开版本')
 box.append(button('＋ 新建文章',()=>openArticle(null),'primary'))
 if(!data.passwordSet)box.append(button('先设置操作密码，解锁下架与删除',()=>location.hash='password'))
 const q=element('input');q.type='search';q.placeholder='搜索标题或分类';box.append(q)
 const list=element('div');box.append(list)
 function drawList(){
  list.textContent=''
  for(const r of all){
   if(!(r.title+r.category).toLowerCase().includes(q.value.trim().toLowerCase()))continue
   const row=element('div','','row'),meta=element('div'),actions=element('div')
   meta.append(element('b',r.title||'未命名草稿'),element('p',[r.category,r.published_at?(r.revision===r.live_revision?'已发布':'已发布 · 有新草稿'):'草稿',date(r.edited)].join('　·　')))
   actions.append(button('编辑',()=>openArticle(r.id)))
   if(r.published_at){
    const a=element('a','查看公开版 ↗');a.href=publicNote(r.id);a.target='_blank';a.rel='noopener'
    actions.append(a,button('下架',()=>destructive(r,'unpublish',data.passwordSet)))
   }
   actions.append(button('移入回收站',()=>destructive(r,'trash',data.passwordSet),'danger'))
   row.append(meta,actions);list.append(row)
  }
  if(!list.children.length)list.append(element('p','暂无匹配的文章。'))
 }
 q.oninput=drawList;drawList()
 const trash=panel('回收站 · '+bin.length)
 if(!bin.length)trash.append(element('p','回收站为空。恢复的文稿会进入草稿箱。'))
 for(const r of bin)line(trash,r.title||'未命名',button('恢复到草稿',async()=>{
  try{await studioRequest('',{action:'restore',id:r.id,revision:r.revision});draw()}catch(e){reportError(e)}
 }))
}
function publicNote(id){
 return (location.hostname==='127.0.0.1'?'/site/':root)+'notes.html?id='+id
}
async function writeArticle(data,token){
 const edit=pendingArticle;pendingArticle=null
 const doc=typeof edit==='string'?await studioRequest('?id='+edit):{revision:0,draft:edit||{}}
 if(token!==epoch)return
 const box=panel(doc.id?'编辑文稿':'新建文稿')
 const top=element('div','','write-meta');box.append(top)
 const title=field(top,'标题',element('input'));title.maxLength=120;title.placeholder='为这篇文章起个标题'
 const category=field(top,'栏目',optionList(data.categories.map(k=>[k,k]),data.categories[0]))
 const summary=field(box,'摘要（选填）',element('input'));summary.maxLength=240
 const bar=element('div','','write-bar'),wrap=element('div','','workspace')
 const input=element('textarea'),preview=element('article','','prose')
 input.placeholder='用 Markdown 写下你的观察…';input.setAttribute('aria-label','Markdown 正文')
 preview.setAttribute('aria-label','阅读预览')
 const info=element('p'),actions=element('div','','write-actions')
 wrap.append(input,preview);box.append(bar,wrap,info,actions)
 let images={},locked=false
 const content=()=>{
  const used=new Set(Array.from(input.value.matchAll(/!\[[^\]\n]*\]\[(img-[a-z0-9-]+)\]/g),m=>m[1]))
  const refs=Object.entries(images).filter(([k])=>used.has(k)).map(([k,v])=>'['+k+']: '+v)
  return input.value+(refs.length?'\n\n'+refs.join('\n'):'')
 }
 function refreshView(){
  const text=content()
  renderNote(preview,text)
  info.textContent=input.value.trim().length+' 字符 · '+Math.ceil(new TextEncoder().encode(text).length/1000)+' / 500 KB　'+(dirty?'修改尚未保存':doc.id?'已保存 · 版本 '+doc.revision:'尚未保存')
 }
 function fill(d){
  images={};title.value=d.title||'';summary.value=d.summary||'';category.value=d.category||data.categories[0]
  input.value=(d.body||'').replace(/^\[(img-[a-z0-9-]+)\]: (data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*)$/gm,(_,k,v)=>{images[k]=v;return ''}).trimEnd()
  refreshView()
 }
 const change=()=>{dirty=true;refreshView()}
 for(const n of [input,title,category,summary])n.oninput=change
 function insert(prefix,text,suffix=''){
  const a=input.selectionStart,b=input.selectionEnd
  input.setRangeText(prefix+(input.value.slice(a,b)||text)+suffix,a,b,'end');input.focus();change()
 }
 for(const [label,before,example,after] of [['标题','\n## ','小节标题'],['加粗','**','重点','**'],['列表','\n- ','要点'],['引用','\n> ','引文'],['代码','\n```\n','代码','\n```\n'],['链接','[','说明','](https://)']]){
  bar.append(button(label,()=>insert(before,example,after)))
 }
 function externalImage(){
  const dialog=element('dialog'),form=element('form')
  dialog.setAttribute('aria-label','插入外链图片')
  form.append(element('h2','插入外链图片'))
  const url=field(form,'图片地址',element('input')),alt=field(form,'图片描述',element('input'))
  url.required=true;url.placeholder='https://…';url.inputMode='url';url.autocomplete='off'
  alt.value=input.value.slice(input.selectionStart,input.selectionEnd).split('\n')[0].slice(0,100)
  alt.maxLength=100;alt.placeholder='图片内容或图注'
  const error=element('p','','danger');error.setAttribute('role','alert')
  const cancel=button('取消',()=>dialog.close()),ok=element('button','插入','primary')
  cancel.type='button';ok.type='submit'
  form.append(element('p','支持以下图床，可省略 https://。'+noteImages.hosts.join('、')),error,cancel,ok)
  form.onsubmit=e=>{
   e.preventDefault()
   const href=noteImages.imageURL(url.value)
   if(!href){error.textContent='请检查图片路径，并使用列表中的 HTTPS 图床。';url.focus();return}
   const label=(alt.value.trim()||'配图').replace(/[\\[\]]/g,'\\$&')
   const src=href.replace(/\(/g,'%28').replace(/\)/g,'%29')
   dialog.close()
   input.setRangeText('\n\n!['+label+']('+src+')\n\n',input.selectionStart,input.selectionEnd,'end')
   input.focus();change()
  }
  dialog.onclose=()=>dialog.remove()
  dialog.append(form);box.append(dialog);dialog.showModal();url.focus()
 }
 const file=element('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true
 file.onchange=()=>{insertFile(file.files[0]);file.value=''}
 input.onpaste=e=>{
  const image=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'))
  if(image){e.preventDefault();insertFile(image)}
 }
 async function insertFile(f){
  if(!f)return
  try{
   if(!/^image\/(png|webp|jpeg)$/.test(f.type)||f.size>12000000)throw Error('请选择 12 MB 内的 JPEG、PNG 或 WebP 图片。')
   const bmp=await createImageBitmap(f),c=element('canvas'),scale=Math.min(1,1280/Math.max(bmp.width,bmp.height))
   c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale))
   const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);bmp.close()
   const raw=c.toDataURL('image/jpeg',.78)
   if(raw.length+new TextEncoder().encode(content()).length>470000)throw Error('图片过大，请缩小后重试。')
   const key='img-'+crypto.randomUUID();images[key]=raw;insert('\n![','配图',']['+key+']\n')
  }catch(e){reportError(e)}
 }
 bar.append(file,button('插入图片',()=>file.click()),button('外链图片',externalImage),button('切换预览',()=>wrap.classList.toggle('reading')))
 const draft=()=>({title:title.value,category:category.value,summary:summary.value,body:content()})
 async function save(publish){
  if(locked)return
  if(publish&&(!title.value.trim()||!input.value.trim()))return reportError(Error('发布前请填写标题和正文。'))
  if(publish&&!confirm('确认将当前版本公开到「文章与笔记」？'))return
  const snapshot=draft()
  if(new TextEncoder().encode(JSON.stringify(snapshot)).length>500000||snapshot.body.length>480000)return reportError(Error('文稿超过容量，请精简或分篇保存。'))
  locked=true
  try{
   const result=await studioRequest('',{action:publish?'publish-note':'draft',id:doc.id,revision:doc.revision,draft:snapshot})
   if(token!==epoch)return
   Object.assign(doc,result);dirty=JSON.stringify(snapshot)!==JSON.stringify(draft());refreshView()
   notice.textContent=publish?'已发布。':'草稿已保存，公开内容未更改。'
   if(publish){const a=element('a','查看文章 ↗');a.href=publicNote(result.id);notice.append(a)}
  }catch(e){reportError(e)}finally{locked=false}
 }
 actions.append(button('保存草稿',()=>save(false)),button('导出 Markdown',()=>download((title.value||'draft')+'.md',content())),button('发布文章',()=>save(true),'primary'))
 input.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save(false)}}
 if(doc.versions?.length){
  const versions=optionList([['','载入旧版到编辑器'],...doc.versions.map(r=>[r.revision,'版本 '+r.revision+' · '+date(r.stamp)])],'')
  versions.onchange=async()=>{
   if(!versions.value||!confirm('载入选中版本到编辑器？当前未保存的修改将被替换，公开版本不变。'))return
   try{const item=await studioRequest('?id='+doc.id+'&rev='+versions.value);if(token===epoch){dirty=true;fill(item)}}catch(e){reportError(e)}
  }
  actions.prepend(versions)
 }
 dirty=!!edit&&!doc.id;fill(doc.draft)
}
function sources(data,token){
 const box=panel('采集设置 · 版本 '+data.policy.revision)
 box.append(element('p','设置在下次采集时生效。优先级影响 AI 和金融简报的选稿，以及放映室同一天的动态排序。已出刊的简报保持不变。'))
 const selections={},labels={2:'AI 前沿',3:'金融前沿',4:'放映室'}
 const controls=element('div','','write-bar');box.append(controls)
 for(const [id,title] of Object.entries(labels)){
  const group=element('details');group.open=id==='2'
  group.append(element('summary',title));box.append(group)
  for(const [name,[channel,kind,url,minutes,active]] of Object.entries(data.registry)){
   if(+id!==channel)continue
   const s=optionList([['off',active?'停用':'未添加'],['low','较低'],['normal','正常'],['high','优先']],data.policy.settings[name]??(active?'normal':'off'))
   s.setAttribute('aria-label',name);s.onchange=()=>{dirty=true}
   selections[name]=s
   const row=element('div','','row'),a=element('div')
   a.append(link(name,url),element('p',kind+' · 最短间隔 '+minutes+' 分钟'))
   row.append(a,s);group.append(row)
  }
 }
 const settings=()=>Object.fromEntries(Object.entries(selections).map(([name,s])=>[name,s.value]))
 controls.append(button('保存采集设置',async()=>{
  const snapshot=settings()
  try{
   const res=await studioRequest('',{action:'sources',settings:snapshot,revision:data.policy.revision})
   if(token!==epoch)return
   dirty=JSON.stringify(snapshot)!==JSON.stringify(settings());data.policy.revision=res.revision
   if(!dirty)draw()
   notice.textContent='已保存，下次采集时生效。'
  }catch(e){reportError(e)}
 },'primary'))
 if(data.versions.length){
  const history=optionList([['','载入历史配置'],...data.versions.map(r=>[r.revision,'版本 '+r.revision+' · '+date(r.stamp)])],'')
  history.onchange=async()=>{
   if(!history.value)return
   try{
    const old=await studioRequest('?id=sources&rev='+history.value)
    if(token!==epoch)return
    for(const [key,s] of Object.entries(selections))s.value=old[key]??(data.registry[key][4]?'normal':'off')
    dirty=true;notice.textContent='已载入旧配置，点击保存后生效。'
   }catch(e){reportError(e)}
  }
  controls.append(history)
 }
}
function backup(data){
 const box=panel('导出文稿和信息源')
 box.append(element('p','包含草稿、公开版、随文图片和当前采集设置。请将下载文件存放在私人位置。最近 5 次文稿和 10 次配置修改另有数据库历史版本。'))
 const save=button('下载内容备份',async()=>{
  save.disabled=true
  try{
   const posts=[]
   let last=''
   while(posts.length<data.posts.length){
    const batch=await studioRequest('?backup='+last)
    if(!batch.length)break
    posts.push(...batch);last=batch[batch.length-1].id
    notice.textContent='已读取 '+posts.length+' 篇'
    if(posts.length%36===0)await new Promise(resolve=>setTimeout(resolve,61000))
   }
   const revisions=new Map(data.posts.map(row=>[row.id,row.revision]))
   if(posts.length!==revisions.size||posts.some(r=>r.revision!==revisions.get(r.id)))throw Error('文稿刚刚发生变化，请刷新后再试。')
   download('strivezs-'+Date.now()+'.json',JSON.stringify({format:'strivezs-v1',time:Date.now(),policy:data.policy,posts}))
   notice.textContent='已导出 '+posts.length+' 篇文稿和信息源设置。'
  }catch(e){reportError(e)}finally{save.disabled=false}
 },'primary');box.append(save)
 const load=panel('从备份恢复')
 load.append(element('p','先检查备份内容。文章将作为新草稿打开，信息源恢复需要另行确认。'))
 const file=element('input');file.type='file';file.accept='.json';const results=element('div')
 load.append(file,results)
 file.onchange=async()=>{
  results.textContent=''
  try{
   const bundle=JSON.parse(await file.files[0].text())
   if(bundle.format!=='strivezs-v1'||!Array.isArray(bundle.posts)||!bundle.policy?.settings)throw Error('无法识别的备份版本。')
   for(const row of bundle.posts){
    const actions=element('div')
    for(const [label,key] of [['载入草稿','draft'],['载入公开版','published']]){
     const d=row[key]
     if(!d)continue
     if(!data.categories.includes(d.category)||!['body','summary','title'].every(k=>typeof d[k]==='string')||d.body.length>480000)throw Error('备份文稿无效。')
     actions.append(button(label,()=>openArticle(d)))
    }
    line(results,row.draft.title||'未命名',actions)
   }
   results.append(button('恢复信息源配置',async()=>{
    if(!confirm('将备份中的采集配置替换当前设置？可在信息源页面载入历史版本。'))return
    try{await studioRequest('',{action:'sources',settings:bundle.policy.settings,revision:data.policy.revision});location.hash='sources'}catch(e){reportError(e)}
   }))
  }catch(e){results.textContent='';reportError(e)}
 }
 const history=panel('按月下载已出刊简报')
 for(const r of data.months)history.append(button(r.month+' · '+r.n+' 期',async()=>{
  try{
   const rows=await studioRequest('?month='+r.month)
   if(rows.length<r.n)throw Error('简报不完整，请重试。')
   download(r.month+'.json',JSON.stringify(rows))
  }catch(e){reportError(e)}
 }))
}
const studioPages={}
for(const [name,render] of Object.entries({write:writeArticle,articles,sources,backup})){
 studioPages[name]=async()=>{
  const token=epoch
  try{
   const data=await studioRequest()
   if(token===epoch)await render(data,token)
  }catch(e){reportError(e)}
 }
}

async function passwordRequest(value){
 const res=await fetch('/api/operation-password',{method:'POST',cache:'no-store',redirect:'error',body:JSON.stringify(value),headers:{'Content-Type':'application/json','X-Admin-Operation':'1'}})
 const data=await res.json()
 if(!res.ok)throw Error(res.status===403?'会话无效，请重新登录。':data.error||'操作失败，请稍后再试。')
 return data
}
studioPages.password=async()=>{
 const token=epoch
 try{
  const data=await studioRequest()
  if(token!==epoch)return
  const card=panel(data.passwordSet?'修改操作密码':'设置操作密码')
  card.classList.add('password-panel')
  card.append(element('p','文章下架或移入回收站时，每次都需验证操作密码。设置和修改密码只能使用管理员邮箱收到的专用验证码。'))
  const local=location.hostname==='127.0.0.1'
  const info=element('p',local?'本地模拟邮箱 · 请使用临时测试密码，不要输入真实密码。':'验证码有效期 5 分钟，仅本次登录有效。','warn')
  const send=button(local?'获取模拟验证码':'发送邮箱验证码',async()=>{
   send.disabled=true
   try{
    const reply=await passwordRequest({action:'request'})
    info.textContent=local?'模拟邮箱收到验证码 '+reply.previewCode+'，请仅使用临时测试密码。':'已发送到管理员邮箱，请在 5 分钟内完成设置。'
   }catch(e){info.textContent=e.message}finally{send.disabled=false}
  })
  card.append(info,send)
  const form=element('form')
  const code=field(form,'邮箱验证码',element('input'));code.inputMode='numeric';code.maxLength=8;code.autocomplete='one-time-code';code.required=true
  const a=field(form,'新操作密码 · 12 至 128 个字符',element('input')),b=field(form,'再次输入操作密码',element('input'))
  for(const f of [a,b]){f.type='password';f.autocomplete='new-password';f.minLength=12;f.maxLength=128;f.required=true}
  const submit=element('button','验证并保存','primary');form.append(submit);card.append(form)
  form.onsubmit=async event=>{
   event.preventDefault()
   if(a.value!==b.value){info.textContent='两次输入不一致。';return}
   submit.disabled=true
   try{
    await passwordRequest({action:'set',code:code.value.trim(),password:a.value})
    form.reset();notice.textContent='操作密码已保存。下架或移入回收站时需重新输入。';draw()
   }catch(e){info.textContent=e.message}finally{submit.disabled=false}
  }
 }catch(e){reportError(e)}
}
function destructive(row,action,enabled){
 if(!enabled){location.hash='password';return}
 const label=action==='trash'?'移入回收站':'下架'
 const dlg=element('dialog'),form=element('form')
 const title=element('h2',label+'《'+(row.title||'未命名')+'》')
 const help=element('p',action==='trash'?'公开链接将停止展示，文稿保留在回收站。':'公开链接将停止展示，保留文稿和编辑记录。')
 form.append(title,help)
 const secret=field(form,location.hostname==='127.0.0.1'?'本地测试密码':'操作密码',element('input'))
 secret.type='password';secret.autocomplete='off';secret.maxLength=128;secret.required=true
 const error=element('p','','warn');error.setAttribute('role','alert');error.hidden=true
 const cancel=button('取消',()=>dlg.close());cancel.type='button'
 const submit=element('button','验证并'+label,'danger')
 const forgot=element('a','忘记密码？');forgot.href='#password';forgot.onclick=()=>dlg.close()
 form.append(error,cancel,submit,forgot);dlg.append(form);document.body.append(dlg)
 dlg.onclose=()=>{secret.value='';dlg.remove()}
 form.onsubmit=async event=>{
  event.preventDefault();submit.disabled=true
  try{
   await studioRequest('',{action,id:row.id,revision:row.revision,password:secret.value})
   dlg.close();notice.textContent='已'+label;draw()
  }catch(e){error.hidden=false;error.textContent=e.message;secret.value='';secret.focus()}finally{submit.disabled=false}
 }
 dlg.showModal();secret.focus()
}
