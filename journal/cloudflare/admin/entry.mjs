import {EmailMessage} from 'cloudflare:email'
import {monitorSearch} from './search.mjs'
import {handler} from './worker.mjs'
import {maintain} from './maintenance.mjs'
import {checkImages} from './image-monitor.mjs'

const send=(env,from,message)=>env.MAIL.send(new EmailMessage(from,env.ADMIN_EMAIL,message))
export default {
 fetch:handler(send),
 scheduled:(_event,env,ctx)=>{
  ctx.waitUntil(checkImages(env,send))
  ctx.waitUntil(maintain(env))
  ctx.waitUntil(monitorSearch(env,send))
 }
}
