"""English source copy and validated bilingual reporting from the same editorial pass."""
from html import escape as esc
from article_photos import suitable
import seo,topics as topic_pages
from insight import story_id
import re
from front import icon, atmosphere, tabs, popular, controls
from publishing import metadata, ROOT, RESEARCH, ICP, validate

ALTERNATES=''.join(f'<link rel="alternate" hreflang="{lang}" href="{ROOT}{path}">' for lang,path in
                   [('zh-CN',''),('en','en/'),('x-default','')])
CHANNEL={2:'AI',3:'Finance',4:'Screen & anime'}
PERIOD={'daily':'Daily','weekly':'Weekly','monthly':'Monthly'}

def english(text):
    return bool(re.search('[a-zA-Z]{3}',text)) and not re.search(r'[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]',text)

def excerpt(text):
    text=' '.join(text.split())
    if not english(text): return ''
    return esc(text if len(text)<193 else text[:190].rsplit(' ',1)[0]+'…')

def homepage(feeds,books,papers,companion,count):
    meta=metadata('en/','AI research, markets and field notes',
        'Follow AI research, market developments and new papers. Explore the original sources, open research tools and read English briefings and technical guides.',lang='en')
    nav=navigation('index')
    guide=companion.split('<div id="lumi-menu"')[0].replace('打开星野的阅读向导','Open Lumi’s reading guide')
    guide+='''<div id="lumi-menu" hidden><b>Lumi’s picks</b><button id="lumi-close" aria-label="Close guide">×</button>
    <a href="#papers">Trending papers ↓</a><a href="#briefs">Briefings ↓</a>
    <a id="lucky" href="notes.html">Technical notes →</a><button id="lumi-hide">Hide Lumi</button></div></div>'''
    stamp=esc(feeds['checked'])
    out=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><script src="../theme.js?v=3"></script>{meta}{ALTERNATES}
