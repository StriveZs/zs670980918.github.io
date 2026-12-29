"""Conservative matching within a single Beijing edition. Preserve other outlets as citations."""
import re
import unicodedata
from difflib import SequenceMatcher
from functools import lru_cache
from html import escape
from datetime import date,timedelta
from publishing import validate

@lru_cache(maxsize=4096)
def fingerprint(title):
    text=unicodedata.normalize('NFKC',title[:300]).casefold().replace('−','-')
    text=re.sub(r'^(快讯|速报|独家|刚刚|最新消息)[：:丨｜| ]+','',text)
    text=re.sub(r'正式发布|重磅发布|宣布推出|正式推出','发布',text)
    flags=tuple(bool(re.search(p,text)) for p in [
        r'否认|未|没有|不再|暂停|取消|辟谣|停止|\bnot\b',r'据传|据悉|计划|或将|拟|预计|将于|有望|传闻|可能|据报',
        r'午盘|午间|午评|盘中|早盘',r'收盘|收涨|收跌|收市',r'上涨|增长|涨|提高|上调|增加|rise|gains?',
        r'下跌|下降|跌|降低|下调|减少|fall|drops?',r'同比',r'环比',r'开源',r'预览|测试版|beta',r'发布'])
    numbers=tuple(re.findall(r'[+-]?\d+(?:\.\d+)*(?:%|万亿|亿|万|个百分点|基点|美元|元)?',text))
    models=tuple(sorted(re.findall(r'[a-z][a-z\d.-]*',text)))
    key=re.sub(r'[\W_]','',text)
    return key,numbers,flags,models

def same_event(left,right):
    a,*guard=fingerprint(left)
    b,*other=fingerprint(right)
    if guard!=other or min(len(a),len(b))<10:return False
    if a==b:return True
    # Near-identical earnings headlines can differ only by the company or region.
    if a[:4]!=b[:4]:return False
    if min(len(a),len(b))<16 or min(len(a),len(b))<max(len(a),len(b))*.76:return False
    shingles=lambda s:{s[k:k+3] for k in range(len(s)-2)}
    x,y=shingles(a),shingles(b)
    return len(x&y)>=.68*min(len(x),len(y)) and SequenceMatcher(None,a,b,autojunk=False).ratio()>=.84

def canonical_story(url):
    from urllib.parse import urlsplit,parse_qsl,urlencode
    u=urlsplit(url)
    params=[(k,v) for k,v in parse_qsl(u.query,keep_blank_values=True)
            if not re.fullmatch(r'utm_[a-z_]+|fbclid|gclid|mc_cid|mc_eid',k,re.I)]
    # Article fragments are anchors, except on hash-routed sites.
    fragment=u.fragment if u.fragment.startswith(('/','!')) else ''
    return (u.scheme,u.netloc.lower(),u.path,urlencode(params),fragment)

@lru_cache(maxsize=8192)
def paper_id(url):
    match=re.fullmatch(r'https://(?:arxiv\.org/(?:abs|pdf)|huggingface\.co/papers)/(\d{4}\.\d{4,5})(?:v1)?(?:\.pdf)?/?',url)
    return match[1] if match else ''

@lru_cache(maxsize=8192)
def release_key(title):
    # Only join unequivocal releases with the same version, variants and numbers.
    s=unicodedata.normalize('NFKC',title).casefold()
    if re.search(r'拟|或将|计划|据报|传闻|预计|预告|内测|测试版|预览|否认|撤|暂停|推迟|更正|修正|辟谣|取消|未|不再|首测|评测|实测|体验|接入|支持|降价|涨价|对比|复现|rumou?r|beta|preview|delay|\bwill\b',s):return
    if not re.search(r'发布|推出|上线|开源|\b(?:ships|releases|launches|introduces)\b',s):return
    if re.search(r'插件|配件|报告|榜单|教材|课程|指南|教程|工具包|定价|合作|训练数据|适配|补丁|更新|新功能|基准|排行榜',s):return
    versions=re.findall(r'(?<![a-z0-9])((?:gpt|claude|gemini|qwen|deepseek|llama|ling|mimo)(?:[- ](?:opus|sonnet|haiku))?)[ -]?v?(\d+(?:\.\d+)+)',s)
    if len(versions)!=1:return
    variants=tuple(sorted(re.findall(r'flash|lite|pro\b|plus|mini|nano|max|turbo|reasoning|coder|vision|instruct|chat|audio|instant|thinking|增强版|极速版',s)))
    return (versions[0][0].replace('-',' '),versions[0][1],variants,fingerprint(title)[1],bool(re.search('开源|open.source',s)))

