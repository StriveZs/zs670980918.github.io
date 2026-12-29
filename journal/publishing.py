"""Static publication utilities. All titles and descriptions are treated as plain text."""
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from html import escape
import json
from pathlib import Path
from urllib.parse import quote, urlsplit
from xml.etree import ElementTree as ET

BASE = Path(__file__).resolve().parent
BRAND = 'StriveZs 的研究手记'
ROOT = 'https://strivezs.com/'
RESEARCH = 'https://research.strivezs.com/'
ZONE = timezone(timedelta(hours=8))
SECTIONS = {2:('ai','AI 前沿'),3:('finance','金融前沿'),4:('cinema','夜间放映室')}
ICP = '<a class="icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">京ICP备2023002560号</a>'
FRIENDS = [
    ('OmegaXYZ','https://omegaxyz.com/','omega.png','徐奕的技术笔记，涵盖机器学习、数学与编程。'),
]

def validate(url):
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username or '\\' in u.netloc:
        raise ValueError('Invalid link: '+url[:60])
    return url

def daily(groups):
    """One newest entry per source, up to three per section and day."""
    result={}
    for i in SECTIONS:
        for row in groups[i]:
            date=row[3][:10]
            picks=result.setdefault(date,{}).setdefault(i,[])
            if len(picks)<3 and all(r[1]!=row[1] for r in picks):
                picks.append(row)
    return {day:result[day] for day in sorted(result,reverse=True)[:30]}

def status(feeds, names):
    out=[]
    for name in names:
        # The lead index is monitored internally. Keep original sources and image links.
        if name=='何夕日报':continue
        info=feeds['status'].get(name,{})
        label='成功' if info.get('ok') else '失败，最近成功'
        out.append(f'<li>{escape(name)} · {label} {escape(info.get("time") or "暂无记录")}</li>')
    if not out:return ''
    return '<details class="health"><summary>采集状态</summary><ul>'+''.join(out)+'</ul></details>'

def rss(key,title,items,filename='',limit=60):
    root=ET.Element('rss',version='2.0')
    c=ET.SubElement(root,'channel')
    for tag,value in [('title',BRAND+' · '+title),('link',ROOT+key+'.html'),('description','资讯摘选与原文链接，按北京时间整理。')]:
        ET.SubElement(c,tag).text=value
    for kind,source,headline,stamp,summary,url in items[:limit]:
        item=ET.SubElement(c,'item')
        ET.SubElement(item,'title').text=f'[{source}] {headline}'
        ET.SubElement(item,'category').text=kind
        for field in ('link','guid'):
            ET.SubElement(item,field).text=validate(url)
        ET.SubElement(item,'description').text=escape(summary)
        date=datetime.fromisoformat(stamp).replace(tzinfo=ZONE)
        ET.SubElement(item,'pubDate').text=format_datetime(date)
    ET.ElementTree(root).write(BASE/(filename or ('rss.xml' if key=='index' else key+'.xml')),encoding='utf-8',xml_declaration=True)