<link rel="alternate" type="application/rss+xml" href="../reports.xml"><link rel="icon" href="../mark.svg">
<link rel="stylesheet" href="../style.css?v=p11"></head><body>
<div id="szd" class="index english" data-lang="en">
<a class="skip" href="#main">Skip to content</a><header>
<a class="brand" href="./"><img width="36" height="36" alt="" src="../mark.svg">StriveZs · Field Notes</a>
<button id="menu-toggle" aria-controls="navigation" aria-label="Sections" aria-expanded="false">☰</button>
<nav id="navigation" aria-label="Sections">{nav}</nav>{controls('../reports.xml',True)}</header>
<dialog id="finder" aria-label="Search"><div class="bar"><input id="query" type="search" aria-label="Search all editions" placeholder="Search papers, notes and news"><button id="quit">Close</button></div><div id="scope"></div><div id="matches" aria-live="polite"></div></dialog>
<main id="main" tabindex="-1"><div class="cover">{seo.banner('home','../')}
<div class="caption"><span>STRIVEZS　 /　 FIELD NOTES</span><h1>What’s next in AI?</h1>
<p>Which ideas are still on paper, and which ones have changed how we live?</p>
<button id="hero-search">{icon('search')}Search papers and news<kbd>⌘ K</kbd></button></div>
{guide}{atmosphere().replace('暂停动画','Pause animation')}</div>
<div class="season-panel"><button id="restore" hidden>Show Lumi</button><select id="season" aria-label="Cover season"><option value="">Seasonal</option><option value="spring">Cherry blossoms</option><option value="summer">Fireflies</option><option value="autumn">Autumn leaves</option><option value="winter">Snow</option></select></div>
<div class="quick"><a href="#today">Spotlight ↓</a><a href="#briefs">Briefings ↓</a><a href="radar.html">Research watch →</a><a href="#reading">More news ↓</a></div>'''
    pics=feeds.get('pictures',{})
    streams={}
    for group in CHANNEL:
        streams[group]=[r for r in feeds['news'][group] if english(r[2]) and r[5].startswith('https://')][:12]
    def photo(url):
        path=pics.get(url,{}).get('path')
        return f'<img src="../{esc(path)}" loading="lazy" decoding="async" alt="">' if path else ''
    def story(group,r,kind):
        _,source,title,date,text,url=r
        small=f'{CHANNEL[group]} · {esc(source) if english(source) else esc(date[:10])}'
        image=photo(url) if kind!='side' else ''
        summary=excerpt(text) if kind!='side' else ''
        cls='' if kind=='side' else f' class="{kind}"'
        read='<b>Read original ↗</b>' if kind=='top-lead' else ''
        return f'<a{cls} href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer">{image}<div><small>{small}</small><h3>{esc(title)}</h3><p>{summary}</p>{read}</div></a>'
    leads=[]
    for g,stream in streams.items():
        if stream:
            chosen=max(stream,key=lambda r:(bool(excerpt(r[4])),r[5] in pics))
            leads.append((g,chosen))
            stream.remove(chosen)
    out+=f'<section id="today"><div class="bar"><h2>In focus</h2><time>{stamp} · UTC+8</time></div>'
    if leads:
        out+='<div class="leads">'+story(*leads[0],'top-lead')+'<div class="side-leads">'
        out+=''.join(story(g,r,'side') for g,r in leads[1:])+'</div></div>'
    else:out+='<p>English headlines are temporarily unavailable. Browse the briefing archive below.</p>'
    out+='</section>'
    periods=[(k,v) for k,v in PERIOD.items() if any(b.get(k) for b in books.values())]
    out+=topic_pages.links(True)
    if periods:
        out+=f'''<section id="briefs"><div class="bar brief-head"><h2>Briefings</h2>{tabs('period',periods)}
        <a class="archive-link" href="briefs.html?period={periods[0][0]}">{icon('calendar')}Archive</a></div>'''
        for n,(key,label) in enumerate(periods):
            out+=f'<div class="pair" data-pair="{key}" {"hidden" if n else ""}>'
            for g,book in books.items():
                if not book.get(key):continue
                issue=book[key][0]
                channel='ai' if g==2 else 'finance'
                start=issue['path'][-15:-5]
                topics=esc(seo.shorten(issue['rows'][0][1],80))
                out+=f'''<a class="feature {channel}" data-period-art="{key}" href="{issue['path']}">
                <img alt="" src="../media/{channel}-480.jpg" loading="lazy" decoding="async"><div><small>{start}　 /　 {"Published" if issue["closed"] else "In progress"}</small>
                <h3>{CHANNEL[g]} {label}</h3><p>{topics} · {len(issue['rows'])} stories</p></div><span>↗</span></a>'''
            out+='</div>'
        out+='</section>'
    out+='<div class="discover"><section><div class="bar news"><h2>More news</h2></div><div id="reading">'
    for group,rows in streams.items():
        out+=''.join(story(group,r,'story') for r in rows[:2])
    out+='</div></section><aside id="papers"><div class="bar news"><h2>Trending papers</h2></div>'
    picks=popular(feeds,papers)
    for p,url,_,_ in picks[:4]:
        out+=f'''<a class="story" href="{esc(url)}" target="_blank" rel="noopener noreferrer"><div>
        <small>Hugging Face · {p['votes']} votes</small><h3>{esc(p['title'])}</h3><p>{excerpt(p['summary'])}</p></div></a>'''
    if not picks:out+='<a href="https://huggingface.co/papers">Explore new papers ↗</a>'
    out+=f'''<div class="bar news"><h2>On this site</h2></div>
    <p>Explore worked examples in machine learning, statistics and algorithms.</p>
    <a href="notes.html">Field notes and {count} archived posts →</a></aside></div></main>
    <footer><div class="footer-line"><div>© StriveZs · All Rights Reserved　<a href="../reports.xml">RSS (Chinese)</a></div>
    <div class="friend-links"><a href="subscribe.html">Subscribe</a><a href="../friends.html">Blogroll</a><a href="../index.html#visitors">Visitor map</a>{ICP}</div></div></footer>
    </div><script src="../site.js?v=p8"></script><script src="../visits.js?v=p6"></script></body></html>'''
    return out

from datetime import date
import json
from pathlib import Path
from urllib.parse import quote, urlsplit
from fieldnotes import GUIDES
from lab import TOOLS, GROUPS
from knowledge import topic
from reports import bounds, edition_day

BASE=Path(__file__).parent
LAB={
 'compare':('Paper comparison','Compare questions, methods, benchmarks and results. Export a Markdown table.'),
 'bibtex':('BibTeX cleaner','Merge duplicate records, check citation keys and sort your bibliography.'),
 'latex':('LaTeX editor','Typeset equations as you write and export LaTeX or MathML.'),
 'paper':('Paper reader','Open an arXiv paper and prepare a critical reading prompt.'),
 'compound':('Compound interest','Model recurring contributions, inspect yearly balances and export a CSV.'),
 'cost':('Model costs','Estimate a monthly bill from token prices and request volume.'),
 'memory':('GPU memory','Estimate weight and KV cache memory for a transformer.')}
TOPICS=dict(zip('计算机视觉 机器学习 算法题解 数学与优化 系统与网络 算法与结构 网站与数据 编程语言 开发工具 随笔与其他'.split(),
 ('Computer vision','Machine learning','Challenges','Mathematics','Systems','Algorithms','Web & data','Programming','Tools','Journal')))

def navigation(active):
    return ''.join(f'<a href="{slug}.html"'+(' aria-current="page"' if active==slug else '')+f'>{label}</a>'
        if slug!='research' else f'<a class="academic-link" href="{RESEARCH}" target="_blank" rel="noopener">Research ↗</a>'
        for slug,label in [('index','Home'),('ai','AI'),('finance','Finance'),('briefs','Archive'),('research','Research'),('notes','Notes'),('lab','Lab')])

def alternatives(zh,en):
    return ''.join(f'<link rel="alternate" hreflang="{lang}" href="{ROOT}{path}">' for lang,path in [('zh-CN',zh),('en','en/'+en)])

def shell(path,active,title,desc,cover,body,original='',scripts='',article=False,search=None,published=None):
    original=original or path
    search_title,summary=search or (title,desc)
    meta=metadata('en/'+path,search_title,summary,cover,article,published,lang='en')
    links=alternatives(original,path)
    controls_html=controls('../reports.xml',True).replace('../index.html','../'+original).replace('中文首页','中文原文')
    art=seo.banner(cover,'../')
    label={'ai':'Intelligence','finance':'Markets','lab':'Tools','notes':'Field notes','briefs':'Archive'}[active]
    banner=f'<div class="cover">{art}<div class="caption"><span>STRIVEZS　 /　 {label.upper()}</span><h1>{esc(title)}</h1><p>{esc(desc)}</p></div></div>'
    detail=' lab-detail' if path.startswith('lab-') else ''
    if path.startswith('note-'):
        banner=f'<div class="essay-head"><a href="notes.html">← Field notes</a><h1>{esc(title)}</h1><p>{esc(desc)}</p></div>'
    latex='<link rel="stylesheet" href="../katex/katex.min.css">' if path=='lab-latex.html' else ''
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><script src="../theme.js?v=3"></script>{meta}{links}
<link rel="icon" href="../mark.svg"><link rel="stylesheet" href="../style.css?v=p11"><link rel="stylesheet" href="../reader/reader.css">{latex}</head>
<body><div id="szd" class="{active}{detail} english journal-en" data-lang="en">
<a class="skip" href="#main">Skip to content</a><header><a class="brand" href="index.html"><img width="36" height="36" alt="" src="../mark.svg">StriveZs · Field Notes</a>
<button id="menu-toggle" aria-controls="navigation" aria-label="Sections" aria-expanded="false">☰</button>
<nav id="navigation" aria-label="Sections">{navigation(active)}</nav>{controls_html}</header>
<dialog id="finder" aria-label="Search"><div class="bar"><input id="query" type="search" aria-label="Search" placeholder="Search this site"><button id="quit">Close</button></div><div id="scope"></div><div id="matches" aria-live="polite"></div></dialog>
<main id="main" tabindex="-1">{banner}{body}</main>
<footer><div class="footer-line"><div>© StriveZs · All Rights Reserved　 <a href="../reports.xml">RSS (Chinese)</a></div>
<div class="friend-links"><a href="subscribe.html">Subscribe</a><a href="briefs.html">Archive</a><a href="../{original}" hreflang="zh-CN">中文</a>{ICP}</div></div></footer>
</div><script src="../site.js?v=p8"></script>{scripts}<script src="edition.js?v=p2"></script><script src="../visits.js?v=p6"></script></body></html>'''

