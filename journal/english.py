"""The English edition uses original English headlines. No translation API."""
from html import escape as esc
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
<link rel="stylesheet" href="../style.css?v=p2"></head><body>
<div id="szd" class="index english" data-lang="en">
<a class="skip" href="#main">Skip to content</a><header>
<a class="brand" href="./"><img width="36" height="36" alt="" src="../mark.svg">StriveZs · Field Notes</a>
<button id="menu-toggle" aria-controls="navigation" aria-label="Sections" aria-expanded="false">☰</button>
<nav id="navigation" aria-label="Sections">{nav}</nav>{controls('../reports.xml',True)}</header>
<dialog id="finder" aria-label="Search"><div class="bar"><input id="query" type="search" aria-label="Search all editions" placeholder="Search papers, notes and news"><button id="quit">Close</button></div><div id="scope"></div><div id="matches" aria-live="polite"></div></dialog>
<main id="main" tabindex="-1"><div class="cover"><img src="../media/home-900.jpg" srcset="../media/home-900.jpg 900w, ../media/home-1560.jpg 1560w" sizes="(max-width:700px) 760px,1100px" width="1560" height="520" fetchpriority="high" alt="">
<div class="caption"><span>STRIVEZS　 /　 FIELD NOTES</span><h1>What’s next in AI?</h1>
<p>Which ideas are still on paper, and which ones have changed how we live?</p>
<button id="hero-search">{icon('search')}Search papers and news<kbd>⌘ K</kbd></button></div>
{guide}{atmosphere().replace('暂停动画','Pause animation')}</div>
<div class="season-panel"><button id="restore" hidden>Show Lumi</button><select id="season" aria-label="Cover season"><option value="">Seasonal</option><option value="spring">Cherry blossoms</option><option value="summer">Fireflies</option><option value="autumn">Autumn leaves</option><option value="winter">Snow</option></select></div>
<div class="quick"><a href="#today">Spotlight ↓</a><a href="#briefs">Briefings ↓</a><a href="#papers">Papers ↓</a><a href="#reading">More news ↓</a></div>'''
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
                topics='Models, research and applications' if g==2 else 'Markets, policy and company news'
                out+=f'''<a class="feature {channel}" data-period-art="{key}" href="{issue['path']}">
                <img alt="" src="../media/{channel}-900.jpg" loading="lazy"><div><small>{start}　 /　 {"Published" if issue["closed"] else "In progress"}</small>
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
    <footer><div class="footer-line"><div>© StriveZs · Field Notes　<a href="../reports.xml">RSS (Chinese)</a></div>
    <div class="friend-links"><a href="../friends.html">Blogroll</a><a href="../index.html#visitors">Visitor map</a>{ICP}</div></div></footer>
    </div><script src="../site.js?v=p2"></script><script src="../visits.js?v=20261222"></script></body></html>'''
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

def shell(path,active,title,desc,cover,body,original='',scripts='',article=False):
    original=original or path
    meta=metadata('en/'+path,title,desc,cover,article,lang='en')
    links=alternatives(original,path)
    controls_html=controls('../reports.xml',True).replace('../index.html','../'+original).replace('中文首页','中文原文')
    art=f'<img src="../media/{cover}-900.jpg" srcset="../media/{cover}-900.jpg 900w, ../media/{cover}-1560.jpg 1560w" width="1560" height="520" alt="">' if cover else ''
    label={'ai':'Intelligence','finance':'Markets','lab':'Tools','notes':'Field notes','briefs':'Archive'}[active]
    banner=f'<div class="cover">{art}<div class="caption"><span>STRIVEZS　 /　 {label.upper()}</span><h1>{esc(title)}</h1><p>{esc(desc)}</p></div></div>'
    detail=' lab-detail' if path.startswith('lab-') else ''
    if path.startswith('note-'):
        banner=f'<div class="essay-head"><a href="notes.html">← Field notes</a><h1>{esc(title)}</h1><p>{esc(desc)}</p></div>'
    latex='<link rel="stylesheet" href="../katex/katex.min.css">' if path=='lab-latex.html' else ''
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><script src="../theme.js?v=3"></script>{meta}{links}
<link rel="icon" href="../mark.svg"><link rel="stylesheet" href="../style.css?v=p2"><link rel="stylesheet" href="../reader/reader.css">{latex}</head>
<body><div id="szd" class="{active}{detail} english journal-en" data-lang="en">
<a class="skip" href="#main">Skip to content</a><header><a class="brand" href="index.html"><img width="36" height="36" alt="" src="../mark.svg">StriveZs · Field Notes</a>
<button id="menu-toggle" aria-controls="navigation" aria-label="Sections" aria-expanded="false">☰</button>
<nav id="navigation" aria-label="Sections">{navigation(active)}</nav>{controls_html}</header>
<dialog id="finder" aria-label="Search"><div class="bar"><input id="query" type="search" aria-label="Search" placeholder="Search this site"><button id="quit">Close</button></div><div id="scope"></div><div id="matches" aria-live="polite"></div></dialog>
<main id="main" tabindex="-1">{banner}{body}</main>
<footer><div class="footer-line"><div>© StriveZs · Field Notes　 <a href="../reports.xml">RSS (Chinese)</a></div>
<div class="friend-links"><a href="briefs.html">Archive</a><a href="../{original}" hreflang="zh-CN">中文</a>{ICP}</div></div></footer>
</div><script src="../site.js?v=p2"></script>{scripts}<script src="edition.js?v=p2"></script><script src="../visits.js?v=20261222"></script></body></html>'''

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
    # Freeze the selection to each issue, including its original article URLs.
    out={}
    for g,book in books.items():
        out[g]={}
        for period,entries in book.items():
            selected=[]
            for issue in entries:
                start,end=bounds(date.fromisoformat(issue['path'][-15:-5]),period)
                rows=[]
                for kind,source,title,stamp,raw,url in issue['rows']:
                    headline,body=issue['texts'][url]
                    headline=next((t for t in (title,headline) if english(t)),None)
                    if not headline:continue
                    copy=next((p for text in (body,raw) for p in text.splitlines() if english(p) and p!=headline),'')
                    rows.append((source,headline,stamp,copy,url))
                if not rows and not issue['closed']:
                    rows=[(src,t,dt,text if english(text) else '',url) for _,src,t,dt,text,url in feeds['news'][g]
                          if english(t) and start<=edition_day(dt)<=end][:8]
                if rows:selected.append({**issue,'rows':rows})
            if selected:out[g][period]=selected
    return out

