"""Editorial copy and figures keyed to exact source URLs. All values are sourced, not inferred."""
from html import escape as esc
import re

SUBS='https://www.ithome.com/1/044/691.htm'
JOBS='https://www.ithome.com/1/044/675.htm'
GEMINI='https://www.ifanr.com/1702691'
LIVE='https://www.ifanr.com/1702719'
POWER='https://www.chinanews.com.cn/cj/2026/12-20/10751855.shtml'
TRADE='https://www.chinanews.com.cn/cj/2026/12-20/10751874.shtml'
MARKET='https://www.chinanews.com.cn/cj/2026/12-18/10750997.shtml'
INDUSTRY='https://www.chinanews.com.cn/cj/2026/12-19/10751722.shtml'

FEATURES={
    'https://techcrunch.com/2026/12/20/in-india-astrology-apps-have-overtaken-dating-apps-with-a-boost-from-ai/':
        ('AI 助推印度占星应用走红，下载量超过交友应用','据 TechCrunch 报道，1 至 11 月，印度占星应用下载量同比增长超过 100%，同期交友应用下载量下降 15%。'),
 SUBS:('美国每百户约有六户为 AI 付费',
 '据 IT 之家转述的 PNC Economics 抽样数据，截至 11 月底，美国受调查家庭中有 6.1% 为 AI 服务付费，比例已超过年初的两倍。付费家庭每月平均花费约 30 美元。\n其中，ChatGPT 的付费家庭占全部样本的 4.4%。在已经为 AI 付费的家庭里，超过三分之二选择了 ChatGPT。约一成付费家庭同时订阅多家服务。'),
 JOBS:('英国招聘数据中，提及 AI 智能体的高级开发岗位薪资高出 57%',
 '据 IT 之家转述的 Indeed 招聘数据，英国招聘广告中，提到 AI 智能体技术的高级软件工程师岗位年薪中位数为 11 万英镑。招聘方关心的是求职者怎样用工具提高效率、交付产品。\n这 57% 衡量的是两组招聘岗位的薪资差距。岗位职责、公司规模也可能不同，不能据此推算个人学会一款工具后的加薪幅度。'),
 GEMINI:('Gemini Helium 单价没变，为什么完成任务更省钱？',
 '据爱范儿报道，Gemini Helium 沿用 Hydrogen 的 API 价格，每百万输入和输出 token 分别为 1.5 美元和 7.5 美元。变化来自完成任务所需的 token 数量。\n报道引用的测试中，Helium 用默认思考档就达到了 Hydrogen 最高档的评测水平，平均任务成本低约 37%。如果你的应用经常处理长输入，仍需按自身输入、输出比例和缓存命中率估算费用。'),
 LIVE:('ChatGPT 语音对话加入实时画面',
 '据爱范儿报道，GPT-Live-1.2 在语音通话中可以连续接收摄像头或共享屏幕的画面。一边操作软件一边提问时，模型能根据画面变化和语音判断何时回应，用户也可以随时打断。'),
 POWER:('11 月用电增长 4.3%，哪些行业拉动了需求？',
 '据中新网报道，11 月全国全社会用电量为 8720 亿千瓦时，同比增速比 10 月回升 2.8 个百分点。前 11 个月累计用电量同比增长 3.7%。\n分部门看，第三产业用电增速达到 11.7%，明显快于第二产业。城乡居民用电也增长了 6.3%，报道提到阶段性寒潮带来的取暖需求。第二产业仍是用电大户，增速与用电规模需要分开看。'),
 TRADE:('前 11 个月进口增长 24.6%，增速快于出口',
 '据中新网报道，韩文秀在中国经济年会上表示，前 11 个月我国进口增速高出出口 6.5 个百分点。出口结构中，中间品占比已达约一半。这类产品往往还要经过下游加工，才能成为最终消费品。'),
 MARKET:('沪指微涨，为什么仍有超过 3700 只个股收跌？',
 '据中新网报道，12 月 18 日 A 股三大指数高开低走，沪指最终上涨 0.10%，深证成指与创业板指收跌。餐饮旅游和酒类板块走强，通信设备、房地产等板块下跌。\n指数反映一组成分股按权重计算的表现，涨跌家数则给每只股票相同的一票。当两者方向不同，只看沪指容易忽略市场内部的分化。'),
 INDUSTRY:('广东传统制造升级，2028 年和 2030 年分别看什么？',
 '据中新网报道，广东十大战略性支柱产业集群中，六个属于传统制造业。当地提出的 23 项举措涵盖技术改造与人才培养。\n到 2028 年，政策目标集中在先进技术普及、数字化改造和品牌建设。到 2030 年，则进一步关注产业链韧性、供应安全和国际竞争力。两个时间点都属于政策目标，实际进度还要看后续数据。')
}

