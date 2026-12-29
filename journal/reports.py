"""Bounded Beijing-time editions, generated from local snapshots."""
from markdown_tools import tools
from insight import analysis, story_id
from reading import clean_text
from article_photos import illustration, pick, suitable
from editorial import FEATURES, CHARTS, SHORT, REVIEWS
from math import ceil
from perspective import lenses, thread, TRACKS
from coverage_news import cluster, citations, pulse, fingerprint, duplicate, canonical_story
import hexi,viewpoint,daily_layout
from intelligence import signature
from providers import MARK,FOLLOW
from pathlib import Path
import json
from calendar import monthrange
from collections import Counter, defaultdict
from datetime import date, timedelta
from html import escape as esc
import re
from publishing import SECTIONS, ROOT, validate, rss

PERIODS={'daily':'日报','weekly':'周报','monthly':'月报'}
LABELS={'应用':'产品与应用','模型':'模型发布','产业':'产业动态','研究':'研究进展','论文':'论文选读',
        '工程':'工程实践','开源':'开源版本','社区':'社区讨论','中国':'国内经济','美国':'美国政策与监管',
        '欧洲':'欧洲央行','政策':'海外央行','市场':'全球市场'}
# Short editorial notes linked to individual sources. Never apply by headline similarity.
NOTES={
 'https://github.com/NVIDIA/warp':
 ('NVIDIA Warp 用 Python 描述 GPU 仿真任务','Warp 面向机器人、物理仿真和机器学习开发者。用它做原型时，可以把单步计算时间与整段仿真时间分开测，看看数据传输和同步占了多少开销。'),
 'https://github.com/openai/whisper':
 ('Whisper 开源语音识别模型','Whisper 使用大规模弱监督数据训练。评估转写效果时，不妨分别测试安静环境、多人重叠说话和专业词汇密集的录音，单个平均错误率容易掩盖场景差异。'),
 'https://github.com/Panniantong/Agent-Reach':
 ('Agent-Reach 把多个平台的检索入口放到命令行','项目提供统一的命令行接口，供智能体读取和搜索不同平台的信息。实际覆盖范围仍取决于各平台的访问权限。'),
 'https://github.com/lusor-ai/lusor':
 ('Lusor 在云端调度真实手机','项目为移动端智能体提供 iPhone 和 Android 真机环境。评估时值得把等待设备的时间、每轮环境重置时间与应用内执行时间分别记录。'),
 'https://github.com/yushui2022/Moltskin-Browser':
 ('Moltskin 为智能体提供独立的浏览器环境','项目基于 Chromium，支持在本地运行不同配置的浏览器。部署前需要确认任务之间的登录状态、历史记录和下载文件能否彻底隔离。'),
 'https://blog.google/products-and-platforms/products/search/new-years-resolutions-tips-2027/':
 ('Google 用搜索工具演示新年计划的制定','Google 介绍了 AI Mode、Search Live、Personal Intelligence 和航班搜索工具在规划个人目标时的用法。'),
 'https://techcrunch.com/2026/12/28/when-openai-ships-your-roadmap-5-lessons-for-ai-founders-in-2027/':
 ('当模型厂商也开始做你的产品','TechCrunch 采访了一位投资人和两位科技公司高管，讨论 OpenAI 和 Anthropic 进入新市场时，创业团队如何保留竞争优势。'),
 'https://techcrunch.com/2026/12/28/ais-gift-to-workers-in-2027-could-be-more-security-holes-to-patch/':
 ('AI 改变不同岗位的工作量','TechCrunch 讨论了初级开发者面临的压力，以及软件安全维护需求可能发生的变化。判断就业影响需要分岗位看招聘和实际工作量。'),
 'https://techcrunch.com/2026/12/28/openai-thinks-perplexity-could-help-put-a-speed-limit-on-ai-researchers-see-some-blind-spots/':
 ('困惑度能衡量前沿模型的能力吗？','TechCrunch 讨论了用困惑度评估模型能力的可能性。模型预测后续文本的难易程度与完成真实任务的表现之间，还需要可比的实验来建立联系。'),
 'https://arstechnica.com/security/2026/12/2026-was-the-year-that-ai-changed-security-forever/':
 ('回看 2026 年 AI 给安全团队带来的变化','Ars Technica 回顾了 AI 在安全工作中的应用及局限。判断工具是否真正减轻了负担，可以比较告警数量、误报和人工复核时间。'),
 'https://www.qbitai.com/2026/12/519626.html':
 ('DeepSeek 开放局部图片搜索，智能体可以指定画面中的一个区域','据量子位报道，DeepSeek 在 12 月 25 日更新了搜索接口文档。开发者可以用文字或图片检索，也可以指定图片中的一块区域。对桌面智能体来说，这意味着可以单独检索截图中的商品。接口支持指定区域，仍需核实客户端实际上传的图片范围。'),
 'https://www.qbitai.com/2026/12/519715.html':
 ('蚂蚁开源 Ling-3.3-flash，沿用上一代参数规模','蚂蚁在量子位刊发的供稿中介绍，新模型保留了上一代的 560B 总参数和 25B 激活参数，支持 1M Token 上下文。判断长任务的实际开销，还需要比较同一任务的推理长度、工具调用次数和重试率。'),
 'https://www.qbitai.com/2026/12/519541.html':
 ('Astra 压缩视频时，会漏掉哪些细节？','据量子位报道，LMMs-Lab 团队用合成视频观察了压缩开关对模型识别小目标的影响。开关前后回答有差异，提示细小变化可能在压缩时丢失。这类黑盒测试能描述特定输入下的行为，无法单独确认模型内部实现。'),
 'https://www.ifanr.com/1703472':
 ('OpenAI 发布以阿达·洛夫莱斯命名的 GPT-Ada','据爱范儿报道，OpenAI 发布新一代前沿模型 GPT-Ada。名字取自英国数学家阿达·洛夫莱斯，她在 19 世纪就提出，计算机器或许也能谱写音乐。'),
 'https://www.ifanr.com/1703424':
 ('Anthropic 同时发布 Claude Opus 5.6 和 Sonnet 5.6','据爱范儿报道，Anthropic 在 OpenAI 发布 GPT-Ada 后推出两款新模型。报道提到了编程和分析能力。比较它们时，需要核对各项测试的任务、工具权限和推理预算是否一致。'),
 'https://www.ithome.com/1/045/681.htm':
 ('台积电据报探索将定制内存堆叠在 AI 逻辑芯片上','IT之家援引《工商时报》报道，台积电正探索利用 SoIC 3D 堆叠技术，将定制 DRAM 和 SRAM 集成到逻辑芯片上。报道描述的方案仍在探索中，量产时间尚未明确。'),
 'https://www.chinanews.com.cn/cj/2026/12-22/10752825.shtml':
 ('A 股午盘三大指数下跌，超过 4200 只个股走低','据中新网午评，通信设备、半导体板块领跌，银行和酒类逆势上涨。这里的涨跌家数统计截至午间休市，全天表现还要看下午的交易。'),
 'https://www.chinanews.com.cn/cj/2026/12-22/10752893.shtml':
 ('11 月末全国充电枪数量同比增长 34.9%','国家能源局公布，截至 11 月底，全国电动汽车充电基础设施共 2606.6 万个，按充电枪计数。一个站点可以配备多把充电枪，因此这个数字不能直接用来估算充电站数量。'),
 'https://www.ithome.com/1/044/686.htm':
 ('微软 AI 负责人用 Claude 开发个性化播客应用','微软 AI 负责人穆斯塔法·苏莱曼在采访中谈到自己如何使用编程工具。他举的例子是一款个性化播客应用，开发时选用了 Anthropic 的 Claude。'),
 'https://www.ithome.com/1/044/673.htm':
 ('三星钱包代码出现智能体代购功能','SammyGuru 在 Samsung Wallet 7.0.22 的代码中发现了智能体商务功能的线索。设计思路是让 Bixby 代用户完成购物和付款。这仍是测试线索，尚不能据此判断开放时间。'),
 'https://www.ithome.com/1/044/671.htm':
 ('马斯克解释 Grok Bot 的用量限制','马斯克在 X 上表示，Grok Bot 的额度政策与服务成本以及用户是否允许数据用于训练有关。'),
 'https://techcrunch.com/2026/12/19/faa-whistleblower-says-ai-rollout-is-leaving-air-traffic-controllers-confused-and-frustrated/':
 ('美国空管人员质疑 AI 工具上线过快','一名美国联邦航空管理局空管人员向 TechCrunch 表示，名为 SMART 的 AI 工具仓促接入工作流程，令部分同事感到困惑。这是受访者的描述，报道的摘要未提供完整的运行评估。'),
 'https://www.chinanews.com.cn/cj/2026/12-19/10751817.shtml':
 ('前 11 个月货物贸易进出口同比增长 20.8%','据中新网转载的报道，今年前 11 个月我国货物贸易进出口总额比去年同期增长 20.8%。这一数字合并了进口与出口，不能直接当作出口增速。'),
 'https://www.chinanews.com.cn/cj/2026/12-19/10751802.shtml':
 ('前 11 个月全国寄递业务量超过 2000 亿件','国家邮政局公布的数据显示，1 至 11 月，邮政行业累计完成寄递业务 2026.3 亿件，同比增长 3.0%。这一口径覆盖整个邮政行业。'),
 'https://blog.google/innovation-and-ai/technology/health/embeddinggemma-biomed/':
 ('Google 将 EmbeddingGemma 用于生物医学检索','文本、图像和单细胞数据能否在同一套检索工具中使用？Google 介绍了面向生物医学的多模态检索与分类方案。'),
 'https://huggingface.co/papers/2612.29130':
 ('StereoGraft 尝试从文字生成双目视频','左右眼看到的画面既要在共同区域保持一致，也要补全只有一只眼睛看得到的部分。论文提出了无需额外训练的分支生成方法。'),
 'https://news.mit.edu/2026/to-adapt-ai-model-to-small-device-keep-training-notes-concise-1217':
 ('MIT 研究团队尝试压缩训练时的计算记录','让模型概括中间计算过程，能否降低小型设备的内存负担？MIT News 介绍了研究团队的做法。'),
 'https://www.boj.or.jp/mopo/mpmdeci/mpr_2026/k261218a.pdf':
 ('日本银行调整货币市场操作方针','日本银行公布了 12 月会议决定。阅读原文时可重点查看利率目标、执行时间和表决结果。'),
 'https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261217a.htm':
 ('美联储就二十多项监管金额门槛征求意见','这些门槛以固定美元金额表示。美联储提议根据经济变化调整门槛，目前仍处在征求意见阶段。'),
 'https://www.chinanews.com.cn/cj/2026/12-18/10750997.shtml':
 ('沪指收涨，深成指与创业板指下跌','中新网报道，超过 3700 只个股收跌。看当天行情时，除了主要指数的涨跌，还可以对照上涨和下跌的股票家数。')
}

