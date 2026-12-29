"""Edition context from dated evidence. Source records are never modified."""
from datetime import date, timedelta
from hashlib import sha256
from html import escape
import json
import re
from urllib.parse import quote
from perspective import TRACKS
from topics import TOPICS
from fieldnotes import GUIDES
from publishing import validate

def story_id(url):
    return 'item-'+sha256(url.encode()).hexdigest()[:16]

# Each question specifies an observable outcome and a reason to check it.
ANGLES={
 'ai':[
 (r'评测|基准测试|benchmark','分数变化来自模型还是测试设置？','工具调用、采样次数和推理预算都会改变最终分数。跨榜单排名还会受到样本与评分规则影响。','找采用相同工具权限和预算的对照组，核对分项正确率与每次成功的推理成本。'),
 (r'开源|开放权重','拿到代码后能复现到哪一步？','权重、训练数据和评测脚本的公开范围决定了独立团队能核验哪些结果。可下载的权重也可能限制商用。','检查仓库的许可、模型卡与运行环境，再核对第三方复现实验。'),
 (r'封装|堆叠|带宽|HBM','内存靠近计算单元，哪些任务会先受益？','长上下文推理需要频繁搬运缓存，缩短数据路径有机会减少等待。若瓶颈在计算单元，带宽提升对速度的影响就会小得多。','在相同模型、批量和上下文长度下，对照首字延迟、逐字速度和功耗，再看量产良率。'),
 (r'智能体|agent\b|工具调用','从演示到交付，最容易漏掉哪一步？','智能体往往要连续完成检索、决策和执行。任何一步的重试都可能拉长等待时间，人工接管也会改变自动化的收益。','看同一批真实任务中无需人工接管的完成率，并把失败和重试计入每次成功的成本。'),
 (r'薪资|招聘|岗位','岗位溢价能归因于一项技能吗？','岗位的资历、地区和行业会同时影响薪资与技能要求。招聘广告中的薪资区间也可能与实际录用条件有差距。','对照同一地区、职级和公司规模的岗位，检查薪资差距在分组后是否仍然存在。'),
 (r'视频生成|视频模型|双目视频|文生视频|图生视频','稳定可用的镜头要付出多少成本？','一段展示视频只能说明某一次生成的效果。人物转身、遮挡和镜头切换会放大跨帧不一致，增加重试和修补工作。','用相同分镜统计首轮可用镜头比例和最终每秒成片的成本，保留失败样本。'),
 (r'下载量|付费|订阅|月活','用户尝试之后还会回来吗？','首轮下载和首月付费都受推广节奏影响。持续使用与续费才能检验产品是否进入常用流程。','对照同一批新增用户在下一周期的活跃和续费情况，并单列试用期用户。'),
 (r'模型|Claude|GPT|DeepSeek|Gemini|Qwen|LLM','同一任务换一个模型，代价如何变化？','模型的单价只决定账单的一部分。长输出、工具调用、等待时间和多次重试都会改变一次任务的实际成本。','固定输入、工具权限与验收标准，比较首次成功率，再用总花费除以通过验收的任务数。')],
 'finance':[
 (r'净利润|营收|营业收入|财报|企业利润','收入变化能传导到利润吗？','销售额还会受到并表范围、产品结构和售价影响。成本、税率与一次性损益能让利润走出不同方向。','对照同口径毛利率、经营现金流和扣除一次性损益后的利润。'),
 (r'消费品|零售额|消费支出','消费增长集中在哪些品类？','单个热门品类在基数较小时容易录得较高增幅，对整体消费的贡献还要看销售份额。','检查同一统计期各品类销售额和上年基数，分开观察线上渠道与全部零售。'),
 (r'汇率|人民币中间价|美元指数','汇率波动对企业成本的影响有多大？','外币收入和支出可以相互抵消，汇率影响取决于企业的净敞口与结算日。','核对采购和销售的结算币种、套期保值比例及合同到期时间。'),
 (r'充电枪|充电桩','装机增长能缩短高峰排队吗？','私人设备增加能改善家庭充电条件，公共站点的体验还取决于位置、功率和同时可用的枪数。全国总量会掩盖区域差异。','分开核对公共与私人新增量，再看同一片区高峰时段的利用率和平均等待时间。'),
 (r'沪指|大盘|个股|A 股|A股|创业板','指数方向和多数股票的表现一致吗？','权重股对指数影响更大，少数大市值公司的涨跌就可能拉开指数与普通个股的差距。','在同一收盘时点核对涨跌家数、个股涨跌幅中位数和权重股贡献，盘中快照单独看。'),
 (r'逆回购|降息|加息|利率|美联储','资金成本会怎样传递给借款人？','短端利率首先影响机构的融资条件。存量贷款的变化还取决于定价方式和重定价日期。','对照同期限的资金价格和新增贷款利率，并核实政策实际生效日期。'),
 (r'CPI|PPI|价格指数|物价','价格变化来自基数还是当期供需？','同比受到上年同期水平影响，环比则易受季节因素干扰。分项权重也会改变总指数的方向。','对照同口径环比和往年同期季节性，再核对主要分项对总指数的贡献。'),
 (r'出口|进口|外贸|关税','贸易金额变化，量和价各占多少？','以金额衡量的贸易会同时受到实际数量、单价、汇率及产品结构影响。提前交货也可能改变月份之间的分布。','在同一币种和产品分类下比较数量与单价，再检查相邻月份是否出现反向变化。'),
 (r'资本监管|监管框架|监管机构|巴塞尔|征求意见|咨询文件','哪些要求已经开始约束机构？','监管讨论、征求意见、正式发布和执行之间存在时间差。市场参与者能预先调整计划，合规义务则取决于生效条款。','查阅监管机构的原始文件，核对适用机构、过渡期和首次报送日期。'),
 (r'工业增加值|制造升级','产量增加会带来多少新增价值？','增加值扣除了中间投入，和产品销售额的口径不同。结构变化也可能让少数高增长行业拉动整体。','对照分行业增速与权重，再查看企业利润和订单能否支持持续扩产。'),
 (r'国债余额|持有的.*国债','持仓变化代表主动交易吗？','持有余额反映一个时点的存量。旧券到期、新增买入和主动卖出都会改变余额，仅凭余额难以区分方向。','按券种核对到期表、实际买入记录和统计时点，区分被动到期与主动减持。'),
 (r'投资|产能|投产|产量|用电|生产线','新增供给能转化为实际产出吗？','项目投产之后还有爬坡期，订单、设备利用率和库存共同决定实际交付量。行业合计数还会受到企业规模影响。','对照同一行业的产量、开工率和库存变化，并核对统计期是否一致。')]
}

