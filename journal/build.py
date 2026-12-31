"""Build a static, file://-compatible site with Python 3.9+. Only local inputs."""
import json
import shutil
from pathlib import Path
import sys
reuse_published = "--reuse-published" in sys.argv
import subscriptions,pulse,radar,markets,timeline,english,seo,topics
from lab import build_lab
from knowledge import prepare, archive_view, related, topic
from front import popular,controls, atmosphere, hero_tools, front
import brief_store
import insight
from reports import PERIODS, story_image
from publishing import metadata, ROOT, BRAND, daily, export, status, validate, week_dates, SECTIONS
from refresh import SOURCES,REGISTRY,cinema_stream
from reading import clean_text
from article_photos import published_images
from reports import snapshot, issues, publish, render, rss
from html import escape as esc
from urllib.parse import quote, urlsplit
from publishing import FRIENDS, ICP, RESEARCH

base = Path(__file__).resolve().parent
def read(name):
    return (base/name).read_text(encoding='utf8')
def write(name, data):
    (base/name).write_text(data,encoding='utf8')

# The static preview also runs directly from the build directory.
(base/'reader').mkdir(exist_ok=True)
for asset in ('reader.js','reader.css','highlight.min.js','highlight.LICENSE','katex.min.js','katex.LICENSE'):
    shutil.copyfile(base/'cloudflare/admin/public'/asset,base/'reader'/asset)

# Keep the catalogue usable without running Hexo or fetching its assets.
if not reuse_published and (base.parent/'public/content.json').exists():
    posts=json.loads(read('../public/content.json'))['posts']
    data=[[p['path'],p['title'],[t['name'] for t in p['tags'] or []]] for p in posts]
    write('archive.json',json.dumps(data,ensure_ascii=False))
data=prepare(json.loads(read('archive.json')))
papers=json.loads(read('papers.json'))
feeds=json.loads(read('feeds.json'))
feeds['pictures']=published_images()
dates=week_dates(feeds['week'])
week_label=dates[0].replace('-','.')+' — '+dates[-1].replace('-','.')
sections=[
 ('index','首页','home','STRIVEZS  /  FIELD NOTES','人工智能的下一步','哪些突破还在论文里，哪些已经改变了日常生活？'),
 ('research','学术主页',None,'','',''),
 ('ai','AI 前沿','ai','INTELLIGENCE  /  01','AI 前沿','从论文、模型发布和应用案例追踪研究进展。'),
 ('finance','金融前沿','finance','MARKETS  /  02','金融前沿','从原始公告读懂经济数据、政策与市场。'),
 ('cinema','放映室','coast','AFTER HOURS  /  03','夜间放映室',week_label),
 ('archive','技术笔记',None,'KNOWLEDGE  /  2018 — 2022','历史技术笔记','从算法题解到三维视觉，按时间或主题探索。'),
 ('lab','实验室',None,'LAB  /  01','个人实验室','读论文、写公式、算复利，也为模型推理做预算。'),
 ('radar','前沿追踪',None,'AI  /  TRACKER','AI 前沿追踪','论文、开源项目和模型动态。')]
def link(url,text):
    validate(url)
    return f'<a href="{esc(url)}" rel="noopener noreferrer" target="_blank">{esc(text)} ↗</a>'
def friend_section():
    cards=[]
    for name,url,icon,intro in FRIENDS:
        cards.append(f'''<a class="friend-card" href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer">
          <img src="{esc(icon)}" width="48" height="48" loading="lazy" alt="">
          <span class="friend-name"><strong>{esc(name)}</strong><small>{esc(urlsplit(url).hostname)}</small></span>
          <span class="friend-intro">{esc(intro)}</span>
          <span class="friend-go" aria-hidden="true">↗</span></a>''')
    return f'''<section id="friends" aria-labelledby="friends-title">
        <h2 id="friends-title">个人博客 <small>{len(cards)}</small></h2><div class="friend-grid">{''.join(cards)}</div></section>''' if cards else ''

