"""Discover leads in the public AI Daily. Never use the curator's prose as article copy."""
from datetime import timedelta
from html.parser import HTMLParser
from urllib.parse import urlsplit,urlunsplit
from urllib.robotparser import RobotFileParser
import re,time
from reading import AGENT,fetch,clean_text,ENDS

INDEX='https://hex2077.dev/docs/'
PHOTO=re.compile(r'https://source\.hex2077\.dev/media/[a-f0-9]{64}\.(?:avif|png|jpg|webp)')
GROUPS=('产品与功能','前沿研究','产业与社会','开源项目','社区观点')

def section(group):
    for n,pattern in enumerate(['产品|应用|功能','前沿|研究|论文','行业|社会|产业','开源','社媒|社交|社区']):
        if re.search(pattern,group):return GROUPS[n]
    return GROUPS[-1]

def category(row):
    kind,source,title=row[:3]
    if kind=='开源' or source=='GitHub':return GROUPS[3]
    if kind=='社区':return GROUPS[4]
    if kind in ('论文','研究') or re.search('研究|实验|论文|研究团队',title):return GROUPS[1]
    if kind=='产业' or re.search('监管|风险|安全|收入|失业|法规|提醒消费|治理',title):return GROUPS[2]
    return GROUPS[0]

def page(day):
    return INDEX+day[:7]+'/'+day+'/'

# Only reviewed, public article routes. No redirects, query strings, credentials or cookies.
ORIGINS={
 'www.qbitai.com':(r'/20\d\d/\d\d/\d+\.html','量子位','应用'),
 'arxiv.org':(r'/abs/\d{4}\.\d{4,5}(?:v\d+)?','arXiv','论文'),
 'api-docs.deepseek.com':(r'/(?:zh-cn/)?news/news\d+/?','DeepSeek','模型'),
 'www.apple.com':(r'/newsroom/20\d\d/\d\d/[a-z0-9-]+/','Apple','应用'),
 'openai.com':(r'/index/[a-z0-9-]+/?','OpenAI','研究'),
 'deepmind.google':(r'/blog/[a-z0-9-]+/','DeepMind','研究'),
 'www.anthropic.com':(r'/(?:news|research)/[a-z0-9-]+','Anthropic','研究'),
 'github.com':(r'/[\w-]+/[\w][\w.-]*(?:/releases/tag/[\w.-]+)?','GitHub','开源'),
 'the-decoder.com':(r'/[a-z0-9-]+/','The Decoder','产业'),
}
def origin(url):
    u=urlsplit(url)
    spec=ORIGINS.get(u.netloc)
    if spec and url=='https://'+u.netloc+u.path and re.fullmatch(spec[0],u.path,re.ASCII):
        return spec

class Daily(HTMLParser):
    """Each numbered item is one lead even if it links to multiple documents."""
    def __init__(self):
        super().__init__()
        self.heading=self.group=self.title=''
        self.entries=[]
        self.details={}
        self.anchor=False
        self.item=None
        self.listing=False
    def handle_starttag(self,tag,attrs):
        if tag in ('h1','h2','h3'):
            self.heading=tag
            self.group=''
        if tag=='ol' and self.group:self.listing=True
        if self.listing and tag=='li':
            self.item=[self.group,[],[]]
            self.label=''
            self.photo=None
        if self.item and tag=='img' and not self.photo:
            a=dict(attrs)
            src=a.get('src') or ''
            alt=' '.join((a.get('alt') or '').split())[:110]
            if PHOTO.fullmatch(src) and alt and not re.search(r'二维码|扫码|公众号|打赏|关注我们|广告|情报站',alt):
                self.photo=[src,alt.removeprefix('AI资讯：')]
        if self.item and tag=='a':
            self.anchor=True
            url=dict(attrs).get('href') or ''
            if len(url)>500 or re.search(r'[\s<>\\]',url):return
            try:u=urlsplit(url)
            except ValueError:return
            if u.scheme=='https' and u.hostname and not u.username and '@' not in u.netloc:
                link=urlunsplit(('https',u.netloc.lower(),u.path,u.query,''))
                if link not in self.item[1]:self.item[1].append(link)
    def handle_data(self,text):
        if self.heading=='h1':self.title+=text
        elif self.heading=='h3':self.group+=text.strip()
        elif self.item:
            self.item[2].append(text)
            if self.anchor:self.label+=text
    def handle_endtag(self,tag):
        if tag==self.heading:self.heading=''
        if tag=='ol':self.listing=False
        if tag=='a':self.anchor=False
        if tag=='li' and self.item:
            group,links,parts=self.item
            # Full sentences are transient input. Retain a short reference for unresolved leads.
            if links:
                copy=' '.join(''.join(parts).split())
                self.details.setdefault(links[0],dict(label=clean_text(self.label)[:35],
                    text=copy[:700] if len(copy)>=35 else '',photo=self.photo,group=section(group)))
            terms=re.findall(r'(?<![A-Za-z])[A-Za-z][A-Za-z0-9._-]{2,40}', ''.join(parts))
            self.entries.append([group[:32],links[:8],list(dict.fromkeys(terms))[:12]])
            self.item=None