TRANSLATIONS=json.loads(Path(__file__).with_name('translations.json').read_text(encoding='utf8'))

def copy_for(row, extracts):
    _,_,title,_,raw,url=row
    if url in FEATURES:return FEATURES[url]
    if url in NOTES:return NOTES[url]
    entry=TRANSLATIONS.get(url)
    if entry and entry[0]==title:return entry[1:]
    body=extracts.get(url) or clean_text(raw)
    if body==title or len(body)<12:body=''
    return title,body

def priority(row,info):
    kind,source,_,_,_,url=row
    title,body=info
    quality=0
    if url in FEATURES:quality+=10
    if url in CHARTS:quality+=3
    if url in NOTES:quality+=5
    if re.search('[一-龥]',title):quality+=2
    if re.search('[一-龥]',body):quality+=2
    if re.search(r'利率|股指|沪指|股市|贸易|汇率|指数|进出口|同比|环比|通胀|制造业|GDP|CPI|央行|监管|债券|货币|IPO',title,re.I):quality+=3
    if kind in ('论文','研究','模型','工程'):quality+=2
    if source in ('Hacker News','llama.cpp'):quality-=4
    if re.search(r'展销|博览会|启动仪式|消费季|招商会|揭牌|文旅|签约仪式',title):quality-=6
    if re.search(r'^.{0,5}(?:早报|晚报|每日速览|早知道|一周回顾)|weekly roundup|named head of|named dean of|签约仪式|智汇行',title,re.I):quality-=16
    if re.search(r'推理成本|智能体|基准测试|开源模型|大模型|大规模生产|多模态|对外直接投资|货币政策|经济数据|净投放|补贴|以旧换新',title):quality+=3
    if not body:quality-=12
    if kind=='中国' and re.search(r'共议|讲科普|展销|开幕|年终特别报道|成立|最后一公里|名酒|重器|试点启动|海洋装备|耕地资源',title) and not re.search(r'规模|利率|成本|收入|同比|营收',title):quality-=8
    if len(body)<62 and not re.search('[一-龥]',body):quality-=2
    return quality

