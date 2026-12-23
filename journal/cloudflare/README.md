# StriveZs 主站接口

主站在 GitHub Pages，只有 `strivezs.com/api/community/*` 交给 Worker。学术站独立。无需第三方分析服务或付费邮件服务。

- `POST visit` 只接收空对象。北京时间零点换日，用服务端密钥和日期对边缘 IP 做 HMAC，按天估算访客数。共享网络会合并，网络切换可能多计。DNT、GPC 和已知机器人跳过。区域取 Cloudflare 国家或地区代码，不保存原始 IP、页面路径或坐标。限流按边缘节点执行。
- `GET stats` 仅返回当日 PV、UV 及近 30 天 PV 和地区汇总，缓存 60 秒。未知地区只计入总量。汇总长期保留。
- `POST apply` 接收 name、url、bio、logo 及空的 website 蜜罐字段。只保存资料，不抓取申请网址。每个域名 24 小时一份，每个网络地址每日三份，全站每日 25 份。先写 D1，再由固定发件人发给验证过的固定收件人。201 表示邮件接口已接受，202 表示申请已入库，均不代表 Gmail 已投递。审核通过后由 partners 表提供公开友链。
- 每小时第 17 分清理跨日的访客标识，清空超过 24 小时的申请限流标识，删除 90 天前已发信的申请。失败时最多另试三次。发送结果不明的申请不自动重发，避免重复邮件。需留意 D1 的 applications 表中 failed 或 uncertain 的记录。定时触发器变更可能需要约 15 分钟生效。

## 维护

使用 Node 24 运行 `node --test test.mjs` 验证内存 SQLite 和模拟邮件。测试不会联网。主站工作流不部署 Worker。部署使用 Wrangler 4，先登录并确认账户正确。在本目录复制 wrangler.template.json 为被忽略的 wrangler.json，将 DATABASE_ID 和 DESTINATION 替换为账户中已有数据库的 ID 和已验证的收件人。不要提交私密配置。

首次建库后执行 `wrangler d1 execute strivezs-community --remote --file schema.sql`。首次部署以私有 secrets.json 传入随机生成的 32 字节密钥 HASH_KEY 和与绑定一致的 RECIPIENT，运行 `wrangler deploy -c wrangler.json --secrets-file secrets.json`。同一 Worker 后续可直接用 `wrangler deploy -c wrangler.json` 保留现有密钥。生产环境不要设置 TEST_MODE 或 TEST_KEY。不要在生产库重复发测试邮件。要独立测试请使用隔离的数据库和 Worker。

## 独立简报库

`briefs/` 内的 Worker 和 D1 均名为 strivezs-briefs，与友链和访客库隔离。用对应目录的配置模板填写独立数据库 ID。运行 `node --test briefs/test.mjs` 测试，然后用该目录的 Wrangler 配置发布。API 只读，`/api/briefs/index` 为路径清单，`/api/briefs/YYYY-MM` 为一个月的公开正文。

- 每小时第 48 分从主站 brief-data/index.json 对账，仅在有缺失时读取相关月份。按北京时间核对截稿时间和周期，以原始路径唯一入库。每次最多补 6 个月，已入库内容不会被覆盖或定时清除。配图按主站缓存策略单独管理。
- GitHub 工作流构建前从缓存、D1、上次发布的月份文件恢复历史。若已知历史缺失则停止本次发布，线上版本保留。生成全部静态历史页时只保留相邻期次的下拉选项，完整目录可在简报档案检索。
- 每次收录新期或手动发布时上传一个完整的 brief-history 恢复副本，GitHub Actions 保留 90 天。需要恢复时，在工作流中下载并解压至 journal/brief-cache.json，运行构建并验证历史条数，再重新发布。数据库丢失时用 schema.sql 创建空表并恢复绑定，定时任务从已发布的静态文件补回。定期关注数据库大小与站点产物大小。

## 主站防护与独立管理端

- 公开接口按 Cloudflare 边缘节点和来源地址限速，访问写入每分钟 15 次，统计和友链读取合计 20 次，友链表单 5 次，归档查询 20 次。友链原有每日上限继续生效。security_windows 仅记录最近 30 天内触发保护的十分钟时间段，同一种原因在同一时段仅记一次。
- 访客统计按 UTC 日独立分配 8000 次事件预算，70% 提醒，85% 后约四分之一采样，95% 停止写入。此预算是访问事件数，不能当作 Cloudflare 账户实际读写行数。PV 和 UV 在降采样期间可能偏低。社区 Worker 故障时仍可阅读 GitHub Pages 上的静态页面。
- 每小时第 17 分巡检主站与学术站 HTTPS、出刊状态、D1 对账、GitHub 任务和可读的域名注册信息。持续异常或访问量突增时通过原固定收件人绑定通知，告警之间至少 6 小时。HTTPS 检查只反映连接成败。没有外部独立监测器，账户完全不可用时同一 Worker 无法告警。
- 友链由 partners 表维护，管理端可下架和修改。公共页面在服务不可用时保留静态友链，长期变更应同步更新 publishing.py 的兜底列表。审核结果与发信状态分别记录。不要提交申请原始内容、收件人、授权密钥或导出的私密配置。
- 在 Cloudflare Turnstile 创建仅限主域名的 managed 组件。先发布验证前端，确认 /api/community/form 可用，再用生产环境加密变量 TURNSTILE_KEYS 保存含 site 与 secret 的 JSON 对象，也可同时配置两个加密变量 TURNSTILE_SITE 和 TURNSTILE_SECRET。服务端校验域名和 apply 动作。移除时同时撤下两项。
- 主站边缘规则只对 strivezs.com 的 /api/ 生效。同一 IP 在 10 秒内超过 30 次时拦截 10 秒，独立于各 Worker 的每分钟限额。主站公开页面与简报索引按源站缓存时间刷新。