def export(groups, papers, posts, pages, issues, english_paths):
    from knowledge import topic
    results=issues.copy()
    results.extend([['AI 前沿','研究速递 · 论文与开源项目','radar.html','站点','每日精选 七日趋势 arXiv GitHub'],
                    ['AI 前沿','Research watch','en/radar.html','Site','Daily papers and open-source projects'],
                    ['简报档案','订阅简报','subscribe.html','站点','RSS 微信公众号 日报 周报 月报'],
                    ['简报档案','Subscribe','en/subscribe.html','Site','WeChat RSS']])
    from topics import TOPICS
    for slug,(_,names,subtitles,*_) in TOPICS.items():
        results.append(['AI 前沿',names[0]+'专题','topic-'+slug+'.html','站点',subtitles[0]+' '+names[1]])
        results.append(['AI 前沿',names[1],'en/topic-'+slug+'.html','Site',subtitles[1]])
    results.extend([['AI 前沿','AI 技术演进时间轴','timeline.html','站点','机构 技术方向 模型 论文 开源项目'],['文章与笔记','文章与笔记 · 原创与历史归档','notes.html','站点','研究手记 论文精读 工程实践 博士随笔']])
    results.append(['简报档案','简报档案与历史日历','briefs.html','站点','历史日报 周报 月报 全文检索 收藏'])
    results.append(['友情链接','友情链接与友链申请','friends.html','站点','友站 个人博客 交换链接'])
    for name,url,_,intro in FRIENDS:
        results.append(['友情链接',name,validate(url),urlsplit(url).hostname,'友链 '+intro])
    for slug,title,_,_,_,description in pages:
        if slug.startswith('lab-'):
            results.append(['实验室',title,slug+'.html','工具',description])
    for p in papers:
        results.append(['学术',p['title'],RESEARCH+'#p-'+p['id'],str(p['year']),p['zh']+' '+p['topic']+' '+p['venue']])
    combined=[]
    for i,(slug,name) in SECTIONS.items():
        rss(slug,name,groups[i])
        combined.extend(groups[i])
        for kind,source,title,date,copy,url in groups[i]:
            results.append([name,title,validate(url),date,source+' '+kind+' '+copy])
    rss('index','综合订阅',sorted(combined,key=lambda r:r[3],reverse=True))
    urls=[key+'.html' if key!='index' else '' for key,*_ in pages if key!='research']
    urls.append('en/')
    urls.extend(english_paths)
    urls.extend(row[2] for row in issues)
    for path,title,tags in posts:
        urls.append(quote(path))
        results.append(['文章与笔记',title,quote(path)+'index.html',path[:10].replace('/','-'),'历史笔记 技术笔记 '+topic(title,tags)+' '+' '.join(tags)])
    from discovery import index
    index(results,posts,issues,english_paths)
    (BASE/'search-index.js').write_text('window.siteIndex='+json.dumps(results,ensure_ascii=False)+';\n',encoding='utf-8')
    sitemap=ET.Element('urlset',xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
    closed=set(json.loads((BASE/'brief-data/index.json').read_text()))
    for url in urls:
        node=ET.SubElement(sitemap,'url')
        ET.SubElement(node,'loc').text=ROOT+url
        # Only frozen editions have a known final editorial timestamp.
        if url.removeprefix('en/') in closed:
            ET.SubElement(node,'lastmod').text=url[-15:-5]+'T21:00:00+08:00'
    ET.ElementTree(sitemap).write(BASE/'sitemap.xml',encoding='utf-8',xml_declaration=True)

def week_dates(monday):
    start=datetime.fromisoformat(monday).date()
    return [(start+timedelta(days=i)).isoformat() for i in range(7)]

def metadata(path,title,description,cover='home',article=False,published=None,lang='zh-CN',photo=None):
    """All URLs in the published document and sitemap use the same origin."""
    url=ROOT+path
    img=ROOT+(photo['path'] if photo else 'media/'+(cover or 'home')+'-1560.jpg')
    brand='StriveZs · Field Notes' if lang=='en' else BRAND
    full=title+' · '+brand
    desc=' '.join(description.split())[:155]
    obj={'@context':'https://schema.org','@type':'Article' if article else ('WebSite' if not path else 'WebPage'),
         'url':url,'name':full,'description':desc,'inLanguage':lang,'image':img}
    if path.startswith(('topic-','en/topic-')):obj['@type']='CollectionPage'
    if article:
        obj.update(publisher={'@type':'Organization','name':'StriveZs','url':ROOT})
        obj.update(headline=title,author={'@type':'Person','name':'StriveZs'},mainEntityOfPage=url)
        if published:obj['datePublished']=published
    properties={'og:title':full,'og:description':desc,'og:url':url,'og:site_name':brand,
                'og:type':'article' if article else 'website','og:locale':'en_US' if lang=='en' else 'zh_CN','og:image':img,
                'og:image:alt':title if lang=='en' else title+' · 栏目插画','og:image:width':'1560','og:image:height':'520'}
    if photo:
        properties.update({'og:image:alt':photo.get('alt') or title,'og:image:width':str(photo['width']),'og:image:height':str(photo['height'])})
    if article and published:properties['article:published_time']=published
    twitter={'twitter:card':'summary_large_image','twitter:title':full,'twitter:description':desc,'twitter:image':img}
    tags=['<meta name="robots" content="max-image-preview:large">',f'<title>{escape(full)}</title>',f'<link rel="canonical" href="{escape(url)}">',f'<meta name="description" content="{escape(desc)}">']
    tags.extend(f'<meta property="{k}" content="{escape(v)}">' for k,v in properties.items())
    tags.extend(f'<meta name="{k}" content="{escape(v)}">' for k,v in twitter.items())
    structured=json.dumps(obj,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    return '\n'.join(tags)+'\n<script type="application/ld+json">'+structured+'</script>'