def bounds(day,period):
    if period=='weekly':
        start=day-timedelta(days=day.weekday())
        return start,start+timedelta(days=6)
    if period=='monthly':
        return day.replace(day=1),day.replace(day=monthrange(day.year,day.month)[1])
    return day,day

def edition_day(stamp):
    return date.fromisoformat(stamp[:10])+timedelta(days=int(stamp[11:] >= '21:00'))

def headline(r):
    return copy_for(r,{})[0]

# Refine broad feed categories using only the visible headline.
THEMES={
 2:[('模型与评测',r'GPT|Claude|Gemini|benchmark|大模型|推理模型|评测|Llama|Qwen'),
    ('芯片与算力',r'GPU|芯片|英伟达|算力|NVIDIA|半导体|数据中心'),
    ('具身智能',r'机器人|robot|具身|自动驾驶'),
    ('治理与安全',r'安全|攻击|风险|监管|safety|privacy|security|合规')],
 3:[('权益市场',r'沪指|股票|股市|股指|A\s*股|美股|创业板|港股|纳指|IPO|个股'),
    ('利率与汇率',r'央行|货币|利率|汇率|国债|美联储|加息|降息|FOMC|monetary|interest rate|federal reserve'),
    ('贸易与出口',r'进出口|出口|进口|关税|外贸|贸易|反补贴|trade'),
    ('宏观数据',r'价格指数|GDP|CPI|PMI|通胀|工业增加值|消费品零售|就业|失业|inflation'),
    ('能源与交通',r'原油|油价|充电|能源|发电|电力|汽车|铁路')]}
def topic(i,row,title):
    return next((label for label,pattern in THEMES[i] if re.search(pattern,title,re.I)),LABELS[row[0]])

def distinct(rows):
    seen=set()
    for row in rows:
        key=fingerprint(row[2])
        keys={row[5]}
        if len(key[0])>=10:keys.add(key)
        if keys.isdisjoint(seen):
            seen.update(keys)
            yield row

def guide(i,period,rows,texts):
    if period=='daily':
        # When a model is unavailable, surface the key question and its reasoning.
        # Stay anchored to the lead and keep the story text in full below.
        annotations=lenses(dict(path=SECTIONS[i][0]+'-daily',rows=rows,texts=texts),1)
        if 0 in annotations:
            question,explanation=annotations[0]
            first=explanation.partition('。')[0]
            if len(first)<=110:return question+first+'。'
    seen=set()
    picks=[]
    for row in rows:
        title=texts[row[5]][0].rstrip('。')
        group=topic(i,row,title)
        if group in seen or len(title)>80:continue
        seen.add(group)
        picks.append((group,title))
        if len(picks)==3:break
    if len(picks)<2:return ''
    # A headline digest makes no additional factual claims.
    return '　'.join(f'{group}｜{title}' for group,title in picks)

