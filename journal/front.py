"""Home page and shared editorial artwork."""
from html import escape as esc
from urllib.parse import quote
from collections import Counter
from datetime import date, timedelta
import re
from reports import PERIODS, story_image
from publishing import SECTIONS

GLYPHS={
    'calendar':'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m3 0h3m-9 3h3"/>',
    'search':'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    'saved':'<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z"/>',
    'rss':'<circle cx="5" cy="19" r="1"/><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/>',
    'system':'<circle cx="12" cy="12" r="9"/><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z"/>',
    'light':'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
    'dark':'<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>'
}
def icon(k):
    return f'<svg class="glyph-{k}" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{GLYPHS[k]}</svg>'

def controls(rss,en=False):
    switch='<a class="language" lang="zh-CN" hreflang="zh-CN" href="../index.html" aria-label="中文首页">中文</a>' if en else '<a class="language" lang="en" hreflang="en" href="en/" aria-label="English homepage">EN</a>'
    markup= f'''<div class="actions">
    <button id="find" aria-label="全站搜索" title="全站搜索">{icon('search')}</button>
    <button id="saved" aria-label="我的收藏" title="我的收藏">{icon('saved')}</button>
    <a aria-label="订阅中心" title="订阅中心" href="subscribe.html">{icon('rss')}</a>
    <button id="theme" aria-label="切换主题">{icon('system')}{icon('light')}{icon('dark')}</button>{switch}</div>'''
    if en:
        for zh,label in [('全站搜索','Search'),('我的收藏','Saved'),('订阅中心','Subscribe'),('切换主题','Change theme')]:
            markup=markup.replace(zh,label)
    return markup

def hero_tools():
    return f'''<button id="hero-search">{icon('search')}搜索论文、文章、简报…<kbd>⌘ K</kbd></button>'''

def atmosphere():
    lights=''.join(f'<i style="left:{46+j*19%53}%;top:{12+j*31%85}%;animation-delay:-{j*1.7}s;animation-duration:{9+j%7}s"></i>' for j in range(21))
    return f'<div class="lights" hidden aria-hidden="true">{lights}</div><button id="motion" aria-label="暂停动画">Ⅱ</button>'

def tabs(attr,opts):
    return '<div class="switches">'+''.join(f'<button data-{attr}="{key}" aria-pressed="{str(j==0).lower()}">{value}</button>' for j,(key,value) in enumerate(opts))+'</div>'

# Optional editorial translations, keyed by paper ID. Preserve the original title in the link.
READING_NOTES={
    '2612.29238':('WorldAtlas：生成的世界换个视角还一致吗？','这项评测把视频生成、三维生成和交互式世界模型放在一起，考察视角改变、时间推移和用户操作后，场景能否保持一致。'),
    '2612.27404':('COOK-E：机器人能和人一起做饭吗？','把机器人放进有人协作的厨房，同时考察操作、任务规划、沟通和响应时间。'),
    '2612.29072':('PEAR-Go：怎样降低机器人学习的成本？','只看任务成败，很难区分差一步成功和完全没有进展。论文探索如何用更细致的反馈提高训练效率。'),
    '2612.25636':('Apriel Agent：企业智能体的高效后训练','研究团队用自动生成的可验证任务训练企业智能体，并考察如何保留基础模型的通用能力。'),
    '2612.29132':('Recurva：怎样验证模型真的学会了自我改进？','模型在一次任务中表现得更好，是否意味着它也更擅长改进自己？这项研究用嵌套循环区分两种能力。'),
    '2612.25282':('RoVeRSI：从带有噪声的反馈中持续学习','让智能体根据历史反馈修改配置，再用后续任务检验改动是否有效。')
}

def popular(feeds,papers):
    personal={p['title'].casefold() for p in papers}
    identifiers={p.get('arxiv','') for p in papers}
    today=date.fromisoformat(feeds['checked'][:10])
    picks=[]
    for r in feeds['status'].get('HF Papers',{}).get('trending',[]):
        if not re.fullmatch(r'\d{4}\.\d{4,5}',r['id']):continue
        if r['id'] in identifiers or r['title'].casefold() in personal:continue
        if not today-timedelta(days=7)<=date.fromisoformat(r['date'])<=today:continue
        title,summary=READING_NOTES.get(r['id'],(r['title'],r['summary']))
        picks.append((r,'https://huggingface.co/papers/'+r['id'],title,summary))
    return picks

def featured_story(edition):
    # Keep title, excerpt, thumbnail and destination tied to one article.
    for j,row in enumerate(edition['rows']):
        photo=story_image(edition,row)
        if not photo or not edition['texts'][row[5]][1]:continue
        return j,photo
    return 0,None

