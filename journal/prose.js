(function(){
 const md=window.markdownit({html:false,linkify:false,breaks:true,typographer:false})
 const image=/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/
 md.validateLink=url=>/^https:\/\//i.test(url)||image.test(url)
 const render=md.renderer.rules.image
 md.renderer.rules.image=(tokens,i,...args)=>image.test(tokens[i].attrGet('src'))?render(tokens,i,...args):'[请插入本地图片]'
 window.renderNote=(target,text)=>{
   target.innerHTML=md.render(text)
   for(const a of target.querySelectorAll('a')){
     if(!/^https:\/\//i.test(a.getAttribute('href')||''))a.removeAttribute('href')
     a.rel='noreferrer noopener';a.target='_blank'
   }
 }
})()
