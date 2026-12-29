"""Match unmodified source images to an exact article. No image search or hotlinking."""
from hashlib import sha256
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin,urlsplit
from urllib.robotparser import RobotFileParser
import json,os,re,subprocess,time,tempfile

ROOT=Path(__file__).resolve().parent
FOLDER=ROOT/'article-images'
# Source, approved article region and corresponding asset paths. Query parameters
# are forbidden except for the image token in a Drupal gallery URL.
SITES={
    'www.qbitai.com':('article',r'https://i\.qbitai\.com/wp-content/uploads/20\d\d/\d\d/[a-f0-9]{32}\.(?:jpg|jpeg|png|webp)'),
    'www.ifanr.com':('c-article-content',r'https://s3\.ifanr\.com/wp-content/uploads/\d{4}/\d\d/[\w.-]+\.(?:jpg|jpeg|png|webp)(?:!720)?'),
    'news.mit.edu':('news-article--images-gallery',r'https://news\.mit\.edu/sites/default/files/styles/news_article__image_gallery/public/images/\d{6}/[\w.-]+\.(?:jpg|jpeg|png|webp)(?:\?itok=[\w-]+)?'),
    'www.chinanews.com.cn':('left_zw',r'https://i[0-9]\.chinanews\.com\.cn/simg/[\w/-]+\.(?:jpg|jpeg|png)'),
    'developer.nvidia.com':('entry-content',r'https://developer-blogs\.nvidia\.com/wp-content/uploads/\d{4}/\d\d/[\w.-]+\.(?:jpg|jpeg|png|webp)'),
    'www.stats.gov.cn':('trs_editor_view',r'https://www\.stats\.gov\.cn/sj/zxfb/\d{6}/W\d+(?:_ORIGIN)?\.(?:png|jpg|jpeg)')
}
# Article routes and image origins for the reading list only.
COVERS={
    'techcrunch.com':(r'/\d{4}/\d\d/\d\d/[a-z0-9-]+/',r'https://techcrunch\.com/wp-content/uploads/\d{4}/\d\d/[\w.-]+\.(?:jpg|png|webp)(?:\?resize=\d+,\d+)?'),
    'www.tvline.com':(r'/\d+/[a-z0-9-]+/',r'https://www\.tvline\.com/img/gallery/[a-z0-9-]+/[\w.-]+\.jpg'),
    'animeanime.jp':(r'/article/\d{4}/\d\d/\d\d/\d+\.html',r'https://animeanime\.jp/imgs/ogp_f/\d+\.jpg'),
    'animecorner.me':(r'/[a-z0-9-]+/',r'https://static\.animecorner\.me/\d{4}/\d\d/[\w.-]+\.(?:png|jpg|webp)'),
    'variety.com':(r'/\d{4}/[\w/-]+-\d+/',r'https://variety\.com/wp-content/uploads/\d{4}/\d\d/[\w.-]+\.(?:jpg|png|webp)(?:\?w=\d+&h=\d+&crop=1)?'),
    'www.gematsu.com':(r'/\d{4}/\d\d/[\w-]+',r'https://www\.gematsu\.com/wp-content/uploads/\d{4}/\d\d/[\w.-]+\.(?:jpg|png|webp)'),
    'huggingface.co':(r'/papers/\d{4}\.\d{4,5}',r'https://cdn-thumbnails\.huggingface\.co/social-thumbnails/papers/\d{4}\.\d{4,5}\.png'),
}
def cover_page(article):
    u=urlsplit(article)
    spec=COVERS.get(u.netloc)
    return bool(spec and u.scheme=='https' and not u.query and not u.fragment and re.fullmatch(spec[0],u.path,re.ASCII))

