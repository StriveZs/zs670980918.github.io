"""Short, attributed extracts from a bounded set of public article pages."""
from datetime import timedelta, date
from html.parser import HTMLParser
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser
import re
import subprocess

# Strict origin and path allowlist. Never fetch URLs embedded in article markup.
ORIGINS={
 'www.qbitai.com':(r'/20\d\d/\d\d/\d+\.html','article'),
 'www.stats.gov.cn':(r'/sj/zxfb/\d{6}/t\d{8}_\d+\.html','trs_editor_view'),
 'www.ithome.com': (r'/\d+/\d+/\d+\.htm','post_content'),
 'www.ifanr.com': (r'/\d+','c-article-content'),
 'www.chinanews.com.cn': (r'/cj/\d{4}/\d\d-\d\d/\d+\.shtml','left_zw'),
 'news.mit.edu': (r'/\d{4}/[a-zA-Z0-9-]+','news-article--content--body'),
 'developer.nvidia.com': (r'/blog/[a-zA-Z0-9-]+/?','entry-content'),
}
PROMO=re.compile(r'(?:[#＃]?\s*欢迎关注|更多精彩内容|扫码关注|点击(?:这里|下方|阅读原文)|责任编辑[：:]|【编辑[：:]|广告声明|本文来自微信公众号|The post .+ appeared first on|(?:Signed-off-by|Co-authored-by|Reviewed-by):).*',re.I)
JUNK=re.compile(r'^(?:图[片源]?[：:]|资料图|延伸阅读|相关阅读|相关推荐|作者[：:]|编辑[：:]|来源[：:]|记者[：:]|免责声明|版权声明|[▲△]|Subscribe\b|Read more\b|Sign up\b|Full Changelog:|Merge pull request|Contributors:)',re.I)
ENDS=re.compile(r'(?<=[。！？])(?=[^”」』])|(?<=[.!?])\s+(?=[A-Z0-9“"])')

def clean_text(text):
    text=' '.join(text.split())
    text=PROMO.sub('',text)
    text=re.sub(r'^arXiv:\S+.*?Abstract:\s*','',text)
    text=re.sub(r'^(?:IT之家\s*\d+\s*月\s*\d+\s*日消息[，, ]*|中新(?:网|社)[^。]{0,18}?\d+月\d+日电\s*(?:[（(][^)）]{0,30}[)）])?\s*)','',text)
    text=re.sub(r'（IT之家注：[^）]*）','',text)
    text=re.sub(r'https?://[^\s，。]+','',text).strip(' \t#|·')
    text=re.sub(r'\s*(?:\(完\)|（完）)$','',text).strip()
    if JUNK.search(text) or re.fullmatch(r'[\W\d_]+',text):return ''
    if text.endswith(('…','...')):
        text=re.sub(r'[^。！？.!?]*?(?:…|\.\.\.)$','',text).strip()
        if text and re.search(r'\d\.$',text):text=''
    return text

def public_path(url):
    parts=urlsplit(url)
    spec=ORIGINS.get(parts.netloc)
    return bool(spec and parts.scheme=='https' and not parts.query and not parts.fragment and re.fullmatch(spec[0],parts.path))

class Body(HTMLParser):
    def __init__(self,marker):
        super().__init__()
        self.marker=marker
        self.stack=[]
        self.parts=[]
        self.paragraphs=[]
        self.blocked=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('name','').lower() in ('robots','strivezs') and re.search('nosnippet|noindex|noarchive|max-snippet',a.get('content',''),re.I):
            self.blocked=True
        if tag in ('link','meta','br','hr','img','wbr','input','area','base','col','embed','param','source','track'):return
        classes=(a.get('class') or '').split()
        level=self.stack[-1][1] if self.stack else 0
        if level!=-1 and self.marker in classes:level=1
        if tag in ('aside','script','style','noscript','nav','footer','figure','form','button','iframe','template','svg') or 'hidden' in a or any(re.match(r'^(?:ad|advert|related|share|footer|copyright|promo|recommend|caption|paywall)(?:[-_]|$)',c,re.I) for c in classes):
            level=-1
        if level==1 and tag=='p':self.parts=[];level=2
        self.stack.append((tag,level))
    def handle_data(self,text):
        if self.stack and self.stack[-1][1]==2:self.parts.append(text)
    def handle_endtag(self,tag):
        for n in range(len(self.stack)-1,-1,-1):
            if self.stack[n][0]!=tag:continue
            if tag=='p' and self.stack[n][1]==2:
                line=clean_text(''.join(self.parts))
                if line:self.paragraphs.append(line)
            del self.stack[n:]
            break