def duplicate(a,b):
    if paper_id(a[5]) and paper_id(b[5]):return paper_id(a[5])==paper_id(b[5])
    if same_event(a[2],b[2]):return True
    if a[0] in ('模型','研究','应用','产业','开源') and b[0] in ('模型','研究','应用','产业','开源'):
        key=release_key(a[2])
        return bool(key and key==release_key(b[2]))
    return False

def cluster(rows,score):
    groups=[]
    urls=set()
    for r in sorted(rows,key=score,reverse=True):
        key=canonical_story(r[5])
        if key in urls:continue
        urls.add(key)
        group=next((g for g in groups if duplicate(g[0],r)),None)
        if group is None:groups.append([r])
        elif len(group)<4 and all(s[1]!=r[1] for s in group):group.append(r)
    links={g[0][5]:[[r[1],r[2],r[5]] for r in g[1:]] for g in groups if len(g)>1}
    return [g[0] for g in groups],links

def citations(entries,lines):
    if not entries:return ''
    items=[]
    for src,title,url in entries[:3]:
        url=validate(url)
        items.append(f'<a href="{escape(url)}" rel="noopener noreferrer" target="_blank"><b>{escape(src)}</b>{escape(title)} ↗</a>')
        lines.append(f'相关报道 · {escape(src)} · {escape(title)} <{url}>')
    return f'<details class="other-reports"><summary>同题报道 · 另有 {len(items)} 个来源</summary>{"".join(items)}</details>'

def pulse(book,issue,terms,lines):
    end=date.fromisoformat(issue['span'])
    start=(end-timedelta(days=6)).isoformat()
    recent=sorted((d for d in book['daily'] if start<=d['span']<=issue['span']
                   and (d['closed'] or d['path']==issue['path'])),key=lambda d:d['span'])
    groups=[]
    topics=[(word,None) for word in terms]
    if issue['path'].startswith('finance-'):
        topics.append(('A 股行情',re.compile(r'沪指|上证指数|深成指|创业板指|(?<![a-z])a\s*股(?:市场)?(?:开盘|午评|收评|收盘|早盘|午盘|盘中|三大指数)',re.I)))
    for word,pattern in topics:
        matches={}
        for d in recent:
            for j,row in enumerate(d['rows']):
                title=d['texts'][row[5]][0]
                if (pattern.search(title) if pattern else word.casefold() in title.casefold()):
                    matches.setdefault(row[5],(d['span'],d['path'],j,title,row[1]))
        if not any(r[0]==issue['span'] for r in matches.values()):continue
        dates={r[0] for r in matches.values()}
        if len(dates)>=2:groups.append((len(dates),len(matches),word,matches))
    cards=[]
    used=set()
    for days,count,name,matches in sorted(groups,key=lambda g:(-g[0],-g[1])):
        if used and len(used.intersection(matches))>=len(matches)/2:continue
        used.update(matches)
        # Every story in the count has a corresponding link when expanded.
        entries=sorted(matches.values())
        paths=[]
        for stamp,path,index,title,source in entries:
            href=('' if path==issue['path'] else path)+'#story-'+str(index)
            paths.append(f'<a href="{escape(href)}"><time>{stamp[5:].replace("-","/")}</time><span>{escape(title)}</span></a>')
        summary=f'{name} · {days} 天 · {count} 篇报道'
        lines.append('**'+summary+'**')
        lines.extend(stamp+' · '+escape(title) for stamp,_,_,title,_ in entries)
        cards.append(f'<details><summary>{escape(summary)}</summary>{"".join(paths)}</details>')
        if len(cards)==3:break
    if not cards:return ''
    return '<section class="news-pulse"><small>近 7 天 · 按本站日报标题提及统计</small><h3>热点追踪</h3>'+''.join(cards)+'</section>'