def trace(book,e,period):
    """Only link to daily issues actually available for the same edition window."""
    if period=='daily':return ''
    days=[d for d in reversed(book.get('daily',[])) if e['span'][:10]<=d['span']<=e['span'][-10:]]
    if not days:return ''
    links=''.join(f'<a href="{d["path"]}" title="{esc(d["texts"][d["rows"][0][5]][0])}">{d["span"][5:].replace("-","/")}</a>' for d in days)
    # Count distinct daily stories in the elapsed part of each comparable period.
    start=date.fromisoformat(e['span'][:10])
    last=date.fromisoformat(days[-1]['span'])
    prev_start,prev_end=bounds(start-timedelta(days=1),period)
    prev_last=prev_end if e['closed'] else min(prev_end,prev_start+(last-start))
    previous=[d for d in book['daily'] if str(prev_start)<=d['span']<=str(prev_last)]
    i=2 if e['path'].startswith('ai-') else 3
    def counts(entries):
        unique={r[5]:topic(i,r,d['texts'][r[5]][0]) for d in entries for r in d['rows']}
        return Counter(unique.values())
    current=counts(days)
    comparable=(e['closed'] and len(previous)==(prev_end-prev_start).days+1 and
                len(days)==(date.fromisoformat(e['span'][-10:])-start).days+1)
    old=counts(previous) if comparable else {}
    caption='日报收录主题 · 按原文链接去重'+('，括号内为上期条数' if comparable else '')
    summary=f'<div class="review-topics"><b>{caption}</b>'
    groups={}
    for j,r in enumerate(e['rows']):
        groups.setdefault(topic(i,r,e['texts'][r[5]][0]),j)
    for key,count in [(k,n) for k,n in current.most_common() if k in groups][:4]:
        note=f'（{old.get(key,0)}）' if comparable else ''
        summary+=f'<a href="#story-{groups[key]}">{key} {count} 条{note}</a>'
    return summary+'</div>'+f'<details class="trace"><summary>按日回看 · {len(days)} 期日报</summary><div>{links}</div></details>'

def choose(rows,limit,boosts=None):
    # Rotate sources, topics and dates before repeating one of them.
    pool=list(distinct(rows))
    score={r[5]:priority(r,copy_for(r,{}))+(boosts or {}).get(r[1],0) for r in pool}
    picks=[]
    sources,topics,days=Counter(),Counter(),Counter()
    def rank(r):
        return (days[edition_day(r[3])],2*topics[r[0]]+2*sources[r[1]]-score[r[5]])
    while pool and len(picks)<limit:
        row=min(pool,key=rank)
        pool.remove(row)
        picks.append(row)
        sources[row[1]]+=1
        topics[row[0]]+=1
        days[edition_day(row[3])]+=1
    return picks

def snapshot(state):
    today=date.fromisoformat(state['checked'][:10])
    for i in (2,3):
        by_day=defaultdict(list)
        additions,via=hexi.candidates(state) if i==2 else ([],{})
        for r in state['news'][i]+additions:
            by_day[edition_day(r[3]).isoformat()].append(r)
        archive=state.setdefault('editions',{}).setdefault(str(i),{})
        for d,rows in sorted(by_day.items()):
            if d in archive and archive[d]['closed']:continue
            boosts=state.get('source_boosts',{})
            pool,links=cluster(rows,lambda r:(priority(r,copy_for(r,state.get('extracts',{})))+boosts.get(r[1],0),len(r[4])))
            if i==2:
                prior=[r for n in (1,2,3) for r in archive.get(str(date.fromisoformat(d)-timedelta(days=n)),{}).get('rows',[])]
                seen={canonical_story(r[5]) for r in prior}
                pool=[r for r in pool if canonical_story(r[5]) not in seen and not any(duplicate(r,p) for p in prior)]
                if not pool:
                    archive.pop(d,None)
                    continue
            selected=pool if i==2 else choose(pool,12,boosts)
            # Retain every distinct upstream event, plus the ordinary newsroom selection.
            found={r[5]:next((via[u] for u in [r[5]]+[l[2] for l in links.get(r[5],[])] if u in via),None) for r in pool}
            if i==2:
                selected.sort(key=lambda r:priority(r,copy_for(r,{}))+boosts.get(r[1],0)+
                    (boosts.get('何夕日报',0) if found[r[5]] else 0),reverse=True)
            archive[d]={'closed':state['checked']>=d+' 21:00','rows':selected,'via':{r[5]:found[r[5]] for r in selected if found[r[5]]},
                        'related':{r[5]:links[r[5]] for r in selected if r[5] in links}}
            if i==2:
                groups,signals=hexi.daily_material(state,d,selected,prior,links)
                archive[d].update(groups=groups,signals=signals)
        for d in list(archive):
            if date.fromisoformat(d)<today-timedelta(days=120):del archive[d]
            elif state['checked']>=d+' 21:00':archive[d]['closed']=True