def lab_pages(feeds,papers):
    labels=json.loads((BASE/'lab-en.json').read_text())
    pool=''.join(f'<option value="{p["id"]}" data-summary="{esc(p["summary"])}" data-title="{esc(p["title"])}">{esc(p["title"])}</option>' for p,*_ in popular(feeds,papers))
    # Only translate exact UI literals in trusted local templates. Never transform user input.
    for file in ('tools.js','extras.js'):
        src=(BASE/file).read_text()
        def translate(m):
            text=m[1]
            return "'"+labels[text]+"'" if text in labels else m[0]
        src=re.sub(r"'([^'\n]*)'",translate,src)
        src=src.replace('n>=1e8?+(n/1e8)','n>=1e6?+(n/1e6)').replace('n>=1e4?+(n/1e4)','n>=1e3?+(n/1e3)')
        (BASE/'en'/file).write_text(src)
    directory=''
    for name,(_,keys) in zip(('Research and writing','Finance','AI infrastructure'),GROUPS):
        directory+=f'<section class="tool-group"><div class="bar news"><h2>{name}</h2></div><div class="tool-cards">'
        for k in keys:
            title,desc=LAB[k]
            path='lab-'+k+'.html'
            directory+=f'<a href="{path}"><i>{TOOLS[k][2]}</i><div><h3>{title}</h3><p>{desc}</p></div><span>↗</span></a>'
            parts=re.split('([<>"])',(BASE/f'lab-{k}.inc').read_text())
            panel=''.join(labels.get(t,t) for t in parts)
            if re.search('[一-龥]',panel):raise ValueError('Missing English lab label in '+k)
            panel=panel.replace('<!--papers-->',pool)
            body='<section class="bench"><div class="bar"><a href="lab.html">← All tools</a><small>Runs in your browser</small></div>'+panel+'</section>'
            scripts='<script src="../katex/katex.min.js"></script>' if k=='latex' else ''
            scripts+='<script src="'+('extras' if k in ('cost','memory','paper') else 'tools')+'.js?v=p2"></script>'
            yield path,shell(path,'lab',title,desc,None,body,scripts=scripts)
        directory+='</div></section>'
    yield 'lab.html',shell('lab.html','lab','Research tools','Compare papers, typeset equations and explore financial scenarios.',None,directory)

