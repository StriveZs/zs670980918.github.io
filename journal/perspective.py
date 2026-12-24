"""Reader's annotations computed solely from an issue and its earlier published dailies.
No changes to the immutable archive, no additional model requests."""
import re
from html import escape
from collections import defaultdict
from decimal import Decimal, localcontext
from datetime import date,timedelta

# Require both a subject and a specific measurement or event before explaining it.
LENSES={
 'ai':[
  (r'模型|Claude|GPT|Gemini',r'每百万|token.{0,12}(?:价格|用量|成本)',
   '怎样比较一次任务的成本？','输入和输出通常分别计价。把两类用量各自乘以对应单价，再加上重试和工具调用的开销，才得到一次任务的账单。比较模型时还要把失败的尝试算进去，按最终成功的任务数分摊。'),
  (r'应用|app',r'下载量|downloads','下载增长，用户留下来了吗？','同一人可以在不同设备上重复下载，老用户也可能重新安装。判断需求是否持续，可以追踪同一批新增用户在一段时间后的活跃率，再看其中有多少人付费。'),
  (r'芯片|内存|DRAM',r'堆叠|封装','堆叠为什么会影响推理速度？','生成长文本时，处理器要反复读取权重和上下文缓存。把存储器放得更近有机会提高带宽，但收益取决于任务是否在等待数据。比较相同批量和上下文长度下的吞吐与功耗，才能判断系统端的改善。'),
  (r'收购|并购',r'审查|批准|监管','交易走到哪一步了？','宣布交易、通过监管审查和完成交割是不同节点。审查期间还可能增加附带条件。判断双方何时能整合产品，需要看最终决定和交割公告。'),
  (r'模型|GPT|Claude|Gemini',r'评测|基准|编程|推理预算|跑分|benchmark',
   '榜单上的优势能带到项目里吗？','一次答对和多次尝试后选出正确答案，衡量的能力不同。复现时应固定任务集、工具权限和时间上限，分别报告首次成功率、最终成功率与成本。这样才看得出能力提升来自模型还是更多尝试。')],
 'finance':[
  (r'GDP|国内生产总值',r'第一产业|农业一产','增加值占比能说明农业的全部影响吗？','第一产业增加值衡量这一环节新创造的价值。农产品进入加工厂后，新增的加工价值归入工业，运输和零售环节又计入服务业。分析农产品供给变化的影响，还应追踪下游加工成本和居民食品支出。'),
  (r'逆回购',r'央行|公开市场','操作规模等于净投放吗？','逆回购到期时资金会回笼。判断当日净投放，需要从新操作金额里扣除当日到期金额。不同期限还对应不同的回笼日期，不能把单日投放额当作长期流动性增量。'),
  (r'个股|家数|只股票|只个股',r'指数|沪指|上证|创业板','指数与涨跌家数，分别反映什么？','涨跌家数把每只股票看作一票，指数则按编制规则赋予成分股不同权重。要判断跌幅是否集中，可以在同一时点对照个股涨跌幅中位数和权重股对指数的贡献。'),
  (r'充电枪|充电桩',r'同比|总数|万个','设备增长能缓解排队吗？','充电设备的地理分布、可用时段和单枪功率都会影响等待时间。判断补能是否更方便，先区分公用和私人设备，再看高峰时段的利用率与故障率。'),
  (r'产线|生产线|投产',r'设计产能|设计月产能|点亮','从投产到交付还要看什么？','设计产能描述生产线在设定条件下能处理的数量。可交付数量还取决于开工率、良率和客户验证进度。产线调试阶段，投料量可能先上升，合格品出货会更晚。'),
  (r'价格指数|CPI|PPI|物价',r'同比|环比','这次价格变化怎么读？','同比以去年同月为基准，环比以相邻上期为基准。去年基数偏低时，即使近期价格变化不大，同比也可能偏高。判断近期方向还要结合连续几期环比和季节因素。'),
  (r'加息|降息|政策利率',r'央行|美联储|基点','政策利率如何传到借款成本？','浮动利率贷款通常在重定价日调整，存量固定利率贷款往往要到再融资时才受影响。观察传导速度，可以分别跟踪新发放贷款的利率和存量贷款的平均利率。')]
}
# Use exact named entities, never just a broad category such as "technology".
TRACKS={
 'ai':['OpenAI','Anthropic','Claude','Gemini','DeepSeek','Hugging Face','英伟达','台积电','豆包','ChatGPT','谷歌','特斯拉','Qwen'],
 'finance':['逆回购','沪指','创业板指','美联储','欧洲央行','中国人民银行','人民币汇率','充电枪','工业增加值','居民消费价格','国债收益率','原油','绿证']}