# Only show a curated lead while every referenced story is still in the selection.
LEADS={
 (2,'daily','2026-12-22'):(['GPT-Ada','Sonnet 5.6','台积电据报'],
 'OpenAI 和 Anthropic 先后发布新模型。比较 GPT-Ada 与两款 Claude 时，除了分数，还要看它们能用哪些工具、每次任务消耗多少计算资源。硬件端，台积电据报正在探索将内存和逻辑芯片叠在一起。'),
 (3,'daily','2026-12-22'):(['4200','充电枪数量'],
 '午间休市时，A 股有超过 4200 只个股下跌，银行和酒类逆势走高。今天公布的另一组数字反映的是更长周期的变化，截至 11 月末，全国充电枪数量同比增长 34.9%。'),
 (2,'daily','2026-12-18'):(['StereoGraft','MIT 研究团队','EmbeddingGemma'],
 '今天从三个研究问题读起。生成双目视频时，左右眼看到的画面如何保持一致？小型设备怎样节约训练内存？文字、图像和单细胞数据又能否放在一起检索？'),
 (3,'daily','2026-12-18'):(['沪指收涨','日本银行调整','美联储就二十'],
 '沪指收涨，但超过 3700 只个股收跌，指数和多数股票走出了不同方向。海外政策也值得分开看，日本银行发布了操作决定，美联储的监管门槛调整仍在征求意见。'),
 (2,'weekly','2026-12-20'):(['Lyria 4','StereoGraft','refusal behavior'],
 '本周生成模型有两条值得对照的进展。Lyria 4 关注多人如何共同制作音乐，StereoGraft 研究如何让双目视频的左右画面协调一致。微软研究院还讨论了小幅修改模型可能带来的安全风险。'),
 (2,'monthly','2026-12-31'):(['v0.35.0','v0.36.0rc0','v5.27.1'],
 '本月的工具链更新可以沿着版本号追踪。vLLM 先发布 0.35.0，随后推出 0.36.0 的候选版。Transformers 则更新到 5.27.1 补丁版。部署前值得分别核对稳定版和候选版的变更记录。'),
 (3,'weekly','2026-12-20'):(['工业增加值同比增长 4.6%','沪指收涨'],
 '本周可以对照两个时间尺度。国家统计局公布的 11 月规模以上工业增加值同比增长 4.6%，反映上月生产情况。周五沪指收涨，但超过 3700 只个股收跌，反映当日市场分化。'),
 (3,'monthly','2026-12-31'):(['居民消费价格同比上涨0.6%','工业增加值同比增长 4.6%','FOMC'],
 '本月公布的两项国内数据都对应 11 月，居民消费价格同比上涨 0.6%，规模以上工业增加值同比增长 4.6%。海外政策部分可对照美联储 12 月议息声明，分开阅读物价、生产和政策信号。')
}