def extract(url,html,title,context=None):
    if not public_path(url):return ''
    parser=Body(ORIGINS[urlsplit(url).netloc][1])
    parser.feed(html)
    parser.close()
    if parser.blocked:return ''
    sentences=[]
    for paragraph in parser.paragraphs[:10]:
        for sentence in ENDS.split(paragraph):
            if sentence==title or sentence in sentences or not 22<=len(sentence)<=170:continue
            if not re.search(r'[。！？.!?][”」』"]?$',sentence):continue
            if re.search(r'@|https?://|二维码|点击查看|本公众号|转载须|免责声明',sentence):continue
            sentences.append(sentence)
    if not sentences:return ''
    if context is not None:
        # Additional source material is for the editor only, never a verbatim public field.
        context[url]=' '.join(sentences[:8])[:550]
    # Keep the first contextual sentence, then prefer one with actual data.
    first=sentences[0]
    candidates=[t for t in sentences[1:] if len(first)+len(t)<=195]
    if candidates:
        second=max(candidates,key=lambda t:bool(re.search(r'\d+(?:\.\d+)?\s*(?:%|亿|万|美元|倍|个百分点)',t)))
        return first+'\n'+second
    return first

AGENT='StriveZs/1.0 (+https://strivezs.com)'
def fetch(url,proxy,allow_missing=False):
    cmd=['curl','-q','-sS','--proto','=https','--connect-timeout','3','--max-time','7',
         '--max-filesize','1800000','-A',AGENT,'-w','\n%{http_code}']
    if proxy:cmd+=['--proxy',proxy]
    raw=subprocess.run(cmd+[url],check=True,capture_output=True,timeout=9).stdout
    data,code=raw.rsplit(b'\n',1)
    if allow_missing and code==b'404':return ''
    if code!=b'200':raise ValueError('unavailable page')
    return data.decode('utf8')

def collect(state,proxy='',budget=10,request=fetch,days=3):
    from article_photos import candidates,policy,SITES,cover_sources
    from time import monotonic,sleep
    start=monotonic()
    today=date.fromisoformat(state['checked'][:10])
    cache=state.setdefault('extracts',{})
    context=state.setdefault('editor_context',{})
    retry=state.setdefault('extract_attempts',{})
    recent=[]
    pictures=state.setdefault('picture_options',{})
    for day in range(days):
        stamp=str(today-timedelta(days=day))
        # Alternate channels so a busy AI feed cannot consume the shared budget.
        from itertools import zip_longest
        groups=[state['editions'][key].get(stamp,{}).get('rows',[]) for key in ('2','3')]
        recent.extend(row for pair in zip_longest(*groups) for row in pair if row)
    live={r[5] for group in state['editions'].values() for issue in group.values() for r in issue['rows']}
    videos,papers=cover_sources(state)
    live.update(videos+papers)
    live.update(s['url'] for entry in state['editions'].get('2',{}).values() for s in entry.get('signals',[]))
    for url in list(pictures):
        if url not in live:del pictures[url]
    for url in list(context):
        if url not in live:del context[url]
    for url in list(cache):
        if url not in live:del cache[url]
    for url in list(retry):
        if url not in live or retry[url]!=str(today):del retry[url]
    robots={}
    attempts=success=0
    for row in recent:
        if attempts>=budget or monotonic()-start>65:break
        url=row[5]
        if not public_path(url) or url in retry:continue
        host=urlsplit(url).netloc
        if url in cache and (host not in SITES or url in pictures):continue
        try:
            if host not in robots and request is fetch:robots[host]=policy(host,proxy)
            if host not in robots:
                robots[host]=None
                rules=RobotFileParser()
                rules.parse(request('https://'+host+'/robots.txt',proxy).splitlines())
                if not rules.crawl_delay(AGENT) and not rules.request_rate(AGENT):robots[host]=rules
            if not robots[host] or not robots[host].can_fetch(AGENT,url):continue
            attempts+=1
            retry[url]=str(today)
            if request is fetch:sleep(.7)
            html=request(url,proxy)
            excerpt=extract(url,html,row[2],context)
            if host in SITES:
                try:pictures[url]=candidates(url,html,row[2])
                except (ValueError,AssertionError,RecursionError):pictures[url]=[]
            if excerpt:
                cache[url]=excerpt
                retry.pop(url,None)
                success+=1
        except (OSError,ValueError,subprocess.SubprocessError,RecursionError,AssertionError):
            continue
    print('正文摘录',success,'/',attempts,'缓存',len(cache))
