"""Research desk, using compact daily snapshots in the existing feed cache."""
from datetime import datetime,timedelta
from html import escape as esc
import re
from front import popular
from publishing import validate
from radar import split_projects

TOPICS=[
 ('vision','视觉与 3D','Vision & 3D',r'vision|visual|3d|geometry|point cloud|reconstruction|video|image|图像|三维'),
 ('multi','多模态','Multimodal',r'multimodal|multi-modal|vision.language|\bvlm|多模态'),
 ('gen','生成式 AI','Generative AI',r'generat|diffusion|synthesis|生成'),
 ('agent','智能体','Agents',r'agent|tool.use|智能体'),
 ('llm','大语言模型','Language models',r'\bllm|language model|transformer|大模型|gpt')]

def refresh(state,now):
    snap=state.setdefault('research_days',{})
    today=now.date()
    for dt in list(snap):
        if not str(today-timedelta(days=6))<=dt<=str(today):del snap[dt]
    current=snap.setdefault(str(today),{})
    status=state.get('status',{}).get('HF Papers',{})
    if status.get('ok') and status.get('time','')[:10]==str(today):
        for p,*_ in popular(state,[])[:12]:
            current[p['id']]=[p['title'],p['votes'],p['date']]
        snap[str(today)]=dict(sorted(current.items(),key=lambda x:-x[1][1])[:24])

def desk(state,papers,en=False):
    tr=lambda zh,english:english if en else zh
    stamp=state['checked'][:10]
    boards=state.get('boards',{})
    history=state.get('research_days',{})
    week={}
    blocked={p.get('arxiv') for p in papers}
    blocked_titles={p['title'].casefold() for p in papers}
    for dt,rows in sorted(history.items()):
        if not str(datetime.fromisoformat(stamp).date()-timedelta(days=6))<=dt<=stamp:continue
        for pid,(title,votes,pub) in rows.items():
            if pid in blocked or title.casefold() in blocked_titles:continue
            week.setdefault(pid,[]).append((title,votes,pub))
    def card(title,href,source,metric,dt,extra='',abstract=''):
        tags=[k for k,_,_,pat in TOPICS if re.search(pat,title+' '+abstract,re.I)]
        save=tr('收藏','Save')
        return f'''<article data-source="{esc(source)}" data-day="{esc(dt)}" data-fields="{' '.join(tags)}">
        <div><small>{esc(source)}　 /　{esc(dt)}</small><a href="{esc(validate(href))}" target="_blank" rel="noopener noreferrer"><strong>{esc(title)}</strong> ↗</a>
        {'<p>'+esc(abstract)+'</p>' if abstract else ''}</div><div><b>{esc(metric)}</b>{extra}<button class="save-news" data-url="{esc(href)}">{save}</button></div></article>'''
    def paper(pid,title,votes,dt,extra='',desc=''):
        link=f'<a href="https://huggingface.co/papers/{esc(pid)}" target="_blank" rel="noopener noreferrer">{tr("讨论","Discussion")} ↗</a>'
        return card(title,'https://arxiv.org/abs/'+pid,'arXiv',str(votes)+tr(' 票',' votes')+extra,dt,link,desc)
    picks=popular(state,papers)
    day=[paper(p['id'],p['title'] if en else title,p['votes'],p['date'],'',p['summary'] if en else desc) for p,_,title,desc in picks[:8]]
    weekly=[]
    for pid,rows in sorted(week.items(),key=lambda a:(-len(a[1]),-a[1][-1][1],a[0]))[:12]:
        title,votes,dt=rows[-1]
        delta=f' · {votes-rows[0][1]:+d}' if len(rows)>1 else ''
        weekly.append(paper(pid,title,votes,dt,' · '+str(len(rows))+tr(' 天上榜',' days listed')+delta))
    def repos(key):
        b=boards.get(key,{})
        return [card(name,'https://github.com/'+name,'GitHub · '+(lang or 'Code'),f'+{stars:,} ★',b['at'][:10],abstract=desc if not en or desc.isascii() else '') for name,desc,lang,stars in split_projects(b)[:10]]
    # Reuse the three existing sources and honour the site's source switches.
    seen=set(week)|{p['id'] for p,*_ in picks}|blocked
    new=[]
    for _,source,title,dt,_,url in state['news'][2]:
        if not source.startswith('arXiv ') or title.casefold() in blocked_titles:continue
        match=re.fullmatch(r'https://arxiv.org/abs/(\d{4}\.\d{4,5})(?:v\d+)?',url)
        if not match or match[1] in seen or not str(datetime.fromisoformat(stamp).date()-timedelta(days=14))<=dt[:10]<=stamp:continue
        seen.add(match[1])
        new.append(card(title,url,source,tr('原文','Paper'),dt[:10]))
        if len(new)>=6:break
    options=''.join(f'<option value="{k}">{eng if en else zh}</option>' for k,zh,eng,_ in TOPICS)
    out=f'''<section id="pulse"><div class="bar"><h2>{tr("研究速递","Research watch")}</h2>
    <select aria-label="{tr("研究方向","Research topic")}" id="pulse-topic"><option value="">{tr("全部方向","All topics")}</option>{options}</select></div>
    <div class="pulse-tabs"><button data-range="day" aria-pressed="true">{tr("每日精选","Daily picks")}</button><button data-range="week" aria-pressed="false">{tr("七日趋势","Weekly trends")}</button></div>'''
    for key,cards in [('day',day),('week',weekly)]:
        count=len([v for v in history.values() if v])
        if key=='week':
            note=tr(f'近 7 天有 {count} 天快照，按上榜天数、最近票数排序。差值为首次至最近一次观测的票数变化。项目展示 GitHub 本周新增星标。',
                    f'{count} daily snapshots in the last week. Ordered by days listed, then latest votes. Change spans first to last observation. GitHub shows weekly star gains.')
        else:
            when=state.get('status',{}).get('HF Papers',{}).get('time','—')
            note=tr(f'近七天论文按 Hugging Face 投票排序，快照时间 {when}。项目按 GitHub 当日新增星标排序。',f'Recent papers by Hugging Face votes as of {when} (UTC+8). Projects by daily GitHub star gains.')
        note+=tr('　GitHub 快照 ',' GitHub snapshot ')+boards.get(key,{}).get('at','—')
        out+=f'<div data-pulse="{key}" {"" if key=="day" else "hidden"}><p class="muted">{esc(note)}</p>'
        blocks=[(tr('热门论文','Papers'),cards),(tr('开源项目','Open source'),repos(key))]
        if key=='day' and new:blocks.append((tr('arXiv 选读 · 近两周','From arXiv · last two weeks'),new))
        for heading,items in blocks:
            out+=f'<div class="pulse-group"><h3>{esc(heading)}</h3>'+''.join(items)+f'<p class="muted" {"" if not items else "hidden"}>{tr("暂无匹配内容","No matches yet")}</p></div>'
        out+='</div>'
    return out+'</section>'