def en_title(t,labels):
    if t in labels:return labels[t]
    match=re.match(r'Pat_(\d+)（(甲|乙)级）',t,re.I)
    if match:return 'PAT '+('Advanced' if match[2]=='甲' else 'Basic')+' · '+match[1]
    return t

def note_pages(data):
    titles=json.loads((BASE/'titles-en.json').read_text())
    paths={t:quote(p) for p,t,_ in data}
    cards=''
    translated={}
    for original,slug,field,name,desc,html in GUIDES:
        path='note-'+slug+'.html'
        zh=paths[original]
        translated[original]=path
        day=zh[:10].replace('/','-')
        cards+=f'<a href="{path}" class="essay-card"><small>{field}　/　{day}</small><h3>{esc(name)}</h3><p>{esc(desc)}</p></a>'
        article=f'<div class="essay-info"><span>{field} · {day}</span><a href="../{zh}">Chinese original ↗</a></div><article class="prose essay">{html}</article>'
        yield path,shell(path,'notes',name,desc,'research',article,zh,'<script src="../reader/reader.js?v=p2"></script>',True)
    archive=''
    for p,t,tags in data:
        href=translated.get(t,'../'+quote(p))
        lang='EN' if t in translated else '中文'
        archive+=f'<a class="en-row" href="{href}" data-topic="{esc(TOPICS[topic(t,tags)])}"><time>{p[:10].replace("/","-")}</time><strong>{esc(en_title(t,titles))}</strong><small>{lang}</small></a>'
    body=f'''<div class="bar news"><h2>English reading editions</h2><a href="#catalogue">Browse all {len(data)} notes ↓</a></div><div class="essay-grid">{cards}</div>
    <section id="catalogue"><div class="bar news"><h2>Technical archive</h2><a href="../notes.html">Chinese journal ↗</a></div>
    <p>English titles for the complete archive. Entries marked 中文 open the original Chinese posts.</p>
    <div class="en-filter"><input type="search" placeholder="Find a title or year" aria-label="Filter notes"><select aria-label="Topic"><option value="">All topics</option>{''.join(f'<option>{esc(t)}</option>' for t in TOPICS.values())}</select></div>
    <div class="en-list">{archive}</div></section>'''
    yield 'notes.html',shell('notes.html','notes','Field notes','Worked examples in computer vision, statistics and algorithms.',None,body)