def calculation(text):
    """Only compare prices quoted together in the same sentence and the same unit."""
    pair=re.search(r'每百万输入和输出\s*token\s*分别为\s*([0-9]{1,5}(?:\.[0-9]{1,5})?)\s*美元和\s*([0-9]{1,5}(?:\.[0-9]{1,5})?)\s*美元',text,re.I)
    if not pair:return
    incoming,outgoing=map(Decimal,pair.groups())
    if not 0<incoming<outgoing:return
    with localcontext() as ctx:
        ctx.prec=16
        multiple=outgoing/incoming
        if multiple!=multiple.to_integral() or multiple>100:return
    return ('输出长度怎样影响账单？',
        f'每百万输出 token 的单价是输入的 {int(multiple)} 倍（{pair[2]} ÷ {pair[1]}）。按这组报价，在没有缓存折扣的条件下，少生成一段输出，节省的费用相当于少读入其 {int(multiple)} 倍长度的输入。比较两次运行，要分别记录输入、输出和重试用量。')

def trade_share(body):
    """Compute a share only with the same city, unit and explicit year-to-date period."""
    if len(body)>1500:return
    amount=r'([0-9]{1,8}(?:\.[0-9]{1,3})?)亿元'
    match=re.search(r'今年1月至(\d{1,2})月，[^，。\n]{0,12}?([一-龥]{2,4})市民营企业进出口值[^。\n]{0,20}?达'+amount+
                    r'[^。\n]*。\s*(?:数据显示，)?今年前\1个月，\2全市进出口总值[^。\n]{0,20}?达'+amount,body)
    if not match:return
    _,_,part,total=match.groups()
    a,b=Decimal(part),Decimal(total)
    if not 0<a<b:return
    pct=(a*100/b).quantize(Decimal('.1'))
    return ('当地民营企业占了多少进出口额？',
            f'用同期民营企业进出口额 {part} 亿元除以全市进出口总额 {total} 亿元，得到约 {pct}%。这表示民企在当地进出口总额中的份额。要判断电动汽车对增长的贡献，还需要该品类本期和上年同期的出口额。' if '电动汽车' in body else
            f'按原文金额计算，{part} ÷ {total} 约为 {pct}%。这个比例表示民企在当地进出口总额中的份额。要判断民企对增长的贡献，还需要把民企的同比增量与全市的同比增量作比较。')

LENSES['ai'].extend([
 (r'模型|智能体|agent',r'异常行为|失控|越权|安全评估',
  '实验中的异常行为能推到日常使用吗？','先核对实验给了智能体哪些权限、它能与谁交互，以及是否有人刻意诱导。个案可以暴露一种失败方式。要判断风险有多常见，还需要相同设置下的总试验次数、失败次数，以及收紧权限后的对照结果。'),
 (r'访问量|访问次数|流量',r'官网|网站|网页',
  '访问量能代表有多少人在用吗？','网站访问量会把同一个人的多次访问计入，也可能漏掉客户端和 API 的使用。判断增长来自新增用户还是老用户更频繁地使用，可以对照同口径的独立访客数和人均访问次数。'),
 (r'视频|跨帧',r'生成|多模态|合成',
  '怎样区分单帧质量和跨帧稳定性？','可以固定输入和采样设置，观察物体经过遮挡、转身或镜头移动后，纹理和位置能否接续。单帧细节清晰并不能说明时间一致性。比较速度时还要对齐分辨率、帧数和硬件。'),
 (r'语音|录音|音频|声音',r'识别|还原|推断|辨字',
  '识别结果对录制条件有多敏感？','需要核对训练和测试是否使用同一批人、同一设备或同一房间。若测试样本与训练环境相似，模型可能利用背景噪声等额外线索。换人、换设备和加入环境噪声后的准确率更能说明适用范围。')])