## 管理登录

后台使用独立 Worker 与固定收件人邮件绑定。主站页面、学术站和友链验证配置均独立于此登录流程。只公开登录页、站标及登录所用脚本样式。管理文件、概览和操作接口均需服务端会话。不要开启 workers.dev、预览域名或独立静态资产域名。

1. 执行 `node --test admin/test.mjs` 进行内存 SQLite 和模拟邮件测试。用 `wrangler d1 execute strivezs-community --remote --file admin/auth.sql` 增量创建两张认证表。
2. 在私密部署目录复制 admin/wrangler.template.json 为 wrangler.json，填写两个现有 D1 的 ID。MAIL 的 destination_address 必须与已验证的唯一管理员邮箱一致。友链页启用验证后将 FORM_VERIFIED 配为 yes。
3. 通过 Worker secrets 传入 ADMIN_EMAIL 与 AUTH_KEY。前者与邮件绑定一致，后者独立随机生成 32 字节，编码成 64 位十六进制。首次部署用 `wrangler deploy -c admin/wrangler.json --secrets-file admin/secrets.json`，私有文件只允许本人读取。不要提交真实配置，不复用其他 Worker 的密钥。轮换 AUTH_KEY 会撤销全部会话和验证码。
4. 未登录访问 https://admin.strivezs.com/ 应跳转到 /login，访问 /api/overview、/admin.js 等应返回 403。输入管理员邮箱后在同一浏览器填写 8 位验证码。有效期 5 分钟，最多 5 次尝试。验证码限每分钟一封、滚动一小时 6 封、滚动 24 小时 15 封。单个 IP 在同一边缘节点每分钟最多请求登录接口 10 次。邮箱不匹配或达到发信上限时返回统一提示，不发邮件。
5. 会话 8 小时后过期。退出时服务器立即撤销当前会话。密钥、原始会话和验证码均不写入数据库，过期行在后续发码时清理。邮箱登录属于单因素认证，请为该邮箱开启两步验证。
6. 登录后可补录已出刊简报。默认通过 GitHub 手动触发更新。只有单独配置限定主站仓库且仅有 Actions 写权限的 DISPATCH_TOKEN 时，后台才显示一键发布。不要复用本地 CLI 令牌。

## 原创文章与操作密码

第二阶段在社区 D1 上增量执行 studio.sql，简报库沿用原表。先更新社区 Worker 与管理 Worker，再发布主站。保留原有邮件、身份与限流绑定。不要覆盖现有密钥。上线后由管理员在操作密码页通过邮箱设置独立密码。不会预设默认密码。

- 管理接口要求有效会话，POST 校验同源和操作请求头。文章下架和移入回收站都必须提交操作密码。没有设置时拒绝执行。错误累计五次暂停十五分钟。密码校验使用独立随机盐、服务端密钥和 Web Crypto PBKDF2。轮换 AUTH_KEY 后需要重新登录并通过邮箱重设密码。
- 新密码需 12 至 128 个字符。验证码固定发给管理员，绑定申请时的登录会话，有效五分钟，最多尝试五次，仅最新一封可用。操作密码邮件与登录邮件分开计数，每分钟最多一封，每小时五封，每天十二封。密码、验证码和会话不包含在导出内容中。
- 文章正文、摘要、分类和随文图片以 JSON 保存。单个版本限制约 500 KB。编辑器在本机压缩图片，Markdown 禁用原始 HTML，图片仅显示内嵌的 JPEG、PNG、WebP。草稿与公开内容独立，写入时检查版本号。删除只移至回收站，恢复到草稿后需重新发布。旧 Hexo 页面和已出刊简报不在文稿管理范围内。
- 数据库触发器保留最近五版文稿和十版信息源设置。备份页按需导出文稿与当前设置。备份含未发表文稿，需私密保管。载入文件后可选择单篇恢复为新草稿，恢复设置要确认。简报按月单独导出。版本历史与原文同库保存，独立副本请另行下载保管。
- 采集目录只接受 feed-registry.json 中登记的源。更新目录时同步主站和社区 Worker 的同名文件。新订阅项需要先人工审查地址和解析方式。只有站内公开订阅源的启停和优先级会通过 /api/community/sources 提供给采集任务。失效时使用上次缓存，既有归档不回写。
- 本地验收使用 node --test admin/test.mjs test.mjs briefs/test.mjs 和独立测试库。不要把预览服务器或模拟邮箱部署到公网。