# title, unit, series, explanatory caption
CHARTS={
 SUBS:('美国受访家庭的 AI 付费比例','%', [('任一 AI 服务',6.1),('ChatGPT',4.4),('多家服务',0.6)],'截至 11 月底，分母均为全部受访家庭。多家订阅为约数，各组存在重叠。'),
 JOBS:('英国高级软件工程师岗位年薪差距','', [('未提及智能体',100),('提及智能体',157)],'以未提及智能体的岗位年薪中位数为 100。来源为 Indeed 招聘数据。'),
 GEMINI:('相近评测水平下的平均任务成本','',[('Hydrogen',100),('Helium',63)],'以 Hydrogen 最高档成本为 100，对比 Helium 默认档。仅适用于报道中的评测。'),
 POWER:('11 月各部门用电量同比变化','%', [('第一产业',2.5),('第二产业',2.0),('第三产业',11.7),('城乡居民',6.3)],'各项均与上年同月对比，反映增速。全国同期为 4.3%。'),
 MARKET:('12 月 18 日 A 股收盘涨跌幅','%', [('上证指数',0.10),('深证成指',-0.84),('创业板指',-1.19)],'以此前一个交易日收盘点位为基准。'),
 INDUSTRY:('广东十大战略性支柱产业集群',' 个',[('传统制造业',6),('其他产业',4)],'按产业集群个数划分，未按产值加权。')
}

def market_chart(text):
    """A chart requires all three close-to-close changes in a single sentence."""
    for sentence in re.split('[。！？\n]',text):
        if '收盘' not in sentence:continue
        matches=re.findall(r'(上证指数|沪指|深证成指|创业板指)\s*(收涨|收跌|上涨|下跌|涨|跌)\s*(\d{1,2}(?:\.\d{1,2})?)%',sentence)
        if len(matches)!=3:continue
        values={('上证指数' if k=='沪指' else k):float(n)*(-1 if '跌' in direction else 1) for k,direction,n in matches}
        if len(values)==3 and any(values.values()):
            return 'A 股主要指数收盘涨跌幅','%',list(values.items()),'收盘时各指数相对前一交易日的变化。'

def figure(url,source,body):
    chart=CHARTS.get(url)
    if not chart and source=='中新网':chart=market_chart(body)
    if not chart:return '',''
    title,unit,rows,caption=chart
    floor=min(0,min(x for _,x in rows))
    span=max(0,max(x for _,x in rows))-floor
    zero=-100*floor/span
    bars=[]
    md=[]
    for k,v in rows:
        size=100*abs(v)/span
        pos=zero-size if v<0 else zero
        number=(f'{v:+.2f}' if floor<0 else str(v))+unit
        bars.append(f'<div class="measure"><span>{esc(k)}</span><span class="rail"><i style="left:{pos:.2f}%;width:{size:.2f}%" class="{"negative" if v<0 else "positive"}"></i></span><b>{esc(number)}</b></div>')
        md.append(f'- {k}　{number}')
    return (f'<figure class="data-plate"><figcaption>{esc(title)}</figcaption>{"".join(bars)}<small>{esc(caption)}　数据来源为{esc(source)}。</small></figure>',
            '\n'.join([title,*md,caption]))

# Each review is visible only while both reports are in the actual issue.
REVIEWS={
 (2,'weekly','2026-12-20'):(GEMINI,SUBS,'本周有两笔 AI 账值得分开看。开发者关心模型完成一次任务要花多少钱，家庭用户则要决定是否每月续订。先从 Gemini 的成本对比读起，再看美国消费者的选择。'),
 (2,'monthly','2026-12-31'):(JOBS,LIVE,'这个月可以从两个场景看 AI 如何进入日常工作。语音助手开始根据共享画面回答问题，开发岗位则越来越看重候选人能用智能体交付什么。招聘数据提供了一条观察线索。'),
 (3,'weekly','2026-12-20'):(MARKET,POWER,'看市场表现，既要看指数，也要看有多少股票上涨。读用电数据，同样要区分增速最快的部门和用电量最大的部门。本周这两组数据恰好说明了差别。'),
 (3,'monthly','2026-12-31'):(POWER,TRADE,'本月公布的两组数据都覆盖前 11 个月。全国全社会用电量累计同比增长 3.7%，进口增长 24.6%。一个衡量用电实物量，一个反映对外贸易，读数时要留意统计口径。')
}
SHORT={
 SUBS:'美国 AI 付费家庭占比达到 6.1%',
 JOBS:'英国部分开发岗位出现 57% 的薪资差距',
 GEMINI:'Gemini Helium 如何降低单次任务成本',
 MARKET:'沪指收红，超过 3700 只个股下跌',
 POWER:'第三产业用电量同比增长 11.7%',
 INDUSTRY:'广东公布传统制造业升级时间表',
 TRADE:'前 11 个月进口增速比出口高 6.5 个百分点',
 LIVE:'ChatGPT 在语音对话中接收实时画面'
}