def briefing_card(channel,period,issue,title,headline,*,en=False):
    # A cover represents a whole issue. Keep source figures with their stories.
    image=('../' if en else '')+'media/'+channel
    status=('Published' if en else '已出刊') if issue['closed'] else ('In progress' if en else '更新中')
    dates=issue['path'][-15:-5] if en else issue['span']
    return f'''<a class="feature {channel}" data-period-art="{period}" href="{esc(issue['path'])}">
    <img src="{image}-900.jpg" srcset="{image}-900.jpg 900w, {image}-1560.jpg 1560w"
         sizes="(max-width: 615px) 92vw, (max-width: 1276px) 46vw, 580px"
         width="900" height="300" loading="lazy" decoding="async" alt="">
    <div><small>{status} <time>{esc(dates)}</time></small>
    <h3>{esc(title)}</h3><p>{esc(headline)}</p></div></a>'''

def today_focus(books,feeds,picks):
    daily={i:b['daily'][0] for i,b in books.items() if b.get('daily')}
    if not daily:return ''
    stamp=feeds['checked']
    latest=max(e['span'] for e in daily.values())
    label='今日焦点' if latest==stamp[:10] else '最近焦点'
    def byline(channel,issue):
        day=issue['span']
        return SECTIONS[channel][1]+('' if day==stamp[:10] else '　/　'+esc(day[5:]))
    main=next(i for i,e in daily.items() if e['span']==latest)
    e=daily.pop(main)
    j,photo=featured_story(e)
    # A photo can break a tie near the top, never promote a low-priority item.
    if j>1:j,photo=0,None
    title,body=e['texts'][e['rows'][j][5]]
    img=f'<img alt="" src="{esc(photo["path"])}" decoding="async">' if photo else ''
    out=f'''<section id="today"><div class="bar"><h2>{label}</h2><time>{stamp} · 北京时间</time></div>
    <div class="leads"><a class="top-lead" href="{e['path']}#story-{j}">{img}<div>
    <small>{byline(main,e)}</small><h3>{esc(title)}</h3>
    <p>{esc(body.splitlines()[0][:165] if body else e['overview'][:165])}</p><b>阅读全文 →</b></div></a><div class="side-leads">'''
    for i,e in daily.items():
        title=e['texts'][e['rows'][0][5]][0]
        out+=f'<a href="{e["path"]}#story-0"><small>{byline(i,e)}</small><h3>{esc(title)}</h3></a>'
    if picks:
        paper,url,title,_=picks[0]
        out+=f'<a href="{url}" target="_blank" rel="noopener noreferrer"><small>热门论文　/　{paper["votes"]} 票</small><h3>{esc(title)}</h3></a>'
    return out+'</div></div></section>'