def select_editions(books,feeds):
    # A verified translation may be shared across cadences only for the
    # exact same source URL and headline, never from a future report.
    bank={}
    for book in books.values():
        for items in book.values():
            for issue in items:
                if not issue['closed']:continue
                for url,pair in issue.get('translations',{}).items():
                    key=(url,issue['texts'][url][0])
                    bank[key]=min(bank.get(key,(issue['path'][-15:-5],pair)),(issue['path'][-15:-5],pair))
    # Freeze the selection to each issue, including its original article URLs.
    out={}
    for g,book in books.items():
        out[g]={}
        for period,entries in book.items():
            selected=[]
            for issue in entries:
                start,end=bounds(date.fromisoformat(issue['path'][-15:-5]),period)
                rows=[]
                shared={}
                for kind,source,title,stamp,raw,url in issue['rows']:
                    headline,body=issue['texts'][url]
                    pair=issue.get('translations',{}).get(url) or EDITED.get((issue['path'],url))
                    if not pair and (url,headline) in bank:
                        day,translated=bank[url,headline]
                        if day<=str(end):pair=shared[url]=translated
                    if pair:
                        rows.append((source,pair[0],stamp,pair[1],url))
                        continue
                    headline=next((t for t in (title,headline) if english(t)),None)
                    if not headline:continue
                    copy=next((p for text in (body,raw) for p in text.splitlines() if english(p) and p!=headline),'')
                    rows.append((source,headline,stamp,copy,url))
                if not rows and not issue['closed']:
                    rows=[(src,t,dt,text if english(text) else '',url) for _,src,t,dt,text,url in feeds['news'][g]
                          if english(t) and start<=edition_day(dt)<=end][:8]
                if rows:
                    ids={r[-1] for r in rows}
                    missing=[r for r in issue['rows'] if r[5] not in ids]
                    selected.append({**issue,'rows':rows,'untranslated':missing,'original_urls':{r[5] for r in issue['rows']},
                                     'translations':{**issue.get('translations',{}),**shared}})
            if selected:out[g][period]=selected
    return out