def friend_strip():
    items=''.join(f'<a class="strip-friend" href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer"><img src="{esc(icon)}" width="30" height="30" alt="" loading="lazy">{esc(name)} <span aria-hidden="true">↗</span></a>' for name,url,icon,_ in FRIENDS[:4])
    return f'''<section class="friend-strip" aria-label="友情链接">
    <a href="friends.html" class="strip-title">友情链接</a>
    <div>{items}</div><a href="friends.html#apply" class="strip-apply">＋ 申请友链</a></section>'''

def friend_page():
    return f'''<div class="friends-layout">
    <div>{friend_section()}
      <section class="link-profile"><h2>本站信息</h2>
      <div><img src="mark.svg" width="44" height="44" alt=""><div><strong>{BRAND}</strong><br><a href="index.html">{ROOT}</a></div></div>
      <p>记录人工智能研究、技术实践与金融观察。</p>
      <button type="button" id="copy-site">复制本站信息</button>
      <textarea id="site-info" readonly hidden aria-label="本站信息">{BRAND}
{ROOT}
记录人工智能研究、技术实践与金融观察。
{ROOT}mark.svg</textarea><span role="status" id="site-status"></span></section>
    </div>
    <section id="apply" aria-labelledby="apply-title"><h2 id="apply-title">申请友链</h2>
      <p>欢迎分享你的个人网站。提交后由站长审核，审核通过后展示。请只填写可公开的信息。</p>
      <form id="friend-form">
        <label>网站名称<input id="friend-name" required maxlength="60" placeholder="你的博客名称"></label>
        <label>网站地址<input id="friend-url" type="url" required maxlength="400" placeholder="https://example.com"></label>
        <label>一句话简介<textarea id="friend-bio" rows="2" required maxlength="120" placeholder="你通常写些什么？"></textarea></label>
        <label>站标地址 <small>选填</small><input id="friend-logo" type="url" maxlength="400" placeholder="https://example.com/icon.png"></label>
        <input type="text" id="friend-website" tabindex="-1" aria-hidden="true" autocomplete="off" hidden>
        <div id="verification"></div><button type="submit">提交申请</button> <button id="copy-draft" type="button">复制申请资料</button>
        <span role="status" id="draft-status"></span>
        <textarea id="draft-text" aria-label="申请资料" rows="5" readonly hidden></textarea>
      </form></section></div>'''