LENSES['finance'].extend([
 (r'以旧换新|消费补贴',r'人次|交易额|销售额',
  '补贴覆盖面如何衡量？','同一个人多次购买可能贡献多个人次。判断政策覆盖了多少人，需要去重后的参与人数。估算新增消费还要对照没有补贴时的销售趋势，并观察活动结束后是否出现需求回落。'),
 (r'投资|外贸|出口',r'累计|前.{1,3}个月|1[-至—]\d+月',
  '累计增长能说明最近一个月的变化吗？','用本期累计额减去上期累计额，才能得到当月金额。再对照上年同月，就能判断最近一个月的增速。两期数据的币种、统计范围和修订口径要一致，累计增速之间不能直接相减。')])

def lenses(edition,limit=3):
    """At most one distinct explanation per article. Prefer reproducible calculations."""
    channel=edition['path'].split('-')[0]
    found={}
    used=set()
    for calculate in (True,False):
        for i,row in enumerate(edition['rows']):
            if len(found)>=limit:return found
            title,body=edition['texts'][row[5]]
            if i in found or not body or 'AI 解读 · ' in body:continue
            if calculate:
                result=calculation(body) if channel=='ai' else trade_share(body)
                if result and result[0] not in used:
                    found[i]=result
                    used.add(result[0])
                continue
            text=title+' '+body
            for subject,signal,question,explanation in LENSES[channel]:
                if question in used:continue
                if any(piece in body for piece in ('按权重计算','给每只股票相同的一票','证券权重')) and '涨跌家数' in question:continue
                if re.search(subject,text,re.I) and re.search(signal,text,re.I):
                    found[i]=(question,explanation)
                    used.add(question)
                    break
    return found

def thread(book,e,period):
    channel=e['path'].split('-')[0]
    end=date.fromisoformat(e['span'][-10:])
    start=end-timedelta(days=6) if period=='daily' else date.fromisoformat(e['span'][:10])
    topics=defaultdict(dict)
    for row in e['rows'][:6]:
        title=e['texts'][row[5]][0].casefold()
        for word in TRACKS[channel]:
            if word.casefold() in title:topics.setdefault(word,{})
    if not topics:return ''
    seen=set()
    for daily in reversed(book.get('daily',[])):
        if not str(start)<=daily['span']<=str(end):continue
        if not daily['closed'] and daily['path']!=e['path']:continue
        for j,row in enumerate(daily['rows']):
            title=daily['texts'][row[5]][0]
            if row[5] in seen:continue
            seen.add(row[5])
            for word,days in topics.items():
                if word.casefold() in title.casefold():
                    days.setdefault(daily['span'],(daily['path'],j,title))
    if period=='daily':topics={k:v for k,v in topics.items() if str(end) in v}
    if not topics:return ''
    name=max(topics,key=lambda k:len(topics[k]))
    entries=sorted(topics[name].items())
    if len(entries)<2:return ''
    if len(entries)>3:entries=[entries[0],entries[len(entries)//2],entries[-1]]
    items=[]
    for day,(path,index,title) in entries:
        href=('' if path==e['path'] else path)+'#story-'+str(index)
        items.append(f'<a href="{escape(href)}"><time datetime="{day}">{day[5:].replace("-","/")}</time>{escape(title)}</a>')
    return f'<section class="follow-thread"><h3>追踪 {name}</h3>'+'\n'.join(items)+'</section>'
