"""Refresh the bounded feed snapshot. No credentials or third-party Python packages."""
import argparse
from collections import Counter
from reports import snapshot
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
import json
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import quote, urljoin, urlsplit, urlunsplit
from xml.etree import ElementTree as ET

BASE = Path(__file__).resolve().parent
TZ = timezone(timedelta(hours=8))
# Channel, topic, URL, minimum polling interval in minutes.
SOURCES = {
    '爱范儿': (2,'应用','https://www.ifanr.com/feed',55),
    'Hacker News': (2,'社区','https://hn.algolia.com/api/v1/search_by_date?tags=story&query=AI&numericFilters=points%3E30',55),
    'IT之家': (2,'应用','https://www.ithome.com/rss/',25),
    'arXiv AI': (2,'论文','https://rss.arxiv.org/rss/cs.AI',240),
    'arXiv CV': (2,'论文','https://rss.arxiv.org/rss/cs.CV',240),
    'Hugging Face': (2,'模型','https://huggingface.co/blog/feed.xml',55),
    'DeepMind': (2,'模型','https://deepmind.google/blog/rss.xml',55),
    'OpenAI': (2,'应用','https://openai.com/news/rss.xml',55),
    '中新网': (3,'中国','https://www.chinanews.com.cn/rss/finance.xml',25),
    '国家统计局': (3,'中国','https://www.stats.gov.cn/sj/zxfb/',115),
    '美国 SEC': (3,'美国','https://www.sec.gov/news/pressreleases.rss',55),
    '美联储': (3,'美国','https://www.federalreserve.gov/feeds/press_all.xml',25),
    '欧洲央行': (3,'欧洲','https://www.ecb.europa.eu/rss/press.html',55),
    'Ars Technica': (2,'产业','https://arstechnica.com/ai/feed/',55),
    'Google AI': (2,'模型','https://blog.google/technology/ai/rss/',55),
    'arXiv CL': (2,'论文','https://rss.arxiv.org/rss/cs.CL',240),
    'NVIDIA': (2,'工程','https://developer.nvidia.com/blog/feed/',55),
    'MIT News': (2,'研究','https://news.mit.edu/rss/topic/artificial-intelligence2',55),
    'Microsoft Research': (2,'研究','https://www.microsoft.com/en-us/research/feed/',55),
    'TechCrunch': (2,'产业','https://techcrunch.com/category/artificial-intelligence/feed/',55),
    'llama.cpp': (2,'开源','https://github.com/ggml-org/llama.cpp/releases.atom',55),
    'vLLM': (2,'开源','https://github.com/vllm-project/vllm/releases.atom',55),
    'Transformers': (2,'开源','https://github.com/huggingface/transformers/releases.atom',55),
    'HF Papers': (2,'论文','https://huggingface.co/api/daily_papers',55),
    'FT Markets': (3,'市场','https://www.ft.com/markets?format=rss',55),
    '英格兰银行': (3,'政策','https://www.bankofengland.co.uk/rss/news',55),
    '日本银行': (3,'政策','https://www.boj.or.jp/rss/whatsnew.xml',55),
    '机核': (4,'社区','https://www.gcores.com/rss',12),
    'Anime Corner': (4,'动画','https://animecorner.me/feed/',25),
    'アニメ！アニメ！': (4,'动画','https://animeanime.jp/rss/index.rdf',25),
    'Gematsu': (4,'游戏','https://www.gematsu.com/feed',25),
    'Variety': (4,'影视','https://variety.com/v/film/feed/',55),
    'TVLine': (4,'影视','https://tvline.com/feed/',55),
}
BANGUMI='https://unpkg.com/bangumi-data@latest/dist/data.json'
BILI='https://api.bilibili.com/pgc/web/timeline?types=1&before={}&after={}'
PLATFORMS={
    'netflix':('Netflix','https://www.netflix.com/title/'),
    'crunchyroll':('Crunchyroll','https://www.crunchyroll.com/series/'),
    'gamer':('巴哈姆特 · 台','https://acg.gamer.com.tw/acgDetail.php?s='),
    'abema':('ABEMA · 日','https://abema.tv/video/title/'),
    'unext':('U-NEXT · 日','https://video.unext.jp/title/'),
    'prime':('Prime · 日','https://www.amazon.co.jp/gp/video/detail/'),
    'danime':('d 动画 · 日','https://animestore.docomo.ne.jp/animestore/ci_pc?workId='),
    'bangumi':('番组计划','https://bangumi.tv/subject/'),
}