def issues(state,i):
    slug,name=SECTIONS[i]
    today=date.fromisoformat(state['checked'][:10])
    book={}
    for period,label in PERIODS.items():
        buckets=defaultdict(list)
        for d,entry in sorted(state['editions'][str(i)].items(),reverse=True):
            day=date.fromisoformat(d)
            if day<=today:buckets[bounds(day,period)].extend(entry['rows'])
        editions=[]
        for (start,end),rows in sorted(buckets.items(),reverse=True):
            if end<today-timedelta(days=89):continue
            stamp=str(end)+' 21:00'
            cross={}
            if period=='daily':chosen=list(distinct(rows))
            else:
                candidates,cross=cluster(rows,lambda r:priority(r,copy_for(r,state.get('extracts',{})))+state.get('source_boosts',{}).get(r[1],0))
                chosen=choose(candidates,16 if period=='weekly' else 24,state.get('source_boosts'))
            span=str(start) if start==end else f'{start} — {end}'
            extracts=state.get('extracts',{})
            texts={r[5]:copy_for(r,extracts) for r in chosen}
            # Keep the archive intact. Rank only the reader-facing selection.
            chosen.sort(key=lambda r:priority(r,texts[r[5]])+state.get('source_boosts',{}).get(r[1],0),reverse=True)
            useful=[r for r in chosen if texts[r[5]][1] and priority(r,texts[r[5]])>=0]
            daily=state['editions'][str(i)].get(str(end),{}) if period=='daily' else {}
            if daily.get('via'):
                useful=[r for r in chosen if r in useful or r[5] in daily['via']]
            chosen=useful or [r for r in chosen if texts[r[5]][1]] or chosen
            related={}
            via={}
            for row in chosen:
                entry=state['editions'][str(i)].get(str(edition_day(row[3])),{})
                if row[5] in entry.get('via',{}):via[row[5]]=entry['via'][row[5]]
                extra=entry.get('related',{}).get(row[5])
                links={link[0]:link for link in (extra or [])+cross.get(row[5],[])}
                if links:related[row[5]]=list(links.values())[:3]
            if period=='daily' and via:
                # Put one fresh, sourced lead alongside an independent newsroom pick.
                first=next((r for r in chosen if r[5] in via and r[1]!='GitHub' and len(texts[r[5]][1])>=30),None)
                other=next((r for r in chosen if r[5] not in via and len(texts[r[5]][1])>=30),None)
                if first and other:
                    chosen=[r for r in chosen if r==first or r==other]+[r for r in chosen if r!=first and r!=other]
            sources=len({r[1] for r in chosen}|{a[0] for group in related.values() for a in group})
            count=len({edition_day(r[3]) for r in chosen})
            overview=''
            terms,review=LEADS.get((i,period,str(end)),([],None))
            if review and all(any(term in headline(r) for r in chosen) for term in terms):
                overview=review
            review=REVIEWS.get((i,period,str(end)))
            if review and {review[0],review[1]}<={r[5] for r in chosen}:
                chosen.sort(key=lambda r:r[5]!=review[0])
                overview=review[2]
            highlights=chosen[:4]
            path=f'{slug}-{period}-{end}.html'
            writing=state.get('writing',{}).get(path,{})
            quoted={r[5] for r in chosen if extracts.get(r[5])==texts[r[5]][1] or
                    (r[5] in via and r[4]==texts[r[5]][1] and hexi.origin(r[5]))}
            context=state.get('editor_context',{})
            signals=[dict(s) for s in daily.get('signals',[])]
            signal_context=[state.get('hexi',{}).get(s['day'],{}).get('details',{}).get(s['url'],{}).get('text','') for s in signals]
            groups={r[5]:daily['groups'][r[5]] for r in chosen if r[5] in daily.get('groups',{})}
            draft=dict(path=path,rows=chosen,texts=texts,context=context,signal_context=signal_context)
            generated=bool(writing.get('notes')) and writing.get('digest')==signature(draft)
            if generated:
                for j,s in enumerate(signals):
                    if str(j) in writing.get('questions',{}) and 'question' not in s:s['question']='AI 提问 · '+writing['questions'][str(j)]
                if writing['overview']:overview='AI 导读 · '+writing['overview']
                for key,(detail,watch) in writing['notes'].items():
                    url=chosen[int(key)][5]
                    title,copy=texts[url]
                    texts[url]=[title,copy+'\n'+MARK+detail+'\n'+FOLLOW+watch]
            view=viewpoint.choose(chosen,writing.get('viewpoint') if generated else None) if i==2 and period=='daily' else None
            if not overview and view:overview=view['claim']
            if not overview:
                overview=guide(i,period,chosen,texts) or texts[chosen[0][5]][1].split('\n')[0] or texts[chosen[0][5]][0]
            lead=' '.join(dict.fromkeys([texts[chosen[0][5]][0],overview]+[texts[r[5]][0] for r in highlights[1:]]))
            editions.append(dict(path=path,via=via,groups=groups,signals=signals,signal_context=signal_context,viewpoint=view,translations=writing.get('translations',{}) if generated else {},related=related,texts=texts,pictures=state.get("pictures",{}),generated=generated,context=context,extracts=quoted,title=f'{name} {label} · {span}',
                stamp=stamp,closed=state['checked']>=stamp,span=span,rows=chosen,lead=lead,overview=overview,highlights=highlights,
                stats=('' if period=='daily' else f'涵盖 {count} 天 · ')+f'{sources} 个来源 · 收录 {len(chosen)} 条'))
        if editions:book[period]=editions
    return book

def publish(i,book,combined,index):
    slug,name=SECTIONS[i]
    for period,editions in book.items():
        items=[]
        for e in editions:
            index.append([name,e['title'],e['path'],e['stamp'][:10],e['lead']])
            if e['closed']:
                items.append([PERIODS[period],name,e['title'].replace(name+' ','',1),
                              e['stamp'],e['stats']+'。'+e['lead'],ROOT+e['path']])
        combined.extend(items)
        rss(slug,name+' '+PERIODS[period],items,slug+'-'+period+'.xml',limit=90)

def story_image(edition,row):
    # Digests often place an unrelated image beside the lead item.
    if re.search(r'早报|晚报|一周回顾|早知道|每日速览|roundup',edition['texts'][row[5]][0],re.I):return None
    image=edition['pictures'].get(row[5])
    if image and not suitable(image,row[2],edition['texts'][row[5]][0]):
        return None
    return image

def selected_images(e):
    period=e['path'].split('-')[1]
    rows=e['rows']
    used=set()
    picked={}
    # Give the lead first choice, then illustrate different stories without repeating a file.
    def quality(row):
        item=story_image(e,row) or {}
        return (row is rows[0], bool(item.get('alt')),item.get('match',0))
    for row in sorted(rows,key=quality,reverse=True):
        item=story_image(e,row)
        if not item or item['path'] in used:continue
        picked[row[5]]=item
        used.add(item['path'])
        if period!='daily' and len(picked)>={'weekly':5,'monthly':6}[period]:break
    for signal in e.get('signals',[]):
        item=e['pictures'].get(signal['url'])
        if item and item.get('ref')==hexi.page(signal['day']) and item['path'] not in used:
            picked[signal['url']]=item
            used.add(item['path'])
    return picked