# For inspected pictures, prefer a particular asset only if present in that article.
PICKS={
    'ifanr-1797898971212-4.jpg!720':('原文中的 JavaScript 引擎测试记录。图注注明最终结果包含多个模型的工作，不能单独归因于 GPT-Ada。',''),
    '2d09d66b5fa3418fa9879a3bf187547c.jpg':('12 月 22 日午间休市时的主要指数点位和涨跌幅',''),
    'b00114ec-8eeb-4525-a639-9974c4c881c3_zsite.jpg':('新能源汽车在充电站补能','中新网'),
    '80f0c5396b5c43a39a0d241e3e3c6b44.jpg':('港口堆场内等待装运的汽车',''),
    'c491865ac90542548f5deb900ec1b8f8.jpg':('美国国会大厦',''),
    'W020261215323777338760_ORIGIN.png':('规模以上工业增加值同比增速，2025 年 11 月至 2026 年 11 月',''),
    '1752f044-9cdd-4bd5-be73-9fa512e5ce80_zsite.JPG':('科考船专用口岸开放码头全景',''),
    'ifanr-1797286504198-7.jpg!720':('亚马逊云科技大会上展示的安全基准测试结果',''),
    'lark2pad-1797401240583-3.jpg!720':('火山引擎大会现场公布的豆包大模型日均用量',''),
    'ifanr-1797288895701-3.jpg!720':('原文介绍的 ChatGPT Skydive 功能',''),
    'https://s3.ifanr.com/wp-content/uploads/2026/12/src_02.png!720':('年度对话讨论 AI 助理如何改变人的工作',''),
    'ifanr-1797641207191-3.jpg!720':('Artificial Analysis 的模型得分与任务成本对比','Artificial Analysis'),
    'ifanr-1797641710460-3.jpg!720':('ChatGPT 手机端的语音、摄像头和屏幕共享入口','ChatGPT 界面'),
    'bfdc70adfa184eacbdfda5b006b1109e.png':('12 月 18 日收盘，A 股主要指数的点位与涨跌幅','中新经纬'),
}
BAD=re.compile(r'qr[-_]?code|erweima|qrcode|avatar|sprite|banner|placeholder|loading|logo|icon[-_.]|promo|tracking|pixel|watermark|广告|二维码|扫码|打赏|公众号关注|关注我们|招聘广告',re.I)
FILENAME=re.compile(r'article-images/[0-9a-f]{64}\.(?:jpg|png|webp|avif)')
LIMIT=900000
CACHE_LIMIT=64*1024*1024

def pick(url):
    return PICKS.get(url) or PICKS.get(url.rsplit('/',1)[-1])

def allowed(article,url):
    from hexi import PHOTO
    if PHOTO.fullmatch(url):return bool(re.fullmatch(r'https://[a-zA-Z0-9.-]+/[^<>\s"\\]*',article))
    host=urlsplit(article).netloc
    spec=SITES.get(host)
    if cover_page(article):
        spec=COVERS[host]
        if host=='huggingface.co' and not url.endswith('/'+article.split('/')[-1]+'.png'):return False
    return bool(spec and len(url)<420 and '..' not in url and not BAD.search(url)
                and re.fullmatch(spec[1],url,re.I|re.ASCII))

# This screenshot is about Claude 3D Builds, not the reported model comparison.
MISMATCH={'ifanr-1797898665390-12.jpg!720'}
def keywords(text):
    text=text.casefold()
    words=set(re.findall(r'[a-z][a-z0-9.+-]{2,}|\d+(?:\.\d+)?%',text))
    for phrase in re.findall('[一-龥]+',text):
        words.update(phrase[i:i+2] for i in range(len(phrase)-1))
    return words-{'图片','资料','来源','报道','发布','表示','记者','近日','今年','市场','the','for','with','and','from','that','this','image','photo'}

def relevance(title,alt,near=''):
    subject=keywords(title)
    return min(6,len(subject&keywords(alt)))*4+min(4,len(subject&keywords(near)))