def page(i,body,note='',scripts='',filename='',issue_title='',subscription='',summary='',published=None,photo=None,span=''):
    key,name,image,label,title,sub=sections[i]
    extra_css='<link rel="stylesheet" href="katex/katex.min.css">' if key=='lab-latex' else '<link rel="stylesheet" href="reader/reader.css">' if key=='notes' else ''
    active='ai' if key.startswith('topic-') else 'lab' if key.startswith('lab-') else {'radar':'ai','timeline':'ai','archive':'notes'}.get(key,key)
    nav=''
    for slug,tab in [('index','首页'),('ai','AI 前沿'),('finance','金融前沿'),('briefs','简报档案'),
                     ('research','学术主页'),('notes','文章与笔记'),('lab','实验室'),('cinema','放映室')]:
        if slug=='research':
            nav+=f'<a href="{RESEARCH}" class="academic-link" target="_blank" rel="noopener">{tab} <span aria-hidden="true">↗</span></a>'
        else:
            current=' aria-current="page"' if slug==active else ''
            nav+=f'<a href="{slug}.html"{current}>{tab}</a>'
    period=''
    if issue_title:
        period=filename.split('-')[1]
        label=f'{period.upper()}  /  STRIVEZS'
        title=name+' · '+PERIODS[period]
        sub=span
    banner=seo.banner(image)
    hero=f'<div class="cover" data-period-art="{period}">{banner}<div class="caption"><span>{label}</span><h1>{title}</h1><p>{sub}</p>{hero_tools() if i==0 else ""}</div>{atmosphere() if i==0 else ""}</div>'
    if key=='friends':
        hero=hero.replace('</p>','</p><a href="#apply">申请友链 ↓</a>')
    if i==0:
        hero=hero.replace('<button id="motion"',read('companion.inc')+'<button id="motion"')
    rss_file=key+'.xml' if i in SECTIONS else 'rss.xml'
    if issue_title:name=issue_title
    if subscription:rss_file=subscription
    if i in (2,3):scripts+='<script src="markdown.js"></script>'
    descriptions={0:'探索人工智能前沿、热门论文与金融市场。阅读每日简报、每周回顾和技术笔记，使用论文对比与研究工具。',4:'按北京时间查询本周新番排期、播放平台和追番进度，浏览动漫、影视与游戏资讯。'}
    path=filename or (key+'.html' if i else '')
    meta=metadata(path,issue_title or (title if i else '人工智能、金融与技术笔记'), summary or descriptions.get(i,sub),image,bool(issue_title),published,photo=photo)
    if i==0:meta+=english.ALTERNATES+seo.verification()
    destination='en/'
    if i or filename:
        if key in ('ai','finance','briefs','notes','lab','radar','subscribe') or key.startswith(('lab-','topic-')):
            target=path if not filename or ('en/'+filename in english_issues) else key+'.html'
            destination+=target
            if target==path:meta+=english.alternatives(path,target)
    actions=controls(subscription or ('reports.xml' if i==0 else rss_file)).replace('href="en/"',f'href="{destination}"').replace('English homepage','English edition')
    write(filename or key+'.html',f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><script src="theme.js?v=3"></script>{meta}
<link rel="alternate" type="application/rss+xml" href="{rss_file}"><link rel="icon" href="mark.svg">{extra_css}<link rel="stylesheet" href="style.css?v=p11"></head>
<body><div id="szd" class="{key}{" lab lab-detail" if key.startswith("lab-") else ""}" data-lang="zh">
<a class="skip" href="#main">跳到正文</a><header><a class="brand" href="index.html"><img width="36" height="36" alt="" src="mark.svg">{BRAND}</a><button id="menu-toggle" aria-controls="navigation" aria-label="栏目菜单" aria-expanded="false">☰</button><nav id="navigation" aria-label="栏目">{nav}</nav>{actions}</header>
<dialog id="finder" aria-label="全站检索"><div class="bar"><input id="query" type="search" placeholder="搜论文、文章、资讯…" aria-label="全站关键词"><button id="quit">关闭</button></div><div id="scope"></div><div id="matches" aria-live="polite"></div></dialog>
<main id="main" tabindex="-1">{hero}{body}</main>
<footer><div class="footer-line"><div>© StriveZs · 保留所有权利（All Rights Reserved）　 ·　 <a href="{rss_file}">RSS 订阅</a></div><div class="friend-links"><a href="subscribe.html">订阅</a><a href="briefs.html">简报档案</a><a href="friends.html">友情链接</a><a href="index.html#visitors">访客地图</a>{ICP}</div></div>{note}</footer>
</div><script src="site.js?v=p8"></script>{scripts}<script src="visits.js?v=p6"></script></body></html>''')

def public_name(a):
    return 'S. Zhang' if a=='S. Zhang' else a

def bib(p, *, full=False):
    kind='article' if 'doi' in p else 'misc'
    fields={'title':'{'+p['title']+'}', 'author':' and '.join(p['authors'] if full else map(public_name,p['authors'])), 'year':p['year']}
    if kind=='article':
        fields.update(journal=p['venue'].replace('&',r'\&'),volume=p['volume'],number=p['number'],pages=p['pages'].replace('-','--'),doi=p['doi'])
    elif 'arxiv' in p:fields.update(eprint=p['arxiv'],archivePrefix='arXiv')
    else:fields.update(note='OpenReview submission')
    fields['url']=p['url']
    key=p['authors'][0].split()[-1]+str(p['year'])+''.join(c for c in p['label'] if c.isalnum())
    return '@'+kind+'{'+key+',\n'+',\n'.join('  '+k+' = {'+str(v)+'}' for k,v in fields.items() if v)+'\n}'
write('publications.bib','\n\n'.join(map(bib,papers))+'\n')

# Keep existing /research.html#p-… bookmarks working after the split.
anchors=''.join(f'<span id="p-{esc(p["id"])}"></span>' for p in papers)
write('research.html',f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><noscript><meta http-equiv="refresh" content="0;url={RESEARCH}"></noscript>
<title>S. Zhang | Academic homepage</title><link rel="canonical" href="{RESEARCH}"></head>
<body><p><a href="{RESEARCH}" id="profile">Visit S. Zhang’s academic homepage ↗</a></p>{anchors}
<script>
const local=location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname);
const target=(local?'research/index.html':'{RESEARCH}')+location.hash;
document.getElementById('profile').href=target;
location.replace(target);
</script></body></html>''')
# Only the local workspace contains the academic site's generator and assets.
if (base/'academic.py').is_file():
    import academic
    academic.build(papers,bib)