def front(books,papers,posts,feeds):
    picks=popular(feeds,papers)
    stats=[('archive.html',len(posts),'历史笔记')]
    for i in (2,3):
        slug,name=SECTIONS[i]
        count=sum(e['closed'] for editions in books[i].values() for e in editions)
        stats.append((slug+'.html',count,'AI 简报' if i==2 else '金融简报'))
    stats.append(('cinema.html#szd-calendar',sum(map(len,feeds['schedule'][0])),'本周放送'))
    totals='<div class="totals">'+''.join(f'<a href="{url}"><b>{value}</b>{name}</a>' for url,value,name in stats)+'</div>'
    periods=[(p,l) for p,l in PERIODS.items() if any(p in b for b in books.values())]
    out=today_focus(books,feeds,picks)
    out+=f'''<section id="briefs"><div class="bar brief-head"><h2>前沿简报</h2>{tabs('period',periods)}
    <a class="archive-link" href="briefs.html?period={periods[0][0]}">{icon('calendar')}历史简报</a></div>'''
    for n,(p,label) in enumerate(periods):
        out+=f'<div class="pair" data-pair="{p}" {"hidden" if n else ""}>'
        for i,book in books.items():
            if p not in book:continue
            e=book[p][0]
            slug,name=SECTIONS[i]
            j,_=featured_story(e)
            headline=e["texts"][e["rows"][j][5]][0]
            out+=briefing_card(slug,p,e,f'{name} · {label}',headline)
        out+='</div>'
    out+=f'''<div class="bar stamp"><a href="subscribe.html">按栏目订阅简报 →</a></div></section>'''
    out+=totals
    out+='''<section class="read-rank" id="most-read"><div class="bar news"><h2>热门阅读</h2>
    <div class="rank-switch" aria-label="榜单时段" role="group"><button data-window="24h" aria-pressed="false">24 小时</button>
    <button data-window="7d" aria-pressed="true">7 天</button><button data-window="30d" aria-pressed="false">30 天</button></div></div>
    <div class="rank-rows" aria-live="polite"></div><small class="rank-status">按有效阅读排序，过滤短暂停留和重复访问。</small></section>'''
    out+=f'''<section id="originals"><div class="bar news"><h2>最新原创</h2><a href="notes.html">全部文章与笔记 →</a></div>
    <div id="latest-notes"><a href="archive.html">浏览 {len(posts)} 篇历史技术笔记 →</a></div></section>'''
    out+='<div class="discover"><section><div class="bar news"><h2>阅读精选</h2>'+tabs('mode',[('pick','推荐'),('recent','最新'),('random','随机')])+'</div>'
    entries=[]
    pictures=feeds.get('pictures',{})
    for i,book in books.items():
        for p,editions in book.items():
            for n,e in enumerate(editions[:5]):
                slug,name=SECTIONS[i]
                j,photo=featured_story(e)
                if p=='daily' and n==0 and len(e['rows'])>1:
                    j=1 if not j else 0
                    photo=story_image(e,e['rows'][j])
                title,excerpt=e['texts'][e['rows'][j][5]]
                target=e['path']+(f'#story-{j}' if j else '')
                entries.append((target,photo,name+' · '+PERIODS[p],min(e['stamp'][:10],feeds['checked'][:10]),title,excerpt,n==0 and p=='daily'))
    # Reserve the next three for the research shelf, including in shuffle mode.
    for j,(paper,url,title,summary) in enumerate(picks[4:9]):
        entries.append((url,pictures.get(url),f"热门论文 · ↑ {paper['votes']} 票",paper['date'],title,summary,j==0))
    for j,(path,title,tags) in enumerate(posts[:4]):
        entries.append((quote(path)+'index.html',None,'技术笔记',path[:10].replace('/','-'),title,' · '.join(tags),j==0))
    for j,r in enumerate(feeds['news'][4][:5]):
        entries.append((r[5],pictures.get(r[5]),'放映室 · '+r[1],r[3][:10],r[2],r[4],j==0))
    out+='<div id="reading">'
    seen=set()
    for url,img,topic,stamp,title,summary,pick in sorted(entries,key=lambda r:r[3],reverse=True):
        if title in seen and not pick:continue
        seen.add(title)
        thumbnail=f'<img src="{img["path"]}" decoding="async" alt="" loading="lazy">' if img else ''
        out+=f'''<a class="story" href="{esc(url)}" data-pick="{int(pick)}" {"" if pick else "hidden"}>
        {thumbnail}<div><small>{esc(topic)}　·　{stamp}</small>
        <h3>{esc(title)}</h3><p>{esc(summary)}</p></div></a>'''
    out+='</div><button id="shuffle" hidden>再换一组 ↻</button></section><aside>'
    out+='<div class="bar news"><h2>技术标签</h2><a href="archive.html?view=map">知识地图 →</a></div><div class="keywords">'
    counts=Counter(tag for _,_,tags in posts for tag in tags if tag not in ('Programing','OJ'))
    for tag,count in counts.most_common(8):
        out+=f'<button data-tag="{esc(tag)}">{esc(tag)} <small>{count}</small></button>'
    out+='</div><div class="bar news"><h2>新番放送</h2><a href="cinema.html#szd-calendar">周历 →</a></div>'
    day=feeds['checked'][:10]
    shows=feeds['schedule'][0][date.fromisoformat(day).weekday()]
    out+=f'<p class="muted">{day} · 日本常规排期</p>'
    for time,title,_,links in shows[:4]:
        url=next((u for name,u in links if name=='番组计划'),links[0][1])
        out+=f'<a class="episode" href="{esc(url)}" target="_blank" rel="noopener noreferrer" ><time>{esc(time)}</time>{esc(title)}</a>'
    out+='</aside></div><section id="hot-papers"><div class="bar news"><h2>热门研究</h2><a href="https://huggingface.co/papers" target="_blank" rel="noopener noreferrer">更多新论文 ↗</a></div>'
    if not picks:
        return out+'<p class="muted">暂无近七天的论文投票数据，可前往 Hugging Face 查看新论文。</p></section>'
    stamp=feeds['status']['HF Papers']['time']
    out+=f'<p class="muted">从近七天发表的新论文中，按 Hugging Face 社区投票选取。数据截至 {stamp}（北京时间）。</p><div class="study">'
    for paper,url,title,summary in (picks[1:4] or picks[:1]):
        out+=f'''<a href="{url}" target="_blank" rel="noopener noreferrer" title="{esc(paper['title'])}">
        <small>↑ {paper['votes']} 票　/　{paper['date']}</small><h3>{esc(title)} ↗</h3><p>{esc(summary)}</p></a>'''
    return out+'</div></section>'