class Pictures(HTMLParser):
    def __init__(self,article):
        super().__init__()
        self.article=article
        self.region=SITES.get(urlsplit(article).netloc,(None,))[0]
        self.stack=[]
        self.items={}
        self.near=''
        self.context={}
        self.figure=None
        self.credits=[]
        self.author=[]
        self.disabled=False

    def handle_starttag(self,tag,attrs):
        a={k:v or '' for k,v in attrs}
        if tag=='meta' and a.get('name','').lower() in ('robots','strivezs') and re.search(r'noindex|noimageindex|nosnippet|noarchive|max-image-preview:\s*none',a.get('content',''),re.I):
            self.disabled=True
        if self.region is None:
            if tag=='meta' and (a.get('property') or a.get('name')) in ('og:image','twitter:image'):
                url=a.get('content','')
                if allowed(self.article,url):self.items[url]=(1,'')
            return
        roles=a.get('class','').split()
        level,role=self.stack[-1][1:] if self.stack else (0,'')
        if level!=-1 and self.region in roles:level=1
        if tag in ('nav','script','aside','footer','template','style','form','noscript','svg','button','iframe') or 'hidden' in a or 'data-nosnippet' in a or any(re.match(r'^(?:ad|advert|share|related|social|recommend|paywall|comments?|promo)(?:[-_]|$)',c,re.I) for c in roles):
            level=-1
        if 'news-article--media--image--credits' in roles:role='credit'
        if 'c-card-author__name' in roles:role='author'
        if tag=='figure':self.figure=None
        if level==1 and tag=='figcaption':role='caption'
        if level==1 and tag=='img':self.add_image(a)
        if tag not in ('meta','link','img','br','hr','input','track','wbr','source','embed','param','area','base','col'):
            self.stack.append((tag,level,role))
    def handle_endtag(self,tag):
        if tag=='figure':self.figure=None
        for n in range(len(self.stack)-1,-1,-1):
            if self.stack[n][0]==tag:
                del self.stack[n:]
                break
    def handle_data(self,text):
        if not self.stack:return
        _,level,role=self.stack[-1]
        value=' '.join(text.split())
        if not value or level==-1:return
        if role=='credit' and value not in ('Credits',':'):self.credits.append(value[:140])
        if role=='author':self.author.append(value[:35])
        if role=='caption' and self.figure:
            self.context[self.figure]=(self.context[self.figure]+' '+value)[:440]
        if level==1:self.near=(self.near+' '+value)[-220:]
    def add_image(self,a):
        label=' '.join((a.get('alt') or a.get('title','')).split())[:180]
        if BAD.search(label+' '+a.get('class','')):return
        if any(a.get(k,'').isdigit() and int(a[k][:6])<120 for k in ('height','width')):return
        options=[a.get(k,'') for k in ('data-original','data-src','data-lazy-src','src')]
        options.extend(x.strip().split()[0] for x in a.get('srcset','').split(',') if x.strip())
        for path in options:
            if not path or len(path)>420:continue
            url=urljoin(self.article,path)
            if not allowed(self.article,url):continue
            if url in self.items:return
            if label.lower() in ('image','photo','图片','图','untitled'):label=''
            score=100 if pick(url) else 0
            if label:score+=2
            if re.search(r'评测|实测|对比|测试|界面|截图|示意图|架构|同比|Figure|diagram|benchmark|chart',label+' '+self.near[-110:],re.I):score+=4
            self.context[url]=self.near[-160:]
            if any(tag=='figure' for tag,_,_ in self.stack):self.figure=url
            self.items[url]=(score,label)
            return

def suitable(item,*titles):
    if not item or not item.get('url'):return bool(item)
    if pick(item['url']):return True
    alt=item.get('alt','')
    if re.search('示意图|资料图|题图来自|二维码|扫码|stock photo|illustration only|广告位',alt,re.I):return False
    return max([item.get('match',0)]+[relevance(title,alt) for title in titles])>=2