def feed_list(rows):
    return ''.join(f'<details data-kind="{esc(kind)}" data-source="{esc(src)}" data-day="{esc(date[:10])}"><summary><em>{esc(src)}</em><strong>{esc(title)}</strong><small>{esc(date[5:])}</small></summary><p>{esc(raw)}　{link(url,"原文")}　<button class="save-news" data-url="{esc(url)}">收藏</button></p></details>' for kind,src,title,date,raw,url in rows)

snapshot(feeds)
books={i:issues(feeds,i) for i in (2,3)}
records=brief_store.merge(books,brief_store.read_records(),feeds['pictures'],feeds['checked'])
english_books=english.select_editions(books,feeds)
english_issues={'en/'+e['path'] for book in english_books.values() for editions in book.values() for e in editions}
brief_store.write_data(records)
subscriptions.publish(books,english_books)
combined=[]
issue_index=[]
for i,book in books.items():
    publish(i,book,combined,issue_index)
    slug=SECTIONS[i][0]
    for period,versions in book.items():
        for n,issue in enumerate(versions):
            search_title,summary=seo.snippet(issue)
            page(i,render(i,book,period,n,feeds['checked']),filename=issue['path'],span=issue['span'],
                 issue_title=search_title,summary=summary,photo=story_image(issue,issue['rows'][0]),published=issue['stamp'].replace(' ','T')+':00+08:00' if issue['closed'] else None,subscription=slug+'-'+period+'.xml')
rss('index','综合简报',sorted(combined,key=lambda r:r[3],reverse=True),'reports.xml',limit=240)
write('issue-files.json',json.dumps([row[2] for row in issue_index]))
samples='上次采集 '+esc(feeds['checked'])+' · 北京时间'
# The full streams keep links, while dropping ad copy from excerpts.
for group in feeds['news'][2:4]:
    for row in group:row[4]=clean_text(row[4])
days=daily(feeds['news'])
build_lab(page,sections,feeds,papers)
history_link='<a href="timeline.html">AI 技术时间轴 →</a>'
sections.append(('timeline','技术时间轴','ai','AI  /  HISTORY','AI 技术演进','从已出刊日报中回看模型、论文和开源项目。'))
write('events.js',timeline.timeline(records))
page(len(sections)-1,timeline.timeline_view(),scripts='<script src="events.js"></script><script src="timeline.js"></script>',subscription='ai-daily.xml')
sections.append(('notes','文章与笔记',None,'FIELD NOTES  /  JOURNAL','文章与笔记','从一篇论文到一次实验，记录研究、工程与博士生活。'))
catalog=[[quote(path)+'index.html',title,path[:10].replace('/','-'),topic(title,tags),tags] for path,title,tags in data]
write('note-index.js','window.noteIndex='+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';')
page(len(sections)-1,f'''<section id="notes">
<div id="note-controls">
<div class="bar note-tools"><div class="switches" role="group" aria-label="文章分类" id="note-tabs"></div>
<input type="search" id="note-query" aria-label="搜索文章与笔记" placeholder="搜索标题、摘要或标签"></div>
<div class="bar note-info"><span id="note-count" role="status">读取文章中…</span>
<select id="note-order" aria-label="文章排序"><option value="new">最新发布</option><option value="old">最早发布</option></select></div>
</div><div class="note-shelf" id="note-list"></div><button id="note-more" hidden>加载更多 ↓</button>
</section><a class="shelf" href="archive.html"><strong>历史技术笔记</strong><span>2018 — 2022　 /　 {len(data)} 篇　 ·　 时间线与知识地图 →</span></a>''',
scripts='<script src="markdown-it.js"></script><script src="reader/reader.js?v=p2"></script><script src="prose.js?v=p1"></script><script src="notes.js?v=p1"></script>')
page(7,'<div class="quick"><a href="#pulse">研究速递 ↓</a><a href="#ai-ranks">AI 热榜 ↓</a><a href="#board-search">完整榜单 ↓</a>'+history_link+'</div>'+pulse.desk(feeds,papers)+radar.render(feeds,papers),scripts='<script src="extras.js"></script>')
home='''<div class="season-panel"><button id="restore" hidden>显示星野</button><select id="season" aria-label="头图季节"><option value="">跟随季节</option><option value="spring">春 · 樱花</option><option value="summer">夏 · 萤火</option><option value="autumn">秋 · 落叶</option><option value="winter">冬 · 飘雪</option></select></div>'''+front(books,papers,data,feeds)
home=home.replace('<a href="https://huggingface.co/papers" target="_blank" rel="noopener noreferrer">更多新论文 ↗','<a href="radar.html">更多新论文 ↗')
home=home.replace('<section id="briefs">','''<div class="quick"><a href="radar.html">研究速递 ↗</a><a href="timeline.html">AI 时间轴 ↗</a><a href="notes.html">文章与笔记 ↗</a><a href="finance.html#markets">市场看板 ↗</a><a href="lab.html">实验室 ↗</a></div><section id="briefs">''')
home+='<section><div class="bar news"><h2>每日速览</h2><select id="edition" aria-label="选择日报日期">'
for day in days:
    home+=f'<option value="{esc(day)}">{esc(day)}{" · 最近一期" if day==feeds["checked"][:10] else ""}</option>'