def briefs(books,feeds,originals=None):
    items=[]
    for g,book in books.items():
        channel='ai' if g==2 else 'finance'
        for period,entries in book.items():
            for i,issue in enumerate(entries):
                path=issue['path']
                stamp=path[-15:-5]
                label=CHANNEL[g]+' '+PERIOD[period]
                title=label+' · '+stamp
                state='Published' if issue['closed'] else 'In progress'
                rows=issue['rows']
                head=esc(rows[0][1])
                items.append((stamp,channel,period,path,title,head,state))
                links=''.join(f'<a href="{entries[j]["path"]}">{text}</a>' for j,text in [(i+1,'← Older'),(i-1,'Newer →')] if 0<=j<len(entries))
                body=f'''<div class="en-issue" data-edition="{path}"><div class="en-tools"><a href="briefs.html?channel={channel}&amp;period={period}">← Archive</a>
                <button class="save-edition" data-path="en/{path}" data-title="{title}">Save</button></div>
                <div class="en-columns"><div class="en-copy">'''
                missing=issue.get('untranslated',[])
                if missing:
                    body+=f'<details class="parallel"><summary>{len(rows)} in English · {len(missing)} more in Chinese</summary>'
                    for r in missing:
                        body+=f'<a href="../{path}#{story_id(r[5])}" lang="zh-CN">{esc(issue["texts"][r[5]][0])} ↗</a>'
                    body+='</details>'
                toc=''
                if not any(row[3] for row in rows):
                    body+='<p class="muted">Headline roundup · Only headlines are available in this English edition. Open a headline’s source for the full report.</p>'
                for j,(source,headline,dt,copy,url) in enumerate(rows):
                    src=source if english(source) else urlsplit(url).hostname
                    pic=feeds['pictures'].get(url,{}).get('path')
                    geometry=feeds['pictures'].get(url,{})
                    if not suitable(geometry,headline,issue['texts'].get(url,[''])[0]):pic=None
                    size=f' width="{int(geometry["width"])}" height="{int(geometry["height"])}"' if geometry.get('width') and geometry.get('height') else ''
                    image=f'<img alt="" loading="lazy" decoding="async"{size} src="../{esc(pic)}">' if pic else ''
                    paragraph=f'<p>{esc(copy)}</p>' if copy else ''
                    if url in issue.get('translations',{}):paragraph='<small>AI-assisted English brief</small>'+paragraph
                    parallel=f'<a href="../{path}#{story_id(url)}">中文</a>' if url in issue['original_urls'] else ''
                    body+=f'''<article id="story-{j}" data-day="{dt[:10]}" data-source="{esc(src)}"><span id="{story_id(url)}" class="share-anchor"></span><small>{esc(src)}　 /　{esc(dt)}</small>
                    <h2><strong>{esc(headline)}</strong></h2>{image}{paragraph}<div class="en-links"><a href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer">Read original ↗</a>{parallel}<button class="save-news" data-url="{esc(url)}">Save</button></div></article>'''
                    toc+=f'<a href="#story-{j}">{j+1:02}　{esc(src)}</a>'
                body+=f'</div><aside><b>In this issue</b>{toc}<a href="../{path}">Full Chinese edition ↗</a></aside></div><div class="bar en-ends">{links}</div></div>'
                yield path,shell(path,channel,label,f'{issue["span"]} · {state} · {len(rows)} stor{"ies" if len(rows)!=1 else "y"}',channel,body,article=True,
                    search=seo.snippet(issue,True),published=stamp+'T21:00:00+08:00' if issue['closed'] else None)
    published={row[3] for row in items}
    for g,book in (originals or {}).items():
        for period,editions in book.items():
            for issue in editions:
                path=issue['path']
                if path in published:continue
                title=CHANNEL[g]+' '+PERIOD[period]
                info=str(len(issue['rows']))+' stories · Chinese edition'
                items.append((path[-15:-5],'ai' if g==2 else 'finance',period,'../'+path,title,info,'中文 ↗'))
    for channel,title,desc in [('briefs','Briefing archive','Browse English-language coverage by topic and time period.'),('ai','Artificial intelligence','Research, model releases and applications.'),('finance','Finance','Central banks, markets and corporate announcements.')]:
        options='<select aria-label="Channel" id="en-channel"><option value="">All channels</option><option value="ai">AI</option><option value="finance">Finance</option></select>' if channel=='briefs' else ''
        body=f'''<div class="en-filter"><input type="search" aria-label="Filter briefings" placeholder="Headline or date">{options}<select id="en-period" aria-label="Period"><option value="">All editions</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></div><div class="en-list">'''
        for day,group,period,path,name,headline,state in sorted(items,reverse=True):
            if channel not in ('briefs',group):continue
            body+=f'<a class="en-row" href="{path}" data-topic="{group} {period}"><time>{day}</time><strong><em>{name.split(" · ")[0]}</em>{headline}</strong><small>{state}</small></a>'
        body+='</div><p>These editions combine English sources with selected reports translated from Chinese. The <a href="../briefs.html">Chinese archive</a> includes additional coverage.</p>'
        if channel=="ai":body='<div class="quick"><a href="radar.html">Research watch →</a></div>'+topic_pages.links(True)+body
        yield channel+'.html',shell(channel+'.html',channel,title,desc,channel if channel!='briefs' else 'home',body)

