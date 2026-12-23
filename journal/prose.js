(function(){
 const md=window.markdownit({html:false,linkify:false,breaks:true,typographer:false})
 window.noteReading?.mathRules(md)
 const inline=/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/
 // Keep these exact HTTPS origins in sync with the admin img-src policy.
 const hosts=['image-storage-zs.test.upcdn.net','img.strivezs.com','strivezs.com','raw.githubusercontent.com','i.imgur.com']
 function imageURL(raw){
   const value=raw.trim()
   if(!value||/[\\\u0000-\u001f]/.test(value))return ''
   try{
     const url=new URL(/^https:\/\//i.test(value)?value:'https://'+value)
     if(url.protocol!=='https:'||url.port||url.username||url.password||!hosts.includes(url.hostname)||url.pathname==='/')return ''
     return url.href
   }catch{return ''}
 }
 const displayURL=url=>window.location?.hostname==='127.0.0.1'&&url.startsWith('https://img.strivezs.com/library/')
   ?'/local-images/'+url.slice('https://img.strivezs.com/'.length):url
 window.noteImages={hosts,imageURL,displayURL}
 const normalize=md.normalizeLink
 md.normalizeLink=src=>normalize(inline.test(src)?src:imageURL(src)||src)
 md.validateLink=url=>/^https:\/\//i.test(url)||inline.test(url)
 const render=md.renderer.rules.image
 md.renderer.rules.image=(tokens,i,...args)=>{
   const token=tokens[i],src=token.attrGet('src')
   if(!inline.test(src)&&!imageURL(src))return '[图片域名未获允许]'
   token.attrSet('src',displayURL(src))
   token.attrSet('loading','lazy')
   token.attrSet('decoding','async')
   token.attrSet('referrerpolicy','no-referrer')
   return render(tokens,i,...args)
 }
 function enlarge(img){
   const dialog=document.createElement('dialog'),photo=document.createElement('img'),close=document.createElement('button')
   dialog.className='note-zoom';dialog.setAttribute('aria-label',img.alt||'查看大图')
   close.type='button';close.textContent='关闭 ×'
   photo.alt=img.alt;photo.referrerPolicy='no-referrer';photo.src=img.src
   dialog.append(close,photo);document.body.append(dialog)
   dialog.onclose=()=>dialog.remove()
   dialog.onclick=()=>dialog.close()
   dialog.showModal();close.focus()
 }
 window.renderNote=(target,text)=>{
   target.innerHTML=md.render(text)
   window.noteReading?.format(target)
   for(const a of target.querySelectorAll('a')){
     if(!/^https:\/\//i.test(a.getAttribute('href')||''))a.removeAttribute('href')
     a.rel='noreferrer noopener';a.target='_blank'
   }
   for(const img of target.querySelectorAll('img')){
     const parent=img.closest('a')
     if(!parent&&window.HTMLDialogElement&&HTMLDialogElement.prototype.showModal){
       img.tabIndex=0;img.setAttribute('role','button')
       img.setAttribute('aria-label','放大查看'+(img.alt?' · '+img.alt:'图片'))
       img.onclick=()=>enlarge(img)
       img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();enlarge(img)}}
     }
     const fail=()=>{
       const note=document.createElement('span')
       note.className='note-missing'
       note.textContent=(img.alt||'配图')+' · 加载失败'
       if(imageURL(img.src)){
         const original=document.createElement('a')
         original.href=img.src;original.target='_blank';original.rel='noreferrer noopener'
         original.textContent='查看原图 ↗'
         if(parent)parent.after(original)
         else note.append('　',original)
       }
       img.replaceWith(note)
     }
     img.onerror=fail
     if(img.complete&&!img.naturalWidth)fail()
   }
 }
})()