def analysis(book,e,period,notes,mark,follow):
    channel=e['path'].split('-')[0]
    candidates=[]
    for j,row in enumerate(e['rows']):
        title,body=e['texts'][row[5]]
        if not body.strip():continue
        parts=body.splitlines()
        detail=next((p[len(mark):] for p in parts if p.startswith(mark)),None)
        watch=next((p[len(follow):] for p in parts if p.startswith(follow)),None)
        if detail and watch:
            candidates.append((0,j,title,'这条消息会影响什么？',detail,watch,True))
            continue
        for pattern,q,why,check in ANGLES[channel]:
            if re.search(pattern,title,re.I):
                candidates.append((1,j,title,q,why,check,False))
                break
    if not candidates:return '',[]
    _,j,title,question,why,watch,modelled=min(candidates)
    row=e['rows'][j]
    end=date.fromisoformat(e['span'][-10:])
    start=end-timedelta(days=6) if period=='daily' else date.fromisoformat(e['span'][:10])
    # Explicit subject matches only. No implicit comparisons across different metrics.
    subject=next((k for k in TRACKS[channel] if k.casefold() in title.casefold()),None)
    matches={}
    if subject:
        for daily in book.get('daily',[]):
            if not daily['closed'] or not str(start)<=daily['span']<=str(end) or daily['path']==e['path']:continue
            for n,r in enumerate(daily['rows']):
                headline=daily['texts'][r[5]][0]
                if r[5]!=row[5] and headline!=title and subject.casefold() in headline.casefold():
                    matches.setdefault(daily['span'],(headline,daily['path']+'#'+story_id(r[5])))
    label={'daily':'今日解读','weekly':'本周解读','monthly':'本月解读'}[period]
    anchor='#story-'+str(j)
    text=title
    lines=['## '+label,question,text]
    evidence=''
    if period!='daily':
        # Count actual reporting days only. Never treat missing reports as zero activity.
        covered=[d for d in book.get('daily',[]) if d['closed'] and str(start)<=d['span']<=str(end)]
        if covered:
            in_scope={r[5] for d in covered for r in d['rows']}
            overlap=sum(r[5] in in_scope for r in e['rows'])
            if overlap:
                note=f'已出刊的 {len(covered)} 期日报中可回溯 {overlap} 条本期报道'
                evidence=f'<small class="edition-evidence">{note}</small>'
                lines.append(note)
    background=''
    if matches:
        first=sorted(matches)[-1]
        previous,href=matches[first]
        prefix={'daily':'近七天','weekly':'本周','monthly':'本月'}[period]
        background=f'<div><b>{prefix}相关报道</b><a href="{escape(href)}">{first[5:]}　{escape(previous)}</a></div>'
        lines.append(first+' · '+previous)
        if len(matches)>1:
            first=min(matches)
            previous,href=matches[first]
            background=f'<div><b>较早报道</b><a href="{escape(href)}">{first[5:]}　{escape(previous)}</a></div>'+background
            lines.append(first+' · '+previous)
    # Quote one intact sentence from the source text, never the generated commentary.
    primary=e['texts'][row[5]][1].split(mark)[0].split(follow)[0]
    quote=next((s.strip() for s in re.split(r'(?<=[。！？])|\n',primary)
                if 22<=len(s.strip())<=135 and s.strip().endswith(('。','！','？','.')) and s.strip()!=title and 'http' not in s),'')
    if quote and row[5] in e.get('extracts',set()):
        evidence+=f'<blockquote>{escape(quote)}<cite>{escape(row[1])} · {escape(row[3][:10])}</cite></blockquote>'
        lines.append('报道摘录 · '+quote)
    # Preserve the full editorial paragraphs in the story. Summarize their first complete sentence here.
    def lead(s):
        return re.split(r'(?<=[。！？])',s)[0]
    if modelled:why,watch=lead(why),lead(watch)
    else:notes.pop(j,None)
    lines.extend(['影响条件 · '+why,'后续观察 · '+watch])
    out=f'''<section class="issue-insight"><small>{label}　/　{"AI 辅助" if modelled else "阅读视角"}</small>
    <h3>{escape(question)}</h3><div><b>报道依据</b><a href="{anchor}">{escape(text)}</a></div>{background}
    <div><b>影响条件</b><span>{escape(why)}</span></div><div><b>后续观察</b><span>{escape(watch)}</span></div>{evidence}</section>'''
    return out,lines

def recommendations(books,en_books,posts,picks):
    # Everything here already has a public page. Omit draft editions and private manuscripts.
    rows=[]
    for english,collection in enumerate((books,en_books)):
        prefix='en/' if english else ''
        for slug,(pattern,names,titles,*_) in TOPICS.items():
            rows.append([prefix+'topic-'+slug+'.html',titles[english],names[english],'专题',''])
        for i,book in collection.items():
            for issue in book.get('daily',[]):
                if not issue['closed']:continue
                for n,row in enumerate(issue['rows'][:5]):
                    title=row[1] if english else issue['texts'][row[5]][0]
                    rows.append([prefix+issue['path']+'#story-'+str(n),title[:130],'','AI' if i==2 else '金融',issue['span']])
    for path,title,tags in posts:
        rows.append([quote(path),title,' '.join(tags),'笔记',path[:10].replace('/','-')])
    for _,slug,category,title,*_ in GUIDES:
        rows.append(['en/note-'+slug+'.html',title,category,'笔记',''])
    for paper,url,title,_ in picks[:30]:
        rows.append([validate(url),title+' · '+paper['title'] if title!=paper['title'] else title,'','论文',paper['date']])
    return 'window.readingLinks='+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';'