def build(feeds,selected,papers,data,companion,originals=None):
    (BASE/'en/edition.js').write_text((BASE/'english.js').read_text())
    import pulse
    (BASE/'en/radar.html').write_text(shell('radar.html','ai','Research watch','Papers, open-source projects and weekly trends.','ai',pulse.desk(feeds,papers,True)))
    import subscriptions
    (BASE/'en/subscribe.html').write_text(shell('subscribe.html','briefs','Subscribe','Follow on WeChat, choose your topics or subscribe through RSS.','home',subscriptions.panel(True),scripts='<script src="../subscribe.js?v=wx1"></script>'))
    paths=['en/radar.html','en/subscribe.html']
    for stream in (lab_pages(feeds,papers),note_pages(data),briefs(selected,feeds,originals)):
        for path,content in stream:
            (BASE/'en'/path).write_text(content)
            paths.append('en/'+path)
    for slug,(_,names,subtitles,*_) in topic_pages.TOPICS.items():
        path='topic-'+slug+'.html'
        cover={'llm':'ai','multimodal':'research','aigc':'coast'}[slug]
        body=topic_pages.view(slug,selected[2],popular(feeds,papers),data,True)
        (BASE/'en'/path).write_text(shell(path,'ai',names[1],subtitles[1],cover,body))
        paths.append('en/'+path)
    (BASE/'en/index.html').write_text(homepage(feeds,selected,papers,companion,len(data)))
    return paths

# Pinned by edition and source. These summaries do not change the original archive.
EDITED={
 ('ai-daily-2026-12-23.html','https://www.ithome.com/1/046/558.htm'):(
 'Nvidia commits at least $70 billion to investments in 2026',
 'CNBC reports that Nvidia invested at least $70 billion this year, mainly in companies involved in the AI boom. It also provided financial guarantees for infrastructure projects. Guarantees are contingent obligations, so adding their face value to the investment total would overstate the cash already spent.'),
 ('ai-daily-2026-12-23.html','https://www.ithome.com/1/046/560.htm'):(
 'SenseTime releases SenseNova Decision 4B for multimodal decisions',
 'SenseTime reports expected calibration errors of 2.28% on text tasks and 2.64% on visual tasks. The figures describe how well confidence matches observed accuracy. To set a threshold for human review, a team would still need to examine errors around that threshold on its own workload.'),
 ('finance-daily-2026-12-23.html','https://www.chinanews.com.cn/cj/2026/12-22/10753179.shtml'):(
 'Maoming trade rises 56.3% as imports outpace exports',
 'Customs officials in Maoming, Guangdong, reported 23.15 billion yuan in goods trade over the first eleven months. Imports rose 74.4% to 17.44 billion yuan. Exports grew 18.7% to 5.71 billion yuan. The larger import base and its faster growth explain why the headline number looks so different from export growth.'),
 ('finance-daily-2026-12-23.html','https://www.chinanews.com.cn/cj/2026/12-22/10753123.shtml'):(
 'Hainan goods imports and duty-free purchases both rise',
 'Haikou Customs reported a 16.5% rise in goods imports in the first eleven months of 2026. Offshore duty-free spending rose 9.7%, while shopping visits grew 7.9%. The gap suggests a modest increase in spending per visit, assuming the two series cover the same transactions.')}