def candidates(article,html,title=""):
    if urlsplit(article).netloc not in SITES and not cover_page(article):return []
    parser=Pictures(article)
    parser.feed(html)
    parser.close()
    if parser.disabled:return []
    out=[]
    for i,(url,(score,alt)) in enumerate(parser.items.items()):
        if url.rsplit('/',1)[-1] in MISMATCH:continue
        credit=parser.credits[i] if i<len(parser.credits) else ''
        alt,credit=pick(url) or (alt,credit)
        if parser.author:credit=' · '.join(filter(None,(credit,parser.author[0])))
        match=relevance(title,alt,parser.context.get(url,'')) if title else 0
        if title and parser.region and not pick(url) and len(keywords(title))>=3 and not match:
            continue
        item=dict(url=url,alt=alt,credit=credit,match=match)
        if title and len(keywords(title))>=3 and not cover_page(article) and not suitable(item,title):continue
        out.append((score+3*match,item))
    return [d for _,d in sorted(out,key=lambda item:-item[0])[:3]]

def size(data):
    if len(data)>LIMIT or len(data)<1024:return None
    def n(i,count=2,endian='big'):return int.from_bytes(data[i:i+count],endian)
    if data[4:12]==b'ftypavif' and b'mdat' in data and b'av1C' in data:
        # A single, unambiguous image dimension box in a still AVIF file.
        boxes=list(re.finditer(b'\x00\x00\x00\x14ispe\x00\x00\x00\x00',data[:65536]))
        if len(boxes)==1:
            offset=boxes[0].end()
            return 'avif',n(offset,4),n(offset+4,4)
    if data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16]==b'IHDR' and data[-8:-4]==b'IEND':
        return 'png',n(16,4),n(20,4)
    if data.startswith(b'\xff\xd8\xff') and data.endswith(b'\xff\xd9'):
        i=2
        while i+10<len(data) and data[i]==255:
            if data[i+1] in (192,193,194):return 'jpg',n(i+7),n(i+5)
            if n(i+2)<2:break
            i+=2+n(i+2)
    if data.startswith(b'RIFF') and data[8:12]==b'WEBP' and n(4,4,'little')+8==len(data):
        if data[12:16]==b'VP8X' and not data[20]&2:return 'webp',1+n(24,3,'little'),1+n(27,3,'little')
        if data[12:16]==b'VP8 ':return 'webp',n(26,2,'little')&16383,n(28,2,'little')&16383
        if data[12:16]==b'VP8L':return 'webp',1+(n(21,4,'little')&16383),1+((n(21,4,'little')>>14)&16383)
    return None

def asset(data):
    fmt,w,h=size(data) or ('',0,0)
    if not (w>=360 and h>=180 and (.50 if fmt=='avif' else .65)<=w/h<=3.3 and w*h<=13000000):return None
    return {'path':'article-images/'+sha256(data).hexdigest()+'.'+fmt,'width':w,'height':h}

def policy(host,proxy):
    from reading import fetch,AGENT
    rules=RobotFileParser()
    try:
        text=fetch('https://'+host+'/robots.txt',proxy,allow_missing=True)
    except (OSError,ValueError,subprocess.SubprocessError):return None
    if re.search('<html',text,re.I):return None
    rules.parse(text.splitlines())
    if rules.crawl_delay(AGENT) or rules.request_rate(AGENT):return None
    return rules

def load_index():
    try:
        raw=json.loads((FOLDER/'index.json').read_text(encoding='utf8'))
        return {key:raw[key] for key in ('pictures','picture_options') if isinstance(raw.get(key),dict)}
    except (OSError,ValueError,AttributeError):
        return {}

def published_images():
    index=load_index()
    counts={}
    for item in index.get('pictures',{}).values():
        if isinstance(item,dict):
            path=item.get('path','')
            counts[path]=counts.get(path,0)+1
    return {url:item for url,item in index.get('pictures',{}).items()
            if valid(url,item) and counts[item['path']]==1 and item['url'].rsplit('/',1)[-1] not in MISMATCH and any(o.get('url')==item['url'] for o in index.get('picture_options',{}).get(url,[]))}

def save_index(state):
    FOLDER.mkdir(exist_ok=True)
    index={key:state.pop(key,{}) for key in ('pictures','picture_options')}
    with tempfile.NamedTemporaryFile('w',dir=FOLDER,encoding='utf8',delete=False) as out:
        json.dump(index,out,ensure_ascii=False,indent=1)
    Path(out.name).replace(FOLDER/'index.json')
    # Only prune generated files on the disposable Actions runner.
    if os.environ.get('GITHUB_ACTIONS')=='true':
        keep={i['path'] for i in index['pictures'].values()}
        for file in FOLDER.iterdir():
            name='article-images/'+file.name
            if FILENAME.fullmatch(name) and name not in keep and not file.is_symlink() and file.is_file():
                file.unlink()