home+='</select></div><p class="muted">'+samples+' · 每个来源每日选取一条，每栏最多三条。</p>'
write('editions.js','window.olderDays='+json.dumps(dict(list(days.items())[1:]),ensure_ascii=False,separators=(',',':'))+';')
for n,(day,groups) in enumerate(list(days.items())[:1]):
    home+=f'<div class="edition" data-day="{esc(day)}" {"hidden" if n else ""}>'
    for i,rows in groups.items():
        slug,title=SECTIONS[i]
        home+=f'<h3 class="group-title"><a href="{slug}.html">{title} →</a></h3>'+feed_list(rows)
    home+='</div>'
home+='<p id="edition-status" role="status"></p></section>'
(base/'en').mkdir(exist_ok=True)
picks=popular(feeds,papers)
write('reading-links.js',insight.recommendations(books,english_books,data,picks))
for slug,(_,names,subtitles,*_) in topics.TOPICS.items():
    title=names[0]+'专题'
    image={'llm':'ai','multimodal':'research','aigc':'coast'}[slug]
    sections.append(('topic-'+slug,title,image,'AI  /  RESEARCH TOPICS',title,subtitles[0]))
    page(len(sections)-1,topics.view(slug,books[2],picks,data),summary=subtitles[0]+'。阅读专题导读、最新报道、热门论文和相关技术笔记。',subscription='ai-daily.xml')