# Archived lead stories, matched by issue and source URL.
EDITED.update({
    ('ai-daily-2026-12-20.html', 'https://techcrunch.com/2026/12/19/faa-whistleblower-says-ai-rollout-is-leaving-air-traffic-controllers-confused-and-frustrated/'):
        ('US air traffic controller questions the pace of an AI rollout', 'An FAA controller told TechCrunch that a rushed introduction of the SMART tool left some colleagues confused. The account describes the experience of one team. The available excerpt contains no operational evaluation.'),
    ('ai-daily-2026-12-07.html', 'https://huggingface.co/blog/harness-adapters-for-all'):
        ('Adapters for different agent harnesses', 'Hugging Face describes an adapter approach to connecting agents to different runtime environments. The project documentation lists the environments it supports.'),
    ('ai-weekly-2026-12-20.html', 'https://www.ifanr.com/1702691'):
        ('Why Gemini Helium can cost less per task at the same token price', 'According to iFanr, Helium retains the per-token rates of Hydrogen. In the test cited, Helium reached a similar score at a lower reasoning setting. A fair cost comparison needs the number of input and output tokens used to complete the same task.'),
    ('finance-daily-2026-12-16.html', 'https://www.sec.gov/newsroom/press-releases/2026-133-sec-hosts-examinations-summit-cftc-finra-nfa'):
        ('SEC hosts an examinations summit', 'The SEC brought together the CFTC, FINRA and NFA to discuss coordination among regulators on examinations.'),
    ('finance-daily-2026-12-14.html', 'https://www.boj.or.jp/statistics/boj/other/mei/release/2026/mei261210.xlsx'):
        ('Bank of Japan details government bond holdings', 'The Bank of Japan published a spreadsheet breaking down its holdings of Japanese government bonds by issue.'),
    ('finance-daily-2026-12-11.html', 'https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261210a.htm'):
        ('US agencies finalize changes to bank capital rules', 'US regulators issued final rules updating the framework for determining banks’ regulatory capital requirements.'),
    ('finance-daily-2026-12-10.html', 'https://www.bankofengland.co.uk/news/2026/december/first-meeting-of-the-systemic-resilience-council'):
        ('Systemic Resilience Council holds its first meeting', 'Regulators and industry representatives met to discuss the capacity of the financial system to withstand shocks.'),
    ('finance-daily-2026-12-08.html', 'https://www.ecb.europa.eu//press/inter/date/2026/html/ecb.in261208~e1478da05e.en.html'):
        ('Interview with ECB chief economist Philip Lane', 'The European Central Bank published a transcript of Philip Lane’s interview with Le Monde.'),
    ('finance-daily-2026-12-07.html', 'https://www.boj.or.jp/finsys/intlact_fs/kisei/kis261207a.htm'):
        ('Basel Committee seeks feedback on technical amendments', 'The Bank of Japan shared the Basel Committee consultation on proposed technical changes to its standards.'),
    ('finance-daily-2026-12-05.html', 'https://www.ecb.europa.eu//press/key/date/2026/html/ecb.sp261204_1~02a5cfc894.en.pdf'):
        ('Economic governance in the euro area over the next decade', 'Philip Lane discusses how independent fiscal institutions fit into the governance framework for the euro area.'),
    ('finance-daily-2026-12-01.html', 'https://www.ecb.europa.eu//press/inter/date/2026/html/ecb.in261201~8bea2e3164.en.html'):
        ('ECB publishes an interview with Piero Cipollone', 'The ECB released the text of Executive Board member Piero Cipollone’s interview with The Banker.'),
    ('finance-daily-2026-11-24.html', 'https://www.boj.or.jp/finsys/intlact_fs/kisei/kis261124a.htm'):
        ('Basel Committee publishes a meeting summary', 'The Bank of Japan links to the meeting summary published by the Basel Committee on Banking Supervision.'),
    ('finance-daily-2026-11-18.html', 'https://www.boj.or.jp/intl_finance/meeting/group/gro261118a.htm'):
        ('Financial Stability Board releases a plenary meeting summary', 'The Bank of Japan posted a notice linking to the Financial Stability Board’s plenary meeting summary.'),
    ('finance-daily-2026-11-17.html', 'https://www.boj.or.jp/intl_finance/meeting/group/gro261117a.htm'):
        ('G20 roadmap for cross-border payments gets a progress report', 'The Financial Stability Board published its consolidated progress report for 2026 on the G20 roadmap to improve cross-border payments.'),
    ('finance-daily-2026-11-16.html', 'https://www.boj.or.jp/finsys/intlact_fs/kisei/kis261116a.htm'):
        ('Basel Committee consults on interest rate risk in the banking book', 'The consultation covers additional Pillar 2 guidance on interest rate risk in the banking book. The Bank of Japan links to the committee’s paper.'),
})
