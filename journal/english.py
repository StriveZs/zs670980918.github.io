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
        'Follow AI research, market developments and new papers. Explore the original sources, open research tools and browse the Chinese briefing archive.',lang='en')
    nav='<a href="./" aria-current="page">Home</a>'
    for slug,title in [('ai','AI'),('finance','Finance'),('briefs','Archive'),('research','Research'),
                       ('notes','Notes'),('lab','Lab'),('cinema','Screen')]:
        if slug=='research':
            nav+=f'<a class="academic-link" href="{RESEARCH}" target="_blank" rel="noopener">Research ↗</a>'
        else:
            nav+=f'<a href="../{slug}.html" title="{title} · In Chinese" hreflang="zh-CN">{title}</a>'
    guide=companion.split('<div id="lumi-menu"')[0].replace('打开星野的阅读向导','Open Lumi’s reading guide')
    guide+='''<div id="lumi-menu" hidden><b>Lumi’s picks</b><button id="lumi-close" aria-label="Close guide">×</button>
    <a href="#papers">Trending papers ↓</a><a href="#briefs">Briefings ↓</a>
    <a id="lucky" href="../archive.html">Notes in Chinese →</a><button id="lumi-hide">Hide Lumi</button></div></div>'''
    stamp=esc(feeds['checked'])
    out=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><script src="../theme.js?v=3"></script>{meta}{ALTERNATES}
<link rel="alternate" type="application/rss+xml" href="../reports.xml"><link rel="icon" href="../mark.svg">
<link rel="stylesheet" href="../style.css?v=20261223p1"></head><body>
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
<div class="quick"><a href="#today">Spotlight ↓</a><a href="#briefs">Briefings ↓</a><a href="#papers">Papers ↓</a><a href="#reading">Reading list ↓</a></div>'''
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
        <a class="archive-link" href="../briefs.html?period={periods[0][0]}">{icon('calendar')}Archive</a></div>'''
        for n,(key,label) in enumerate(periods):
            out+=f'<div class="pair" data-pair="{key}" {"hidden" if n else ""}>'
            for g,book in books.items():
                if not book.get(key):continue
                issue=book[key][0]
                channel='ai' if g==2 else 'finance'
                start=issue['path'][-15:-5]
                topics='Models, research and applications' if g==2 else 'Markets, policy and company news'
                out+=f'''<a class="feature {channel}" data-period-art="{key}" href="../{issue['path']}" hreflang="zh-CN">
                <img alt="" src="../media/{channel}-900.jpg" loading="lazy"><div><small>{start}　 /　 In Chinese</small>
                <h3>{CHANNEL[g]} {label}</h3><p>{topics} · {len(issue['rows'])} stories</p></div><span>↗</span></a>'''
            out+='</div>'
        out+='</section>'
    out+='<div class="discover"><section><div class="bar news"><h2>Reading list</h2></div><div id="reading">'
    for group,rows in streams.items():
        out+=''.join(story(group,r,'story') for r in rows[:2])
    out+='</div></section><aside id="papers"><div class="bar news"><h2>Trending papers</h2></div>'
    picks=popular(feeds,papers)
    for p,url,_,_ in picks[:4]:
        out+=f'''<a class="story" href="{esc(url)}" target="_blank" rel="noopener noreferrer"><div>
        <small>Hugging Face · {p['votes']} votes</small><h3>{esc(p['title'])}</h3><p>{excerpt(p['summary'])}</p></div></a>'''
    if not picks:out+='<a href="https://huggingface.co/papers">Explore new papers ↗</a>'
    out+=f'''<div class="bar news"><h2>On this site</h2></div>
    <p>English headlines link to the original sources. The journal, tools and full briefings are in Chinese.</p>
    <a href="../notes.html">Field notes and {count} archived posts →</a></aside></div></main>
    <footer><div class="footer-line"><div>© StriveZs · Field Notes　<a href="../reports.xml">RSS (Chinese)</a></div>
    <div class="friend-links"><a href="../friends.html">Blogroll</a><a href="../index.html#visitors">Visitor map</a>{ICP}</div></div></footer>
    </div><script src="../site.js?v=20261223p1"></script><script src="../visits.js?v=20261222"></script></body></html>'''
    return out