def render(i,book,period,n,checked):
    slug,name=SECTIONS[i]
    editions=book[period]
    e=editions[n]
    tabs=''.join(f'<a href="{v[0]["path"]}"'+(' aria-current="page"' if k==period else '')+'>'+PERIODS[k]+'</a>' for k,v in book.items())
    # Bound the picker on long-running sites. Every issue remains reachable via the calendar.
    first=max(0,min(n-15,len(editions)-32))
    options=''.join(f'<option value="{v["path"]}"'+(' selected' if v is e else '')+'>'+v['span']+'</option>' for v in editions[first:first+32])
    prev=f'<a href="{editions[n+1]["path"]}">← 上期</a>' if n+1<len(editions) else ''
    nxt=f'<a href="{editions[n-1]["path"]}">下期 →</a>' if n else ''
    status='已出刊' if e['closed'] else '更新中 · 截至 '+checked
    rows=e['rows']
    daily=period=='daily'
    focus={'daily':'今日焦点','weekly':'本周焦点','monthly':'本月焦点'}[period]
    digest={'daily':'今日速览','weekly':'一周回顾','monthly':'月度回顾'}[period]
    # Readers can move from every overview item directly to its story.
    sections=defaultdict(list)
    for j,row in enumerate(rows[1:],1):
        heading=topic(i,row,e['texts'][row[5]][0])
        sections[heading].append(j)
    if not daily:
        for group in sections.values():group.sort(key=lambda k:rows[k][3])
        sections=dict(sorted(sections.items(),key=lambda pair:-len(pair[1])))
    magazine=i==2 and daily
    if magazine:sections=daily_layout.layout(e)
    if not e['texts'][rows[0][5]][1]:focus='简讯'
    toc='' if magazine else f'<a href="#story-0">{focus}</a>'
    toc+=''.join(f'<a href="#topic-{k}">{esc(title)}<small>{len(group)}</small></a>' for k,(title,group) in enumerate(sections.items(),1))
    glance=[]
    if daily:
        picks=[0]+[group[0] for group in sections.values() if group[0]<len(rows) and rows[group[0]][0]!=rows[0][0]]
        picks+= [j for j in range(1,len(rows)) if j not in picks]
        if i==2:
            picks.sort(key=lambda j:not bool(re.search('[一-龥]',e['texts'][rows[j][5]][0])))
        picks=picks[:4]
    else:
        chronological=sorted(range(len(rows)),key=lambda j:rows[j][3])
        picks=[chronological[round(n*(len(rows)-1)/3)] for n in range(4)]
        picks=list(dict.fromkeys(picks))
    for j in ([] if magazine else picks):
        row=rows[j]
        label=topic(i,row,e['texts'][row[5]][0]) if daily else edition_day(row[3]).strftime('%m/%d')
        glance.append(f'<a href="#story-{j}"><span>{esc(label)}</span>{esc(SHORT.get(row[5],e["texts"][row[5]][0]))}</a>')
    words=' '.join(' '.join(e['texts'][r[5]]) for r in rows)
    words+=' '.join(s['title']+s.get('question','') for s in e.get('signals',[]))
    notes=lenses(e,3 if daily else 1)
    insight,commentary=analysis(book,e,period,notes,MARK,FOLLOW)
    if e.get('viewpoint'):
        insight,commentary=viewpoint.render(e)
        toc='<a href="#edition-view">本站观察</a>'+toc
    words+=' '.join(commentary)
    for question,explanation in notes.values():words+=' '+question+explanation
    minutes=max(1,ceil(len(re.findall('[一-龥]',words))/390+len(re.findall(r'[A-Za-z0-9]+',words))/195))
    lines=['# '+e['title'],status,f'约 {minutes} 分钟']
    intro=e['overview'] if e['overview'] not in (e['texts'][rows[0][5]][0],e['texts'][rows[0][5]][1].split('\n')[0]) else ''
    if not intro and not e['generated']:intro=guide(i,period,rows,e['texts'])
    if e.get('viewpoint') and intro==e['viewpoint']['claim']:intro=''
    if magazine and not e['generated']:intro=''
    if intro:lines.append(esc(intro))
    if 0 in notes and intro.startswith(notes[0][0]):
        question,explanation=notes[0]
        rest=explanation.partition('。')[-1]
        if rest:notes[0]=('如何进一步验证？',rest)
        else:del notes[0]
    if not daily:
        lines.append('## '+digest)
        lines.extend(edition_day(rows[j][3]).strftime('%m/%d')+' · '+esc(e['texts'][rows[j][5]][0]) for j in picks)
    lines.extend(esc(part) for part in commentary)
    picked=selected_images(e)
    tracking=[]
    spotlight=pulse(book,e,TRACKS[slug],tracking) if daily else ''
    history='' if daily else thread(book,e,period)
    if spotlight:
        toc+='<a href="#hot-coverage">热点追踪</a>'
        spotlight=spotlight.replace('<section ','<section id="hot-coverage" ',1)
    if history:
        toc+='<a href="#related-coverage">连续报道</a>'
        history=history.replace('<section ','<section id="related-coverage" ',1)

    annotated=e['generated'] and any('\n'+MARK in text[1] for text in e['texts'].values())
    earlier=[]
    if daily and i==2:
        start=str(date.fromisoformat(e['span'])-timedelta(days=3))
        earlier=[(d,r) for d in book['daily'] if start<=d['span']<e['span'] and d['closed'] for r in d['rows']]
    def story(j):
        kind,source,_,stamp,_,url=rows[j]
        title,copy=e['texts'][url]
        label='原文摘录' if url in e['extracts'] else 'AI 摘要' if e['generated'] and not annotated else ''
        if not copy:label='仅标题'
        lines.append('### '+esc(title))
        if copy:lines.append(esc(copy).replace('\n','\n\n'))
        if url in picked:
            graphic,md=illustration(picked[url],title,source,url)
        else:
            graphic,md='',''
        if md:lines.append(md)
        lines.append(f'{esc(source)} · {stamp} · <{validate(url)}>')
        parts=copy.split('\n') if copy else []
        paragraphs=''
        for part in parts:
            tag=next((label for label in (MARK,FOLLOW) if annotated and part.startswith(label)),None)
            if tag:paragraphs+=f'<p class="editor-note"><b>{tag}</b>{esc(part[len(tag):])}</p>'
            else:paragraphs+=f'<p>{esc(part)}</p>'
        if j in notes:
            question,explanation=notes[j]
            paragraphs+=f'<div class="reading-lens"><small>阅读提示</small><h5>{esc(question)}</h5><p>{esc(explanation)}</p></div>'
            lines.extend(['**阅读提示 · '+question+'**',explanation])
        more=citations(e.get('related',{}).get(url),lines)
        # Surface updates separately from duplicate reporting. A model name alone is insufficient.
        if earlier:
            from coverage_news import release_key
            key=release_key(title)
            if key:
                for prior,old in earlier:
                    if not re.search(r'预告|据报|传闻|拟发布|计划|预计|预览|测试版|或将',old[2]):continue
                    old_key=release_key(re.sub(r'预告|据报|传闻|拟(?=发布)|计划|预计|预览|测试版|或将','',old[2]))
                    if old_key!=key:continue
                    href=prior['path']+'#'+story_id(old[5])
                    more+=f'<a class="lead-credit" href="{href}">发布进展 · 回看 {prior["span"]} 的早期报道 →</a>'
                    lines.append('发布进展 · '+ROOT+href)
                    break
        if url in e.get('via',{}):
            stamp='收录于 '+stamp
        role='focus-story' if j==0 else 'report-story'
        kicker=f'<div class="kicker"><i></i>{focus}　/　{esc(topic(i,rows[j],title))}</div>' if j==0 else ''
        if magazine:kicker=''
        if label:label=' · '+label
        return f'''<article id="story-{j}" class="{role}" data-source="{esc(source)}" data-day="{rows[j][3][:10]}">
        <span id="{story_id(url)}" class="share-anchor"></span>{kicker}<h4><strong>{esc(title)}</strong></h4>{paragraphs}{graphic}{more}
        <div class="byline"><span>{esc(source)} · {esc(stamp)}{label}</span>
        <a href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>
        <button class="save-news" data-url="{esc(url)}">收藏</button></div></article>'''
    if not magazine:lines.append('## '+focus)
    content='' if magazine else story(0)
    for k,(heading,group) in enumerate(sections.items(),1):
        lines.append('## '+heading)
        content+=f'<h3 id="topic-{k}"><small>{k:02}</small>{esc(heading)}</h3>'
        content+=''.join(story(j) if j<len(rows) else daily_layout.signal(e,j,picked,lines) for j in group)
    if magazine:
        content+=spotlight
        spotlight=''
    if tracking:lines.extend(['## 热点追踪',*tracking])
    markdown=tools(e['title'],'\n\n'.join(lines))
    glance_box=f'<div class="recap"><b>{digest}</b>{"".join(glance)}</div>' if len(rows)>1 else ''
    if magazine:glance_box=''
    daily_index=daily_layout.digest(e,sections,picked) if magazine else ''
    opening=f'<p class="standfirst">{"AI 导读 · " if e["generated"] and not annotated else ""}{esc(intro)}</p>' if intro else ''
    return f'''<div class="periods" id="issue-start">{tabs}<a href="{slug}.html#stream">全部快讯</a><a class="archive-link" href="briefs.html?channel={slug}&amp;period={period}">历史简报</a>
    <select class="issue-picker" aria-label="选择期次">{options}</select></div>
    <div class="read-progress" aria-hidden="true"><i></i></div>
    <div class="reader-nav"><button aria-controls="toc-pop" aria-expanded="false">本期目录 ☰</button>
    <a href="#issue-start">返回顶部 ↑</a><div id="toc-pop" hidden>{toc}</div></div>
    <div class="dispatch{" ai-paper" if magazine else ""}"><div class="issue-body">
    <div class="issue-meta"><button type="button" class="save-edition" data-path="{e['path']}" data-title="{esc(e['title'])}">☆ 收藏本期</button><span>{esc(status)}　·　约 {minutes} 分钟</span>{markdown}</div>
    <h2 class="issue-title">{e['title']}</h2>{daily_index}{opening}{trace(book,e,period)}<div class="small-recap">{glance_box}</div>{insight}{spotlight}{content}{history}
    <div class="bar issue-ends">{prev}<a href="#issue-start">回到本期 ↑</a>{nxt}</div></div>
    <aside>{glance_box}<div class="toc"><b>本期目录</b>{toc}</div>
    <div class="subscriptions"><a href="{slug}-{period}.xml">订阅{PERIODS[period]} ↗</a>
    <a href="reports.xml">综合 RSS ↗</a></div><p>北京时间 21:00 截稿，周日与月末另出汇总。</p></aside></div>'''
