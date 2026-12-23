import {notePage} from './note-pages.mjs'
import { EmailMessage } from 'cloudflare:email'
import { createService } from './service.mjs'

export default createService((env, from, raw) =>
  env.MAIL.send(new EmailMessage(from, env.RECIPIENT, raw)),notePage)
