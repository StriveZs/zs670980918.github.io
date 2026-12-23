'use strict'
const el=id=>document.getElementById(id)
const request=el('request'),verify=el('verify'),email=el('email'),code=el('code'),again=el('again'),statusLine=el('status')
let busy=false,nextSend=0
function buttons(){
  const wait=Math.max(0,Math.ceil((nextSend-Date.now())/1000))
  for(const button of document.querySelectorAll('button'))button.disabled=busy
  again.disabled=request.querySelector('button').disabled=busy||wait>0
  again.hidden=!email.value
  again.textContent=wait?wait+' 秒后重发':'重新发送'
  request.querySelector('button').textContent=wait?wait+' 秒后可发送':'发送验证码'
}
function screen(check,message){
  request.hidden=check
  verify.hidden=!check
  code.value=''
  statusLine.textContent=message
  const focus=check?code:email
  focus.focus()
}
async function post(check){
  if(busy||(!check&&Date.now()<nextSend))return
  busy=true
  buttons()
  statusLine.textContent=check?'正在验证…':'正在请求验证码…'
  try{
    const r=await fetch(check?'/auth/verify':'/auth/request',{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Admin-Operation':'1'},
      body:JSON.stringify(check?{code:code.value}:{email:email.value.trim()})
    })
    if(r.status===429){statusLine.textContent='请求频繁，请稍后重试。';return}
    if(check&&r.status===403){screen(true,'验证码有误或已失效。请在申请验证码的浏览器中重试。');return}
    if(!r.ok)throw Error()
    if(check){
      try{sessionStorage.removeItem('sz-request-time')}catch{}
      const section=/^#(?:articles|write|password|sources|backup|friends|security|briefs|scholar|system|home)$/.test(location.hash)?location.hash:''
      location.replace('/'+section)
      return
    }
    nextSend=Date.now()+60000
    try{sessionStorage.setItem('sz-request-time',String(Date.now()))}catch{}
    el('have').hidden=false
    screen(true,'若邮箱匹配且未达发送上限，请查收邮件。验证码 5 分钟内有效，最多尝试 5 次。')
  }catch{statusLine.textContent='请求未完成，请检查网络后重试。'}
  finally{busy=false;buttons()}
}
request.onsubmit=e=>{e.preventDefault();post(false)}
verify.onsubmit=e=>{e.preventDefault();post(true)}
again.onclick=()=>post(false)
el('edit').onclick=()=>screen(false,'请输入管理员邮箱。')
el('have').onclick=()=>screen(true,'请输入 5 分钟内收到的验证码。')
try{
  const issued=Number(sessionStorage.getItem('sz-request-time'))
  if(issued>0&&issued<=Date.now()&&Date.now()-issued<300000){
    nextSend=issued+60000
    el('have').hidden=false
    el('have').click()
  }
}catch{}
buttons()
setInterval(buttons,1000)