home=home.replace('<section id="briefs">',topics.links()+'<section id="briefs">',1)
sections.append(('subscribe','订阅','home','STRIVEZS  /  FOLLOW','订阅中心','关注微信公众号，或定制自己的 AI 与金融阅读清单。'))
page(len(sections)-1,subscriptions.panel(),scripts='<script src="subscribe.js?v=wx1"></script>')
english_paths=english.build(feeds,english_books,papers,data,read('companion.inc'),books)
write('en-files.json',json.dumps(english_paths))
page(0,home+read('visitors.inc')+friend_strip(),scripts='<script src="notes.js?v=p1"></script>')
sections.append(('briefs','简报档案',None,'BRIEFING ARCHIVE','简报档案','按出刊日期回看 AI 与金融动态，检索历期日报、周报和月报。'))
page(len(sections)-1,read('briefs.inc'),scripts='<script src="brief-catalog.js"></script><script src="briefs.js"></script>',subscription='reports.xml')
sections.append(('friends','友情链接',None,'FRIENDS  /  BLOGROLL','友情链接','从这里出发，去读朋友们的技术笔记与生活随笔。'))
page(len(sections)-1,friend_page())
for i,heading,filters in [(2,'AI 快讯',['论文','模型','应用']),(3,'金融快讯',['中国','美国','欧洲']),(4,'ACG 动态',['动画','游戏','社区','影视'])]:
    rows=feeds['news'][i]
    if i==4:rows=cinema_stream(rows,feeds.get('source_boosts',{}))
    slug=SECTIONS[i][0]
    write(slug+'-stream.js','window.moreRows='+json.dumps(rows[20:],ensure_ascii=False,separators=(',',':'))+';')
    filters=list(dict.fromkeys(r[0] for r in rows))
    buttons='<button aria-pressed="true" data-kind="">全部</button>'+''.join(f'<button aria-pressed="false" data-kind="{f}">{f}</button>' for f in filters)
    body=read('calendar.html.inc') if i==4 else ''
    if i in books and books[i]:
        period=next(iter(books[i]))
        body=render(i,books[i],period,0,feeds['checked'])
    if i==3:body=markets.board(feeds)+body
    if i==2:
        body=topics.links()+radar.leaderboard(feeds,papers,True)+'<div class="quick"><a href="timeline.html">AI 技术时间轴 →</a><a href="radar.html">热门论文 ↗</a><a href="radar.html#day">GitHub 趋势 ↗</a><a href="radar.html#models">模型上新 ↗</a><a href="radar.html#news">发布动态 ↗</a></div>'+body
    sources=[name for name,(g,*_) in REGISTRY.items() if g==i and name in feeds.get('source_boosts',SOURCES)]
    options=''.join(f'<option>{esc(name)}</option>' for name in sources if any(r[1]==name for r in rows))
    body+=f'<section id="stream"><div class="bar news"><h2>{heading}</h2><div id="szd-tags">{buttons}</div></div>'
    body+=f'<div class="tools"><input id="keyword" type="search" placeholder="检索本栏" aria-label="关键词"><select id="origin" aria-label="选择来源"><option value="">全部来源</option>{options}</select><span id="hits" aria-live="polite"></span></div>'
    body+=f'<div class="muted">{samples}</div><div id="szd-items" data-src="{slug}-stream.js" data-total="{len(rows)}">{feed_list(rows[:20])}</div><button id="next-items">加载更多 ↓</button></section>'
    if i==4:
        sources+=['bangumi-data','哔哩哔哩']
        for site in feeds['schedule']:
            for day in site:
                for _,_,_,links in day:
                    for _,url in links:validate(url)
        payload=json.dumps(feeds['schedule'],ensure_ascii=False)
        write('schedule.js',f'const schedule={payload};\nconst weekDates={json.dumps(dates)};\n')
    note=status(feeds,sources)
    if i==4:
        note+='<p>日本常规周播据 '+link('https://github.com/bangumi-data/bangumi-data','bangumi-data')+'（'+link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0')+'）推算。平台排期来自哔哩哔哩，受地区、会员及临时调整影响。</p>'
    page(i,body,note,'<script src="schedule.js"></script><script src="calendar.js"></script>' if i==4 else '')

page(5,'<div class="quick"><a href="notes.html">← 全部文章与笔记</a>'+history_link+'</div>'+archive_view(data),'<p>保留原文日期与路径，部分早期配图依赖外部图床。</p>', '<script src="library.js?v=6"></script>')
if not reuse_published:
    from legacy import convert
    convert(base,data,related(data,papers))

# Published notes are versioned alongside this generator.
for note in base.glob('20[0-9][0-9]/*/*/*/index.html'):
    content=note.read_text(encoding='utf8')
    if 'All Rights Reserved' not in content:
        content=content.replace('<footer>','<footer>© StriveZs · 保留所有权利（All Rights Reserved）　',1)
        note.write_text(content,encoding='utf8')
    if 'class="icp"' not in content:
        content=content.replace('</footer>',f'　<a href="../../../../friends.html">友情链接</a>　{ICP}</footer>')
        note.write_text(content,encoding='utf8')

write('robots.txt',f'''User-agent: GPTBot
User-agent: ClaudeBot
User-agent: CCBot
User-agent: Google-Extended
User-agent: Bytespider
Disallow: /

User-agent: *
Allow: /
Disallow: /api/
Sitemap: {ROOT}sitemap.xml
Sitemap: {ROOT}sitemap-notes.xml
''')
export(feeds['news'],papers,data,sections,issue_index,english_paths)
