import {EmailMessage} from 'cloudflare:email'
import {handler} from './worker.mjs'

export default {fetch:handler((env,from,message)=>
  env.MAIL.send(new EmailMessage(from,env.ADMIN_EMAIL,message)))}
