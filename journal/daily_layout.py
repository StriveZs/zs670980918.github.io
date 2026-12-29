"""One continuous numbered AI issue with secondary sources visibly distinguished."""
from html import escape as esc
import hexi
from article_photos import illustration

def layout(e):
    sections={name:[] for name in hexi.GROUPS}
    for j,row in enumerate(e['rows']):
        name=e.get('groups',{}).get(row[5],hexi.category(row))
        sections[name].append(j)
    for n,s in enumerate(e.get('signals',[]),len(e['rows'])):
        sections[s['section']].append(n)
    return {name:group for name,group in sections.items() if group}

def signal(e,j,photos,lines):
    s=e['signals'][j-len(e['rows'])]
    url=s['url']
    title=esc(s['title'])
    question=esc(s.get('question',''))
    lines.append(f'### {title}（二手线索，待核实）')
    if question:lines.append(question)
    graphic=''
    if url in photos:
        graphic,md=illustration(photos[url],s['title'],'二手线索',url)
        lines.append(md)
    lines.append(f"查看引用 · <{url}>")
    return f"""<article class="short-lead" id="lead-{j}">
    <h4><strong>{title}</strong><small>待核实</small></h4>
    {f'<p>{question}</p>' if question else ''}{graphic}
    <div class="byline"><span>二手线索 · {s['day']}</span>
    <a href="{esc(url)}" rel="noopener noreferrer" target="_blank">查看引用 ↗</a></div></article>"""

def digest(e,sections,photos):
    rows=e['rows']
    signals=e.get('signals',[])
    story_urls={r[5]:'story-'+str(j) for j,r in enumerate(rows)}
    story_urls.update({s['url']:'lead-'+str(j) for j,s in enumerate(signals,len(rows))})
    gallery=''
    for url,p in list(photos.items())[:4]:
        caption=esc(p.get('alt') or e['texts'][url][0])
        gallery+=f'<a href="#{story_urls[url]}"><img src="{p["path"]}" alt="{caption}" width="{p["width"]}" height="{p["height"]}"><span>{caption}</span></a>'
    if gallery:gallery=f'<div class="day-photos">{gallery}</div>'
    # The index uses a representative confirmed story from each beat.
    leads=[group[0] for group in sections.values() if group[0]<len(rows)]
    leads+= [n for n in range(len(rows)) if n not in leads]
    summary=''
    for j in leads[:5]:
        title=esc(e['texts'][rows[j][5]][0])
        summary+=f'<li><a href="#story-{j}">{title}</a></li>'
    stats=f'{len(rows)} 条报道'
    if signals:stats+=f'　{len(signals)} 条待核实线索'
    if photos:stats+=f'　{len(photos)} 张配图'
    return f"""<section class="day-index"><div><b>今日摘要</b><small>{stats}</small></div>
    <ol>{summary}</ol>{gallery}</section>"""
