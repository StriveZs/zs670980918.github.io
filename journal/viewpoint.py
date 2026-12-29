"""Evidence-linked editorial judgement, separate from reporting and the author's own voice."""
from html import escape
from providers import checked_text, check_claims, grams
from insight import story_id
import re

SCHEMA={'type':'object','properties':{
    'ids':{'type':'array','items':{'type':'integer'}},
    'claim':{'type':'string'},'reason':{'type':'string'},'test':{'type':'string'}}}
RULES=(
    '另在 JSON 顶层返回 viewpoint，字段 ids 为本期两条不同来源、不同事件的整数 id，'
    'claim 是本站对两者的一个可争议的明确判断（18 至 48 字），reason 用 120 至 220 字分别说清两条报道提供的具体事实、'
    '它们之间的机制和一种合理的相反解释，test 用 45 至 110 字说明怎样的可观察结果会推翻上述判断。'
    '只比较有实质关联的材料。不要把报道同时出现当成因果，不冒充作者个人经历，不把观点当成事实。'
    '不要与导读及逐条解读重复。证据不足则省略 viewpoint。')
def check(raw,data):
    if not isinstance(raw,dict):return
    ids=raw.get('ids')
    if not isinstance(ids,list) or len(ids)!=2 or any(type(i)!=int for i in ids) or ids[0]==ids[1]:return
    rows=[r for r in data if r['id'] in ids]
    if len({r['source'] for r in rows})!=2:return
    if all('量子位' in r['source'] for r in rows):return
    try:
        claim=checked_text(raw['claim'],14,72)
        reason=checked_text(raw['reason'],85,330)
        test=checked_text(raw['test'],30,170)
        text=' '.join([claim,reason,test])
        if re.search('我亲自|我曾|亲测|我认为|本人|据我|我用过|我在',text):return
        refs=[r['title']+' '+r['body']+' '+r.get('context','') for r in rows]
        a,b=map(grams,refs)
        if not (grams(reason)&(a-b) and grams(reason)&(b-a)):return
        ref='。'.join(refs)
        check_claims(text,ref)
        if len(grams(reason)-grams(ref))<50 or len(grams(test)-grams(reason)-grams(ref))<15:return
        return dict(claim=claim,reason=reason,test=test,ids=ids)
    except (KeyError,ValueError):return

def choose(rows,view):
    if view:
        return dict(claim=view['claim'],reason=view['reason'],test=view['test'],
                    refs=[rows[n][5] for n in view['ids']],ai=True)
    # An editorial comparison only applies to the exact supporting articles.
    refs=['https://www.qbitai.com/2026/12/519626.html','https://www.ithome.com/1/048/841.htm']
    if set(refs)<={r[5] for r in rows}:
        return dict(refs=refs,ai=True,
            claim='智能体只需搜一件商品，就不该拿到整张截图。',
            reason='DeepSeek 允许指定局部区域搜图。英国金融行为监管局提醒消费者，别把银行登录信息交给智能体。把这两条放在一起看，值得追问的是，智能体为了找一件商品，究竟能看到多少与任务无关的信息？如果它先把整张截图发到云端，再指定搜索区域，搜索结果可能更准，账户信息却已经离开设备。',
            test='用同一批购物任务对照整屏上传和设备端裁剪，记录任务成功率及实际发出的敏感字段。如果裁剪反而触发更多整屏重试，局部搜索就未必更安全。')

def validate(view,urls):
    if not view:return
    if (not isinstance(view,dict) or type(view.get('ai')) is not bool or
        not isinstance(view.get('refs'),list) or len(view['refs'])!=2 or
        not all(isinstance(u,str) and u in urls for u in view['refs']) or len(set(view['refs']))!=2 or
        not all(isinstance(view.get(k),str) and 0<len(view[k])<=350 and
            not re.search(r'[<>\x00-\x1f]',view[k]) for k in ('claim','reason','test'))):
        raise ValueError('Bad edition viewpoint')

def render(e):
    v=e['viewpoint']
    label='本站观察'+(' · AI 辅助' if v['ai'] else ' · 编辑手记')
    lines=['## '+label,v['claim'],v['reason'],'如何验证 · '+v['test']]
    links=''
    for j,url in enumerate(v['refs'],1):
        row=next(r for r in e['rows'] if r[5]==url)
        title=e['texts'][url][0]
        links+=f'<a href="#{story_id(url)}"><b>0{j}　{escape(row[1])}</b>{escape(title)} ↓</a>'
        lines.append('依据 · '+row[1]+' · '+title)
    return f"""<section class="edition-view" id="edition-view"><small>{label}</small>
    <h3>{escape(v['claim'])}</h3><p>{escape(v['reason'])}</p>
    <p class="view-test"><b>如何验证</b>{escape(v['test'])}</p>
    <div>{links}</div></section>""",lines