def iso(value):
    parsed=datetime.fromisoformat(value.replace('Z','+00:00'))
    if parsed.tzinfo is None:
        parsed=parsed.replace(tzinfo=TZ)
    return parsed.astimezone(TZ)

def clock(t):
    return t.strftime('%Y-%m-%d %H:%M')

def clean(value, limit=200):
    value=re.sub(r'<[^>]+>', ' ', unescape(value or ''))
    return ' '.join(value.split())[:limit]

def canonical(url):
    p=urlsplit(url.strip())
    if p.scheme not in ('https','http') or not p.hostname or p.username or '\\' in p.netloc:
        raise ValueError('invalid feed link')
    params='&'.join(x for x in p.query.split('&') if not x.lower().startswith(('utm_', 'fbclid=', 'gclid=')))
    return urlunsplit(('https',p.netloc.lower(),p.path,params,''))

def trending(data,now):
    # Rank before the normal per-source news cap. Do not store author lists.
    pool={}
    for entry in json.loads(data):
        paper=entry.get('paper') or {}
        pid=paper.get('id','')
        votes=paper.get('upvotes')
        if not isinstance(pid,str) or not re.fullmatch(r'\d{4}\.\d{4,5}',pid):continue
        if type(votes)!=int or votes<1:continue
        try: published=iso(paper['publishedAt'])
        except (ValueError,KeyError,AttributeError):continue
        if not now-timedelta(days=7)<=published<=now:continue
        title=clean(paper.get('title'),320)
        if not title:continue
        abstract=clean(paper.get('ai_summary') or paper.get('summary'),210)
        pool[pid]=dict(id=pid,votes=votes,title=title,date=clock(published)[:10],
                       summary=abstract+('…' if len(abstract)==210 else ''))
    return sorted(pool.values(),key=lambda p:(p['votes'],p['date'],p['id']),reverse=True)[:12]

def parse_news(name, data):
    _,kind,url,_=SOURCES[name]
    if name=='Hacker News':
        for entry in json.loads(data)['hits']:
            title=clean(entry.get('title'))
            pid=str(entry.get('objectID',''))
            if not title or not pid.isdigit():continue
            try: date=iso(entry['created_at'])
            except (ValueError,KeyError,AttributeError):continue
            yield [kind,name,title,clock(date),clean(entry.get('story_text'),160),'https://news.ycombinator.com/item?id='+pid]
        return
    if name=='HF Papers':
        for entry in json.loads(data):
            paper=entry.get('paper',{})
            pid=paper.get('id','')
            title=clean(paper.get('title'))
            if not title or not re.fullmatch(r'\d{4}\.\d{4,5}',pid):continue
            try: date=iso(paper.get('submittedOnDailyAt') or paper['publishedAt'])
            except (ValueError,KeyError,AttributeError):continue
            summary=clean(paper.get('summary'),190)
            yield [kind,name,title,clock(date),summary+('…' if len(summary)==190 else ''),'https://huggingface.co/papers/'+pid]
        return
    if name=='国家统计局':
        pattern=r'href="(\./(\d{6})/t(\d{8})_\d+\.html)"[^>]*?title=[\'"]([^\'"]+)'
        for path,_,date,title in re.findall(pattern,data.decode('utf8')):
            yield [kind,name,clean(title),datetime.strptime(date,'%Y%m%d').date().isoformat(),'国家统计局数据发布',urljoin(url,path)]
        return
    if re.search(br'<!ENTITY|<!DOCTYPE',data,re.I):
        raise ValueError('unsafe XML')
    for entry in ET.fromstring(data).iter():
        if entry.tag.split('}')[-1] not in ('item','entry'):
            continue
        info={c.tag.split('}')[-1]:c.text or c.get('href','') for c in entry if c.get('rel','alternate')=='alternate'}
        title=clean(info.get('title'))
        if not title or not info.get('link'):
            continue
        if name in ('IT之家','爱范儿') and not re.search(r'(?<![a-z])AI(?![a-z])|人工智能|模型|智能体|算力|GPT|Gemini|英伟达|机器学习|深度学习|机器人|Claude|DeepSeek|推理芯片|AI[技应新算软助生]',title,re.I):
            continue
        try:
            link=canonical(info['link'])
            raw=info.get('pubDate') or info.get('date') or info.get('published') or info.get('updated')
            if not raw: continue
            try: date=iso(raw)
            except ValueError: date=parsedate_to_datetime(raw).astimezone(TZ)
        except (ValueError,TypeError,OverflowError):
            continue
        summary=clean(info.get('description') or info.get('summary') or info.get('content'),190)
        if len(summary)==190: summary=summary.rstrip()+'…'
        if kind=='开源' and name.lower() not in title.lower():title=name+' · '+title
        if summary==title:summary=''
        yield [kind,name,title,clock(date),summary,link]