def cover_sources(state):
    news=state.get('news',[])
    rows=news[4][:5] if len(news)>4 else []
    videos=[r[5] for r in rows if cover_page(r[5])]
    todays=state.get('editions',{}).get('2',{}).get(state['checked'][:10],{}).get('rows',[])
    videos.extend([r[5] for r in todays if r[1]=='TechCrunch' and cover_page(r[5])][:2])
    papers=state.get('status',{}).get('HF Papers',{}).get('trending',[])
    ids=[p['id'] for p in papers[:1]+papers[4:9]]
    return videos,['https://huggingface.co/papers/'+pid for pid in ids if re.fullmatch(r'\d{4}\.\d{4,5}',pid)]

def collect_covers(state,proxy):
    from reading import fetch,AGENT
    choices=state.setdefault('picture_options',{})
    videos,papers=cover_sources(state)
    for url in papers:
        thumb='https://cdn-thumbnails.huggingface.co/social-thumbnails/papers/'+url.split('/')[-1]+'.png'
        choices.setdefault(url,[dict(url=thumb,alt='',credit='Hugging Face')])
    rules={}
    for url in videos:
        if url in choices:continue
        host=urlsplit(url).netloc
        if host not in rules:rules[host]=policy(host,proxy)
        if not rules[host] or not rules[host].can_fetch(AGENT,url):continue
        try:
            time.sleep(.55)
            choices[url]=candidates(url,fetch(url,proxy))[:1]
        except (OSError,ValueError,subprocess.SubprocessError,RecursionError,AssertionError):
            continue

def download(state,proxy='',budget=10):
    from reading import AGENT,public_path
    start=time.monotonic()
    rules={}
    images=state.setdefault('pictures',{})
    choices=state.get('picture_options',{})
    stamps={r[5]:r[3] for group in state.get('editions',{}).values()
            for entry in group.values() for r in entry['rows']}
    today=state['checked'][:10]
    videos,papers=cover_sources(state)
    from hexi import attached,PHOTO
    for article,photo in attached(state):
        opts=choices.setdefault(article,[])
        if not any(o['url']==photo['url'] for o in opts):opts.append(photo)
        stamps.setdefault(article,today+' 00:00')
    for u in videos+papers:stamps[u]=today+' 00:00'
    for u in videos[:1]+papers[:1]+[a for a in videos if a.startswith("https://techcrunch.com/")]:stamps[u]=today+' 23:59'
    attempts=0
    for article in list(images):
        item=images[article]
        if not any(o['url']==item['url'] for o in choices.get(article,[])) or not valid(article,item):
            del images[article]
    # New stories take priority. A broken URL never consumes every hourly budget.
    for article in sorted(choices,key=lambda a:stamps.get(a,''),reverse=True):
        options=choices[article]
        if article in images:continue
        for item in options:
            if attempts>=budget or time.monotonic()-start>70:break
            url=item['url']
            if not (public_path(article) or cover_page(article) or PHOTO.fullmatch(url)):continue
            if not allowed(article,url) or item.get('attempted')==today:continue
            if item.get('attempted') and stamps.get(article,'')[:10]<item['attempted']:continue
            item['attempted']=today
            host=urlsplit(url).netloc
            if host not in rules:rules[host]=policy(host,proxy)
            if not rules[host] or not rules[host].can_fetch(AGENT,url):continue
            attempts+=1
            time.sleep(.55)
            try:
                cmd=['curl','-q','-fsS','--proto','=https','--max-time','8','--connect-timeout','4',
                     '--max-filesize',str(LIMIT),'-A',AGENT,'-w','\n%{http_code}']
                if proxy:cmd+=['--proxy',proxy]
                raw=subprocess.run(cmd+[url],check=True,capture_output=True,timeout=10).stdout
                data,status=raw.rsplit(b'\n',1)
                if status!=b'200':continue
                info=asset(data)
                if not info:continue
                if PHOTO.fullmatch(url) and Path(info['path']).name!=url.rsplit('/',1)[1]:continue
                FOLDER.mkdir(exist_ok=True)
                path=ROOT/info['path']
                if path.resolve()!=path:continue
                if not path.exists() or path.read_bytes()!=data:path.write_bytes(data)
                item.pop('attempted',None)
                images[article]={**item,**info}
                break
            except (OSError,ValueError,subprocess.SubprocessError):continue

    total=0
    seen=set()
    for article in sorted(list(images),key=lambda a:stamps.get(a,''),reverse=True):
        name=images[article]['path']
        if name in seen:continue
        size_bytes=(ROOT/name).stat().st_size
        if total+size_bytes>CACHE_LIMIT:
            del images[article]
            choices[article]=[]
            continue
        total+=size_bytes
        seen.add(name)
    print('原文配图',len(images),'篇，',len(seen),'张，',total,'字节，本轮请求',attempts)