def briefs(books,feeds):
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
                toc=''
                if not any(row[3] for row in rows):
                    body+='<p class="muted">Headline roundup · Only headlines are available in this English edition. Open a headline’s source for the full report.</p>'
                for j,(source,headline,dt,copy,url) in enumerate(rows):
                    src=source if english(source) else urlsplit(url).hostname
                    pic=feeds['pictures'].get(url,{}).get('path')
                    image=f'<img alt="" loading="lazy" src="../{esc(pic)}">' if pic else ''
                    paragraph=f'<p>{esc(copy)}</p>' if copy else ''
                    body+=f'''<article id="story-{j}" data-day="{dt[:10]}" data-source="{esc(src)}"><small>{esc(src)}　 /　{esc(dt)}</small>
                    <h2><strong>{esc(headline)}</strong></h2>{image}{paragraph}<div class="en-links"><a href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer">Read original ↗</a><button class="save-news" data-url="{esc(url)}">Save</button></div></article>'''
                    toc+=f'<a href="#story-{j}">{j+1:02}　{esc(src)}</a>'
                body+=f'</div><aside><b>In this issue</b>{toc}<a href="../{path}">Full Chinese edition ↗</a></aside></div><div class="bar en-ends">{links}</div></div>'
                yield path,shell(path,channel,label,f'{issue["span"]} · {state} · {len(rows)} English source{"s" if len(rows)!=1 else ""}',channel,body,article=True)
    for channel,title,desc in [('briefs','Briefing archive','Browse English-language coverage by topic and time period.'),('ai','Artificial intelligence','Research, model releases and applications.'),('finance','Finance','Central banks, markets and corporate announcements.')]:
        options='<select aria-label="Channel" id="en-channel"><option value="">All channels</option><option value="ai">AI</option><option value="finance">Finance</option></select>' if channel=='briefs' else ''
        body=f'''<div class="en-filter"><input type="search" aria-label="Filter briefings" placeholder="Headline or date">{options}<select id="en-period" aria-label="Period"><option value="">All editions</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></div><div class="en-list">'''
        for day,group,period,path,name,headline,state in sorted(items,reverse=True):
            if channel not in ('briefs',group):continue
            body+=f'<a class="en-row" href="{path}" data-topic="{group} {period}"><time>{day}</time><strong><em>{name.split(" · ")[0]}</em>{headline}</strong><small>{state}</small></a>'
        body+='</div><p>These editions feature English sources. The <a href="../briefs.html">Chinese archive</a> includes additional coverage.</p>'
        yield channel+'.html',shell(channel+'.html',channel,title,desc,channel if channel!='briefs' else 'home',body)

def build(feeds,selected,papers,data,companion):
    (BASE/'en/edition.js').write_text((BASE/'english.js').read_text())
    paths=[]
    for stream in (lab_pages(feeds,papers),note_pages(data),briefs(selected,feeds)):
        for path,content in stream:
            (BASE/'en'/path).write_text(content)
            paths.append('en/'+path)
    (BASE/'en/index.html').write_text(homepage(feeds,selected,papers,companion,len(data)))
    return paths