def parse(text,day,details=None):
    parser=Daily()
    parser.feed(text)
    numbers=re.findall(r'\d+',parser.title)
    if (list(map(int,numbers))!=list(map(int,day.split('-'))) or '日报' not in parser.title or
        not 1<=len(parser.entries)<=120 or not any(e[1] for e in parser.entries)):
        raise ValueError('unexpected daily layout')
    if details is not None:details.update(parser.details)
    return parser.entries

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta={}
        self.paras=[]
        self.buffer=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta':
            key=(a.get('property') or a.get('name') or '').lower()
            self.meta[key]=a.get('content') or ''
        if tag=='p' and 'data-track' in a:self.buffer=[]
    def handle_data(self,data):
        if self.buffer is not None:self.buffer.append(data)
    def handle_endtag(self,tag):
        if tag=='p' and self.buffer is not None:
            self.paras.append(''.join(self.buffer))
            self.buffer=None

def evidence(url,text,stamp):
    _,source,kind=origin(url)
    parser=Metadata()
    parser.feed(text)
    meta=parser.meta
    if re.search(r'noindex|nosnippet|noarchive|max-snippet|none',meta.get('robots','')+' '+meta.get('strivezs',''),re.I):return
    title=clean_text(meta.get('og:title','')).split(' | ')[0]
    if not 7<=len(title)<=230 or re.search('not found|404 error|access denied|just a moment|sign in',title,re.I):return
    desc=clean_text(meta.get('og:description') or meta.get('description',''))
    if source=='GitHub':
        title='项目阅读 · '+url.split('github.com/')[1]
    if source=='量子位' and any('由蚂蚁提供' in p for p in parser.paras):source='蚂蚁供稿（量子位）'
    items=[clean_text(s) for p in [desc,*parser.paras[:15]] for s in ENDS.split(p)]
    lines=list(dict.fromkeys(s for s in items if 18<=len(s)<=200 and s!=title and
                    not re.search(r'扫码|二维码|版权所有|获授权转载|[<>]|https?://|有没有懂|好家伙|薅羊毛|难绷|当场|看瞎',s)))
    if not lines:return
    summary=next((s for s in lines if len(s)>=38 and s.endswith(('。','.'))),lines[0])
    if len(summary)<25 and source!='GitHub':return
    return [kind,source,title,stamp,summary,url],' '.join(lines)[:550]

def collect(state,now,proxy='',request=fetch,force=False):
    cache=state.setdefault('hexi',{})
    stamp=now.strftime('%Y-%m-%d %H:%M')
    days=[str(now.date()-timedelta(days=n)) for n in (0,1)]
    for key in list(cache):
        if key!='next' and key<str(now.date()-timedelta(days=4)):del cache[key]
    if state.get('source_config',{}).get('settings',{}).get('何夕日报')=='off':return
    if not force and stamp<cache.get('next',''):return
    if days[0] in cache and not cache[days[0]].get('pending'):return
    cache['next']=(now+timedelta(hours=3)).strftime('%Y-%m-%d %H:%M')
    start=time.monotonic()
    rules={}
    last={}
    def read(url):
        host=urlsplit(url).netloc
        if host not in rules:
            rules[host]=None
            robots=request('https://'+host+'/robots.txt',proxy,allow_missing=True)
            if '<html' not in robots.lower():
                policy=RobotFileParser()
                policy.parse(robots.splitlines())
                rules[host]=policy
        policy=rules[host]
        if not policy or not policy.can_fetch(AGENT,url) or policy.request_rate(AGENT):raise ValueError('policy')
        wait=last.get(host,0)+max(1,policy.crawl_delay(AGENT) or 0)-time.monotonic()
        if wait>1:raise ValueError('defer')
        if wait>0:time.sleep(wait)
        last[host]=time.monotonic()
        return request(url,proxy)
    try:
        if days[0] in cache:
            day=days[0]
        else:
            catalog=read(INDEX)
            day=next((d for d in days if page(d)[len('https://hex2077.dev'):] in catalog),None)
        if not day:return
        previous=cache.get(day,{})
        if previous and not previous.get('pending'):return
        details=previous.get('details',{})
        entries=previous.get('entries') or parse(read(page(day)),day,details)
    except Exception as exc:
        print('何夕日报目录或正文暂不可用',type(exc).__name__)
        return
    urls=list(dict.fromkeys(link for _,links,_ in entries for link in links))
    existing={r[5] for r in state['news'][2]}
    existing.update(r[5] for e in state.get('editions',{}).get('2',{}).values() for r in e['rows'])
    rows=previous.get('rows',[])
    existing.update(r[5] for r in rows)
    pending=[url for url in previous.get('pending',urls) if origin(url) and url not in existing]
    # Prefer articles and research over repositories. Limit requests in the hourly build.
    pending.sort(key=lambda u:urlsplit(u).netloc=='github.com')
    deferred=[]
    before=len(rows)
    for n,url in enumerate(pending):
        if n>=9 or time.monotonic()-start>38:
            deferred.extend(pending[n:])
            break
        if urlsplit(url).netloc=='arxiv.org' and 'arxiv.org' in last:
            deferred.append(url)
            continue
        try:
            result=evidence(url,read(url),stamp)
            if not result:continue
            row,context=result
            rows.append(row)
            state.setdefault('editor_context',{})[url]=context
        except Exception:
            if not previous:deferred.append(url)
    cache[day]=dict(entries=entries,details=details,rows=rows,at=previous.get('at',stamp),pending=deferred)
    print(f'何夕日报 {day} · {len(entries)} 条线索，{len(urls)} 个唯一链接，已有 {len(existing.intersection(urls))} 个，新增 {len(rows)-before} 份上游材料')