def valid(article,item):
    from reading import public_path
    from hexi import PHOTO
    if not isinstance(item,dict):return False
    if isinstance(item.get('url'),str) and PHOTO.fullmatch(item['url']):
        if not re.fullmatch(r'https://hex2077\.dev/docs/20\d\d-\d\d/20\d\d-\d\d-\d\d/',item.get('ref','')):return False
    elif not (public_path(article) or cover_page(article)):return False
    if not all(isinstance(item.get(k),str) for k in ('url','path','alt','credit')):return False
    if not FILENAME.fullmatch(item.get('path','')) or not allowed(article,item.get('url','')):return False
    path=ROOT/item['path']
    try:
        if path.resolve()!=path or not path.is_file() or path.stat().st_size>LIMIT:return False
        check=asset(path.read_bytes())
        return bool(check and all(item.get(k)==v for k,v in check.items()))
    except OSError:return False

def illustration(item,title,source,url):
    path=item['path']
    label=(pick(item['url']) or (item['alt'],''))[0] or title
    credit=' · '.join(dict.fromkeys(filter(None,(item.get('credit'),source))))
    if item.get('ref'):
        credit='图片来源'
        url=item['ref']
    license=''
    if urlsplit(url).netloc=='news.mit.edu':
        license=' · <a href="https://news.mit.edu/terms-of-use" target="_blank" rel="noopener noreferrer">CC BY-NC-ND</a>'
    caption=f'<a href="{escape(url)}" target="_blank" rel="noopener noreferrer">{escape(credit)} ↗</a>{license}'
    return f'''<figure class="source-image">
    <a class="zoom-image" href="{path}" target="_blank" rel="noopener" aria-label="放大查看：{escape(label)}">
    <img width="{item['width']}" height="{item['height']}" src="{path}" alt="{escape(label)}" loading="lazy" decoding="async">
    </a>
    <figcaption>{escape(label) if label!=title else '原文配图'}　{caption}<a class="photo-expand" href="{path}" target="_blank" rel="noopener" aria-label="查看大图">⤢</a></figcaption></figure>''',f'[{escape(label)} · {escape(credit)}]({item["url"]})'

def sync(state,proxy='',days=3,pages=10,budget=10):
    from reading import collect
    state.update(load_index())
    collect(state,proxy,budget=pages,days=days)
    collect_covers(state,proxy)
    download(state,proxy,budget=budget)
    save_index(state)

if __name__=='__main__':
    import argparse
    from reports import snapshot
    args=argparse.ArgumentParser()
    args.add_argument('--proxy',default='')
    args.add_argument('--days',type=int,default=7,choices=range(1,15))
    config=args.parse_args()
    state=json.loads((ROOT/'feeds.json').read_text(encoding='utf8'))
    snapshot(state)
    sync(state,config.proxy,days=config.days,pages=35,budget=24)