def merge(previous, incoming, now):
    # Keep manually translated headlines if the corresponding original is unchanged.
    known={canonical(r[5]):r for r in previous}
    for row in incoming:
        k=canonical(row[5])
        if k in known and known[k][4]==row[2]: continue
        known[k]=row
    seen=set()
    counts=Counter()
    keep=[]
    cutoff=(now.date()-timedelta(days=89)).isoformat()
    for row in sorted(known.values(),key=lambda r:r[3],reverse=True):
        key=re.sub(r'[\W_]','',row[2].casefold())
        day=row[3][:10]
        bucket=(row[1],day)
        if not key or key in seen or day<cutoff or row[3]>clock(now) or counts[bucket]>=15 or counts[row[1]]>=100:
            continue
        seen.add(key)
        counts[bucket]+=1
        counts[row[1]]+=1
        keep.append(row)
    return keep

def japan(data,monday):
    days=[[] for _ in range(7)]
    for show in json.loads(data)['items']:
        rule=show.get('broadcast') or ''
        if show.get('type')!='tv' or show.get('lang')!='ja' or not rule.endswith('/P7D'):continue
        try:
            start=iso(rule.split('/')[1])
            d=start.weekday()
            current=datetime.combine(monday+timedelta(days=d),start.timetz())
            if current<start or (show.get('end') and current>=iso(show['end'])):continue
            sites={x['site']:str(x['id']) for x in show['sites']}
            title=(show.get('titleTranslate',{}).get('zh-Hans') or [show['title']])[0]
            links=[[label,prefix+quote(sites[k],safe='')] for k,(label,prefix) in PLATFORMS.items() if sites.get(k)]
            if links:days[d].append([start.strftime('%H:%M'),title,'',links])
        except (KeyError,IndexError,TypeError,ValueError):continue
    return [sorted(day) for day in days]

def bilibili(data,monday):
    doc=json.loads(data)
    if doc.get('code')!=0:raise ValueError('timeline unavailable')
    days=[[] for _ in range(7)]
    seen=set()
    for day in doc['result']:
        date=datetime.fromtimestamp(day['date_ts'],TZ).date()
        n=(date-monday).days
        if n not in range(7) or n in seen:raise ValueError('unexpected calendar date')
        seen.add(n)
        for ep in day['episodes']:
            sid=int(ep['season_id'])
            eid=int(ep.get('episode_id') or 0)
            label=ep.get('pub_index','')
            status='延期' if ep.get('delay') else '已上线' if ep.get('published') else '预定'
            root='https://www.bilibili.com/bangumi/play/'
            links=[['哔哩哔哩 · 作品页',root+'ss'+str(sid)]]
            if status=='已上线' and eid>0 and not re.search(r'[~～—-]',label):
                links.insert(0,['哔哩哔哩 · 单集',root+'ep'+str(eid)])
            days[n].append([ep['pub_time'],ep['title'],label+' · '+status,links])
    if len(seen)!=7:raise ValueError('incomplete calendar')
    return days