def candidates(state):
    """Supplement only open AI editions. Disabled feeds remain disabled."""
    rows=[]
    sources={}
    settings=state.get('source_config',{}).get('settings',{})
    if settings.get('何夕日报')=='off':return rows,sources
    from coverage_news import canonical_story,paper_id
    by_link={canonical_story(r[5]):r[5] for r in state['news'][2]}
    papers={paper_id(r[5]):r[5] for r in state['news'][2] if paper_id(r[5])}
    for day,entry in sorted(state.get('hexi',{}).items()):
        if day=='next':continue
        for _,links,_ in entry['entries']:
            for url in links:
                sources.setdefault(url,day)
                match=by_link.get(canonical_story(url)) or papers.get(paper_id(url))
                if match:sources.setdefault(match,day)
        rows.extend(r for r in entry['rows'] if settings.get(r[1])!='off')
    return rows,sources

def daily_material(state,day,selected,prior,links):
    """Keep unmatched references outside the verified news, rankings and weekly reports."""
    from coverage_news import canonical_story,paper_id
    from editorial import LEAD_NOTES
    sections={r[5]:category(r) for r in selected}
    groups={}
    signals=[]
    occupied=set()
    def key(url):
        return paper_id(url) or canonical_story(url)
    for r in prior+selected:
        occupied.add(key(r[5]))
        for _,_,u in links.get(r[5],[]):occupied.add(key(u))
    if state.get('source_config',{}).get('settings',{}).get('何夕日报')=='off':
        return sections,signals
    for date,entry in sorted(state.get('hexi',{}).items()):
        if date=='next':continue
        for url,meta in entry.get('details',{}).items():
            groups[key(url)]=meta['group']
        # The same date may be collected after the 21:00 cut-off.
        from reports import edition_day
        if str(edition_day(entry.get('at',date)))!=day:continue
        for group,urls,terms in entry['entries']:
            if not urls or any(key(url) in occupied for url in urls):continue
            url=urls[0]
            meta=entry.get('details',{}).get(url)
            if not meta or not meta['label']:continue
            if not re.fullmatch(r'https://[a-zA-Z0-9.-]+/[^<>\s"\\]*',url) or '..' in urlsplit(url).netloc:continue
            occupied.update(map(key,urls))
            label=meta['label']
            names=[w for w in terms if len(w)>2 and w.lower() not in ('the','and','star','fork','api','ceo','token','bot') and w.lower() not in label.lower()]
            title=' · '.join([*names[:1],label])
            signal=dict(title=title,section=meta['group'],url=url,day=date)
            if url in LEAD_NOTES:signal['title'],signal['question']=LEAD_NOTES[url]
            signals.append(signal)

    for url in sections:
        if key(url) in groups:sections[url]=groups[key(url)]
    return sections,signals

def attached(state):
    if state.get('source_config',{}).get('settings',{}).get('何夕日报')=='off':return
    for day,entry in state.get('hexi',{}).items():
        if day=='next':continue
        for url,meta in entry.get('details',{}).items():
            if meta.get('photo'):
                src,alt=meta['photo']
                if PHOTO.fullmatch(src):
                    yield url,dict(url=src,alt=alt,credit='何夕2077 · '+day,match=4,ref=page(day))
