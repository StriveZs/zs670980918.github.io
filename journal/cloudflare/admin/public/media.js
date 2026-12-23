'use strict'
const mediaSize=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1000?Math.ceil(n/1000)+' KB':n+' B'
const imageMarkdown=row=>'!['+row.title.replace(/[\\[\]]/g,'\\$&')+']('+row.url+')'
async function mediaRequest(params='',body){
 const options={cache:'no-store',redirect:'error'}
 if(body)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Operation':'1'},body:JSON.stringify(body)})
 const r=await fetch('/api/media'+params,options),data=await r.json()
 if(!r.ok)throw Object.assign(Error(data.error==='Forbidden'?'请重新登录后再操作。':data.error||(r.status===429?'操作频繁，请一分钟后重试。':'图片服务暂不可用。')),{status:r.status})
 return data
}
async function encodePhoto(file){
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>12000000)throw Error('请选择 12 MB 内的 PNG、JPEG 或 WebP。')
 const bitmap=await createImageBitmap(file)
 try{
  if(bitmap.width*bitmap.height>50000000)throw Error('原图尺寸过大。')
  const canvas=document.createElement('canvas'),scale=Math.min(1,2560/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
  for(const quality of [.88,.78,.66]){
   const uri=canvas.toDataURL('image/webp',quality)
   if(!uri.startsWith('data:image/webp;base64,'))throw Error('当前浏览器不支持 WebP 编码。')
   if(uri.length<2666660)return uri.split(',')[1]
  }
  throw Error('压缩后仍超过 2 MB，请缩小图片。')
 }finally{bitmap.close()}
}
function mediaEdit(item,folders,remove,refresh){
 if(remove)return confirmOperation('删除图片','「'+item.title+'」删除后无法恢复。外部网站或未保存的文稿也可能在使用此链接。',async password=>{
  await mediaRequest('',{action:'delete',id:item.id,password})
  refresh()
 },{danger:true})
 const title=element('input'),folder=optionList(folders.map(k=>[k,k]),item.category)
 title.value=item.title;title.maxLength=90;title.required=true
 confirmOperation('保存图片信息','修改名称或分类不会改变图片链接。',async password=>{
  await mediaRequest('',{action:'edit',id:item.id,title:title.value.trim(),category:folder.value,password})
  refresh()
 },{fields:form=>{field(form,'图片名称',title);field(form,'分类',folder)}})
}
function renderBudget(box,report){
 box.textContent=''
 const names={bytes:'图片存储',writes:'本月写入和清单请求',reads:'本月回源读取',today:'今日回源读取'}
 const cards=element('div','','media-budget')
 for(const [key,count] of Object.entries(report.counters)){
  const max=report.limits[key],meter=element('progress'),card=element('div')
  const fmt=n=>key==='bytes'?mediaSize(n):n.toLocaleString('zh-CN')
  meter.setAttribute('aria-label',names[key]);meter.max=max;meter.value=count
  card.append(element('small',names[key]),element('b',fmt(count)+' / '+fmt(max)),meter)
  if(count>=max*.7)card.className='danger'
  cards.append(card)
 }
 const label=location.hostname==='127.0.0.1'?'本地模拟 · 不发送邮件':'本站私有桶 · UTC 计数'
 box.append(element('b',label+'　·　'+report.total+' 张'),cards)
 if(!report.healthy)box.append(element('p','核对未通过或已过期，已暂停上传和回源。','danger'))
 else if(report.alerts.length)box.append(element('p','用量达到预警线，请及时检查。达到保护线的操作会自动暂停。','danger'))
 box.append(element('small','每 15 分钟核对 · 最近核对 '+(report.checked?date(report.checked):'等待中')+' · 最近预警 '+(report.lastSent?date(report.lastSent):'暂无')),
  element('small','以上为本站保护上限。达到 70%、90%、100% 时邮件提醒。其他存储桶和外部操作不计入本站统计。'))
}
function previewImage(item){
 const dlg=element('dialog','','media-preview'),img=element('img'),title=element('h2',item.title)
 const close=button('关闭 ×',()=>dlg.close())
 img.src=noteImages.displayURL(item.url);img.alt=item.title;img.referrerPolicy='no-referrer'
 img.onerror=()=>img.replaceWith(element('p','预览暂时不可用，请稍后重试。'))
 dlg.setAttribute('aria-label','预览图片')
 dlg.append(close,title,img,element('p',item.width+' × '+item.height+'　·　'+mediaSize(item.bytes)+'　·　'+date(item.created)))
 dlg.onclose=()=>dlg.remove()
 document.body.append(dlg);dlg.showModal()
}
function mediaLibrary(root,pick){
 const local=location.hostname==='127.0.0.1'
 const box=panel(pick?'上传或选择图片':'图片库',root)
 const usage=element('div','','storage')
 const upload=element('div','','upload-zone')
 const picker=element('input');picker.type='file';picker.multiple=true;picker.hidden=true;picker.accept='image/png,image/jpeg,image/webp'
 const folder=element('select');folder.setAttribute('aria-label','上传到分类')
 const choose=button('＋ 选择图片',()=>picker.click(),'primary')
 upload.append(picker,choose,folder,element('b','拖放图片到这里，或粘贴截图'),
  element('p',local?'仅保存在本机测试库，生成的正式域名链接只在本地预览中可用。':'上传后持有链接的人即可查看图片。请勿上传私密内容。'),
  element('small','支持多选 · 单张原图 ≤ 12 MB · 自动转换为静态 WebP'))
 const status=element('p');status.setAttribute('role','status')
 const tools=element('div','','media-tools'),search=element('input'),filter=element('select')
 search.type='search';search.placeholder='搜索图片名称';search.setAttribute('aria-label',search.placeholder)
 filter.setAttribute('aria-label','按分类筛选');tools.append(search,filter)
 const sort=optionList([['new','最新上传'],['old','最早上传'],['large','大图优先'],['small','小图优先'],['name','按名称']],'new')
 sort.setAttribute('aria-label','图片排序')
 const modes=element('div','','media-modes')
 modes.setAttribute('role','group');modes.setAttribute('aria-label','图片显示方式')
 const preference=pick?'picker-layout':'library-layout'
 let layout=pick?'grid':'list',current=null
 try{const stored=localStorage.getItem(preference);if(['list','grid'].includes(stored))layout=stored}catch{}
 for(const [key,label] of [['list','列表'],['grid','网格']]){
  const control=button(label,()=>{
   if(layout===key)return
   layout=key
   try{localStorage.setItem(preference,key)}catch{}
   if(current)draw(current)
  })
  control.setAttribute('aria-label',label+'视图')
  control.dataset.layout=key;modes.append(control)
 }
 tools.append(sort,modes)
 const grid=element('div'),paging=element('div','','media-pages')
 const heading=box.querySelector('h2'),summary=element('button','用量详情','media-summary')
 const uploadToggle=button('＋ 上传图片',()=>toggleUpload(upload.hidden),'primary')
 const head=element('div','','media-heading')
 const warning=element('p','','warn')
 warning.hidden=true
 function toggleUpload(open){
  upload.hidden=!open
  uploadToggle.textContent=open?'收起上传':'＋ 上传图片'
  uploadToggle.setAttribute('aria-expanded',String(open))
 }
 toggleUpload(false)
 usage.hidden=true;summary.setAttribute('aria-expanded','false')
 summary.onclick=()=>{usage.hidden=!usage.hidden;summary.setAttribute('aria-expanded',String(!usage.hidden))}
 head.append(heading,summary,uploadToggle)
 const bulk=element('div','','media-bulk'),selected=new Set()
 const total=element('span'),batchLinks=button('复制链接',()=>copyBatch(false)),batchMarkdown=button('复制 Markdown',()=>copyBatch(true))
 bulk.append(total,batchLinks,batchMarkdown,button('取消选择',()=>{selected.clear();syncSelection()}))
 bulk.hidden=true
 function copyBatch(markdown){
  copy(current.items.filter(item=>selected.has(item.id)).map(row=>markdown?imageMarkdown(row):row.url).join(markdown?'\n\n':'\n'))
 }
 function syncSelection(){
  const all=grid.querySelector('thead input')
  if(all){
   all.checked=selected.size===current.items.length
   all.indeterminate=!!selected.size&&!all.checked
   for(const cb of grid.querySelectorAll('tbody input'))cb.checked=selected.has(cb.value)
  }
  total.textContent='本页已选 '+selected.size+' 张'
  bulk.hidden=!selected.size
 }

 let version=0,page=1,uploading=false,timeout
 box.classList.add('media-library')
 box.append(head,warning,usage,upload,status,tools,bulk,grid,paging)
 const live=()=>box.isConnected&&(!pick||root.open)
 async function copy(value){
  try{await navigator.clipboard.writeText(value);status.textContent='已复制到剪贴板。'}
  catch{window.prompt('复制以下内容',value)}
 }
 function tile(item,data){
  const tile=element('article'),photo=element('img'),preview=element('a')
  photo.src=noteImages.displayURL(item.url);photo.alt=item.title;photo.loading='lazy';photo.referrerPolicy='no-referrer'
  preview.href=photo.src;preview.target='_blank';preview.rel='noopener noreferrer';preview.append(photo)
  const actions=actionsFor(item,data)
  tile.append(preview,element('b',item.title),element('small',item.category+' · '+item.width+' × '+item.height+' · '+mediaSize(item.bytes)),
   element('p',item.refs?'已被 '+item.refs+' 篇文稿引用':'暂无文稿引用'),actions)
  return tile
 }
 function actionsFor(item,data){
  const actions=element('div','','media-actions')
  if(pick)actions.append(button('插入正文',()=>pick(item),'primary'))
  else{
   const del=button('删除',()=>mediaEdit(item,data.folders,true,load),'danger')
   del.disabled=item.refs>0
   if(del.disabled)del.title='请先移除文章、草稿或回收站中对这张图片的引用。'
   actions.append(button('复制链接',()=>copy(item.url)),button('Markdown',()=>copy(imageMarkdown(item))),
    button('编辑',()=>mediaEdit(item,data.folders,false,load)),del)
  }
  return actions
 }
 function listView(data){
  const table=element('table','','media-list')
  table.setAttribute('aria-label','图片列表')
  const header=table.createTHead().insertRow(),body=table.createTBody()
  function checkbox(label){
   const input=element('input');input.type='checkbox';input.setAttribute('aria-label',label);return input
  }
  if(!pick){
   const all=checkbox('全选本页'),cell=element('th')
   all.onchange=()=>{selected.clear();if(all.checked)for(const r of data.items)selected.add(r.id);syncSelection()}
   cell.append(all);header.append(cell)
  }
  for(const name of ['图片名称','分类','大小','上传时间','引用','操作']){
   const th=element('th',name);th.scope='col';header.append(th)
  }
  for(const item of data.items){
   const row=body.insertRow()
   if(!pick){
    const cb=checkbox('选择 '+item.title);cb.value=item.id
    cb.onchange=()=>{if(cb.checked)selected.add(item.id);else selected.delete(item.id);syncSelection()}
    const cell=row.insertCell();cell.className='media-select';cell.append(cb)
   }
   const title=button(item.title,()=>previewImage(item),'media-name')
   title.title='预览 · '+item.title
   const name=row.insertCell();name.className='media-title'
   name.append(title,element('small',item.width+' × '+item.height+' · WebP'))
   row.insertCell().textContent=item.category
   row.insertCell().textContent=mediaSize(item.bytes)
   const stamp=row.insertCell()
   const time=element('time',date(item.created).replace(/:\d{2}$/,''))
   time.dateTime=new Date(item.created).toISOString()
   stamp.title=date(item.created)+' · 北京时间';stamp.append(time)
   row.insertCell().append(element('span',item.refs?item.refs+' 篇':'未引用',item.refs?'media-linked':''))
   row.insertCell().append(actionsFor(item,data))
  }
  return table
 }
 function draw(data){
  current=data;selected.clear()
  for(const b of modes.children)b.setAttribute('aria-pressed',String(layout===b.dataset.layout))
  grid.textContent='';grid.className=layout==='list'?'media-rows':'media-grid'
  if(!data.items.length)grid.append(element('p',data.total?'没有匹配的图片。':'图片库还是空的。上传后可在文章中重复使用。'))
  else if(layout==='list')grid.append(listView(data))
  else for(const item of data.items)grid.append(tile(item,data))
  syncSelection()
 }
 function go(target){
  if(target===page)return
  page=target;load();tools.scrollIntoView({block:'start'})
 }
 async function load(){
  const token=++version
  try{
   const data=await mediaRequest('?'+new URLSearchParams({page,q:search.value.trim(),category:filter.value,sort:sort.value}))
   if(token!==version||!live())return
   if(!data.enabled){
    usage.hidden=upload.hidden=tools.hidden=uploadToggle.hidden=summary.hidden=true
    status.textContent='图床尚未启用。仍可在编辑器中使用内嵌图片和已有外链。';return
   }
   if(!folder.length){
    filter.add(new Option('全部分类',''))
    for(const name of data.folders){folder.add(new Option(name,name));filter.add(new Option(name,name))}
    folder.value='文章配图'
   }
   renderBudget(usage,data.report)
   summary.textContent=data.total+' 张 · '+mediaSize(data.used)+' / '+mediaSize(data.capacity)+'　用量详情'
   warning.hidden=!data.warning
   warning.textContent=data.report.healthy?'图床用量已达到预警线，请查看用量详情。':'用量核对异常，已暂停上传与回源。'
   if(!data.total)toggleUpload(true)
   choose.disabled=uploading||!data.report.healthy||data.report.counters.bytes>=data.capacity||data.report.counters.writes>=data.report.limits.writes
   const pages=Math.max(1,Math.ceil(data.count/data.pageSize))
   if(page>pages){page=pages;return load()}
   draw(data)
   paging.textContent=''
   paging.append(element('span','共 '+data.count+' 张'))
   if(pages>1){
    const prev=button('上一页',()=>go(data.page-1)),next=button('下一页',()=>go(data.page+1))
    const jump=element('input');jump.type='number';jump.min=1;jump.max=pages;jump.value=page
    jump.setAttribute('aria-label','跳转页码')
    jump.onchange=()=>{if(jump.value&&jump.validity.valid)go(Number(jump.value));else jump.value=page}
    jump.onkeydown=e=>{if(e.key==='Enter')jump.blur()}
    prev.disabled=page===1;next.disabled=page===pages
    paging.append(prev,jump,element('span','/ '+pages),next)
   }
  }catch(err){if(token===version&&live())status.textContent=err.message}
 }
 const reset=()=>{page=1;load()}
 search.oninput=()=>{clearTimeout(timeout);timeout=setTimeout(reset,350)}
 filter.onchange=sort.onchange=reset
 async function send(files){
  if(uploading||choose.disabled||!files.length||!folder.value)return
  if(files.length>15){status.textContent='每批最多选择 15 张图片。';return}
  const category=folder.value
  const description=files.length+' 张图片将上传至「'+category+'」。'+(local?'仅写入本地测试库。':'持有链接的人即可查看，请勿上传私密图片。')
  confirmOperation('上传图片',description,async(password,progress)=>{
   uploading=choose.disabled=folder.disabled=true
   const failures=[]
   let ok=0
   try{
    for(const [i,file] of files.entries()){
     if(!live())break
     progress.textContent='正在上传 '+(i+1)+' / '+files.length+'　'+file.name
     try{
      const data=await encodePhoto(file)
      if(!live())break
      const title=file.name.replace(/\.[^.]+$/,'').trim().slice(0,90)||'配图'
      await mediaRequest('',{action:'upload',data,title,category,password});ok++
     }catch(err){
      if([403,428,429].includes(err.status)){
       if(!ok)throw err
       failures.push(err.message+' 已停止剩余上传。');break
      }
      failures.push(file.name+' · '+err.message)
     }
    }
    status.textContent='成功上传 '+ok+' 张。'+failures.join('　')
    if(!failures.length)toggleUpload(false)
    search.value=filter.value='';sort.value='new';reset()
   }finally{uploading=choose.disabled=folder.disabled=false}
  })
 }
 picker.onchange=()=>{send([...picker.files]);picker.value=''}
 box.ondragover=e=>{
  if(!Array.from(e.dataTransfer.types).includes('Files')||uploadToggle.hidden)return
  e.preventDefault()
  if(upload.hidden)toggleUpload(true)
  upload.classList.add('over')
 }
 box.ondragleave=e=>{if(!box.contains(e.relatedTarget))upload.classList.remove('over')}
 box.ondrop=e=>{e.preventDefault();upload.classList.remove('over');send([...e.dataTransfer.files])}
 root.onpaste=e=>{
  const files=[...e.clipboardData.files]
  if(files.length){e.preventDefault();send(files)}
 }
 load()
}
function chooseMedia(insert){
 const dlg=element('dialog','','media-picker')
 dlg.setAttribute('aria-label','选择图片')
 dlg.append(button('关闭 ×',()=>dlg.close(),'media-close'))
 document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
 mediaLibrary(dlg,item=>{dlg.close();insert(imageMarkdown(item))})
}