def download(url,proxy,etag):
    with tempfile.TemporaryDirectory() as tmp:
        output=Path(tmp)/'body'
        headers=Path(tmp)/'headers'
        cmd=['curl','-q','-fsSL','--proto','=https','--max-time','24','--connect-timeout','8',
             '--max-filesize','18000000','-A','StriveZs/1.0 (+https://strivezs.com)',
             '-D',str(headers),'-o',str(output),'-w','%{http_code}']
        if proxy:cmd+=['--proxy',proxy]
        if etag and not re.search(r'[\r\n]',etag):cmd+=['-H','If-None-Match: '+etag]
        result=subprocess.run(cmd+[url],capture_output=True,text=True,timeout=30)
        if result.returncode:raise OSError('curl %s / HTTP %s'%(result.returncode,result.stdout))
        if result.stdout=='304' and etag:return None,etag
        tags=re.findall(r'^etag:\s*(.+)$',headers.read_text('latin1'),re.M|re.I)
        return output.read_bytes(), tags[-1].strip() if tags else ''

def refresh(state,now,proxy='',force=False):
    monday=now.date()-timedelta(days=now.weekday())
    old_week=state.get('week')
    changed_week=old_week!=monday.isoformat()
    if changed_week:
        state['week']=monday.isoformat()
        state['schedule']=[[[] for _ in range(7)] for _ in range(2)]
    state['week']=monday.isoformat()
    status=state.setdefault('status',{})
    sources=dict(SOURCES)
    sources['bangumi-data']=(0,None,BANGUMI,720)
    sources['哔哩哔哩']=(1,None,BILI.format(now.weekday(),6-now.weekday()),12)
    def retrieve(name):
        group,_,url,interval=sources[name]
        prev=status.get(name,{})
        reset=group<2 and (changed_week or not any(state['schedule'][group]))
        if not force and not reset and prev.get('ok') and prev.get('time') and now-iso(prev['time'])<timedelta(minutes=interval):
            return None
        try:
            data,etag=download(url,proxy,prev.get('etag') if not force and not reset and prev.get('url')==url else None)
            rows=None
            if data is not None:
                if group<2:
                    rows=(japan if group==0 else bilibili)(data,monday)
                    if not any(rows):raise ValueError('empty calendar')
                else:
                    rows=list(parse_news(name,data))
                    if not rows:raise ValueError('no valid items')
            meta=dict(ok=True,time=clock(now),etag=etag,url=url)
            if name=='HF Papers':
                meta['trending']=trending(data,now) if data is not None else prev.get('trending',[])
            return rows,meta
        except Exception as exc:
            print(name, '保留缓存',str(exc)[:110])
            return None,dict({} if reset else prev,ok=False,time='' if reset else prev.get('time',''))
    successes=attempts=fresh=0
    with ThreadPoolExecutor(max_workers=5) as pool:
        for name,result in zip(sources,pool.map(retrieve,sources)):
            if result is None:
                # retrieve skips only recently validated sources inside their polling interval.
                fresh+=1
                continue
            attempts+=1
            rows,status[name]=result
            if not status[name]['ok']:continue
            successes+=1
            if rows is None:continue
            group=sources[name][0]
            if group<2:state['schedule'][group]=rows
            else:state['news'][group]=merge(state['news'][group],rows,now)
            print(name, len(rows) if group>=2 else sum(map(len,rows)))
    if not (successes or fresh):raise RuntimeError('所有来源均失败，保留上一次构建')
    for i in [2,3,4]:state['news'][i]=merge(state['news'][i],[],now)
    state['checked']=clock(now)
    snapshot(state)
    print('刷新成功 %d/%d，仍在有效期内 %d，资讯保留量'%(successes,attempts,fresh),[len(s) for s in state['news'][2:]])
    return state

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--proxy',default='')
    parser.add_argument('--force',action='store_true')
    args=parser.parse_args()
    target=BASE/'feeds.json'
    state=json.loads(target.read_text(encoding='utf8'))
    now=datetime.now(TZ)
    state=refresh(state,now,args.proxy,args.force)
    from article_photos import sync
    sync(state,args.proxy)
    from radar import refresh_boards
    from radar import track
    import markets
    refresh_boards(state,now,download,args.proxy,args.force)
    track(state,now)
    markets.refresh(state,now,download,args.proxy,args.force)
    with tempfile.NamedTemporaryFile('w',dir=BASE,encoding='utf8',delete=False) as out:
        json.dump(state,out,ensure_ascii=False,indent=1)
    Path(out.name).replace(target)

if __name__=='__main__':main()
