"""Bounded public rankings. Store only summaries and link back to each provider."""
from datetime import datetime,timedelta
from html import escape as esc,unescape
import json,re
from concurrent.futures import ThreadPoolExecutor
from front import popular,tabs
from publishing import validate,ZONE

URLS={
 'day':'https://github.com/trending?since=daily',
 'week':'https://github.com/trending?since=weekly',
 'models':'https://huggingface.co/api/models?sort=trendingScore&limit=40&full=true'}

def parse(key,data):
    out=[]
    if key in ('day','week'):
        for part in re.findall(r'<article\b[^>]*>(.*?)</article>',data.decode(),re.S):
            name=re.search(r'<h2\b[^>]*>\s*<a\b[^>]*\bhref="/([\w.-]+/[\w.-]+)"',part)
            delta=re.search(r'([\d,]+) stars? '+('today' if key=='day' else 'this week'),part)
            if not name or not delta:continue
            desc=re.search(r'<p\b[^>]*>(.*?)</p>',part,re.S)
            text=' '.join(unescape(re.sub('<[^>]+>',' ',desc[1])).split()) if desc else ''
            lang=re.search('itemprop="programmingLanguage">([^<]+)',part)
            out.append([name[1],text[:220],lang[1] if lang else '',int(delta[1].replace(',',''))])
    elif key=='models':
        for m in json.loads(data):
            if m.get('private') or not re.fullmatch(r'[\w.-]+/[\w.-]+',m['id']):continue
            dt=datetime.fromisoformat(m['createdAt'].replace('Z','+00:00')).astimezone(ZONE)
            out.append([m['id'],dt.date().isoformat(),m.get('pipeline_tag') or '其他',int(m.get('downloads',0))])
    if not out:raise ValueError('no valid rows')
    return out[:40]

def refresh_boards(state,now,download,proxy,force):
    boards=state.setdefault('boards',{})
    boards.pop('projects',None)
    def get(k):
        old=boards.get(k,{})
        if not force and old.get('ok') and now-datetime.fromisoformat(old['at']).replace(tzinfo=ZONE)<timedelta(hours=2):return
        try:
            data,_=download(URLS[k],proxy,None)
            boards[k]=dict(at=now.strftime('%Y-%m-%d %H:%M'),rows=parse(k,data),ok=True)
        except Exception:
            if old:old['ok']=False
            print('榜单暂不可用',k)
    with ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(get,URLS))

def stamp(board):
    return ('采集于 ' if board.get('ok') else '最近成功采集于 ')+board['at']+' · 北京时间' if board.get('at') else '暂无可用数据'

def render(state,papers):
    boards=state.get('boards',{})
    groups={'papers':('热门论文',state['status'].get('HF Papers',{}).get('time','')+' · 近七天新论文，按社区投票排序',[])}
    for paper,url,title,desc in popular(state,papers):
        groups['papers'][2].append((title,url,desc,paper['date'],str(paper['votes'])+' 票'))
    for k,label in [('day','GitHub 日榜'),('week','GitHub 周榜'),('models','模型上新')]:
        board=boards.get(k,{})
        rows=[]
        note=stamp(board)
        if k=='models':
            note+=' · Hugging Face 趋势前 40 中的模型，按仓库创建日期排列。创建日期可能早于正式发布。'
            for name,dt,task,downloads in sorted(board.get('rows',[]),key=lambda x:x[1],reverse=True):
                rows.append((name,'https://huggingface.co/'+name,task,dt,f'{downloads:,} 次下载'))
        else:
            note+=' · GitHub Trending 全站原序，显示期间新增星标'
            for name,desc,lang,stars in board.get('rows',[]):
                rows.append((name,'https://github.com/'+name,desc,lang,f'＋{stars:,} ★'))
        groups[k]=(label,note,rows)
    groups['news']=('发布动态','厂商博客与开源项目发布记录',[(r[2],r[5],r[4],r[3][:10],r[1]) for r in state['news'][2] if r[0] in ('模型','开源') or r[1]=='OpenAI'][:45])
    out='<div class="bar board-tools" id="board-search">'+tabs('board',[(k,g[0]) for k,g in groups.items()])+'''<input type="search" id="board-filter" aria-label="搜索当前榜单" placeholder="过滤标题、语言、机构…"></div><p id="board-empty" hidden>暂无匹配内容</p>'''
    for k,(title,note,rows) in groups.items():
        out+=f'<section class="board" id="{k}" {"hidden" if k!="papers" else ""}><p class="muted">{esc(note)}</p>'
        for j,(name,url,desc,meta,value) in enumerate(rows,1):
            out+=f'''<article data-source="{esc(title)}" data-day="{esc(meta)}"><b>{j:02}</b><div>
            <a target="_blank" rel="noopener noreferrer" href="{esc(validate(url))}"><strong>{esc(name)}</strong> ↗</a>
            <p>{esc(desc)}</p><small>{esc(meta)}</small></div>
            <div><em>{esc(value)}</em><button class="save-news" data-url="{esc(url)}">收藏</button></div></article>'''
        out+='</section>'
    return leaderboard(state,papers)+out

AI_RE=re.compile(r'\b(?:AI|AGI|LLMs?|RAG|Diffusion|GPT\w*|MCP|transformers?|embedding[s]?|agents?|agentic|inference|neural|vision|multimodal|PyTorch|Claude|Gemini|robotics|deep learning|machine learning|language models?|generative|vllm|codex)\b|大模型|智能体|人工智能|深度学习|多模态',re.I)

def split_projects(board):
    projects=[]
    for name,desc,lang,stars in board.get('rows',[]):
        desc=' '.join(desc.split())
        desc=re.sub(r'^(?:Sponsor )?Star +'+re.escape(name.replace('/',' / '))+r'\s*','',desc)
        if AI_RE.search(name+' '+desc):projects.append((name,desc,lang,stars))
    return sorted(projects,key=lambda item:-item[3])

def track(state,now):
    """Compare with the last captured list from the preceding calendar day only."""
    history=state.setdefault('rank_history',{})
    boards=state.get('boards',{})
    today=now.date()
    for day in list(history):
        if day not in (str(today),str(today-timedelta(days=1))):del history[day]
    lists=history.setdefault(str(today),{})
    for k in ['day','week','models']:
        b=boards.get(k,{})
        if b.get('ok') and b['at'][:10]==str(today):
            lists[k]=[r[0] for r in (split_projects(b) if k!='models' else b['rows'])]
    p=state.get('status',{}).get('HF Papers',{})
    if p.get('ok') and p.get('time','')[:10]==str(today):
        lists['papers']=[r['id'] for r in popular_rows(state)]

def popular_rows(state):
    return [r[0] for r in popular(state,[])]

def leaderboard(state,papers,compact=False):
    """Three separate metrics: votes, daily stars and model trending order."""
    boards=state.get('boards',{})
    day=boards.get('day',{})
    models=boards.get('models',{})
    hf=state['status'].get('HF Papers',{})
    lists=[
      ('papers','热门论文','社区票数',hf.get('time',''),[(p['id'],title,url,f"{p['votes']:,} 票") for p,url,title,_ in popular(state,papers)]),
      ('day','AI 开源项目','今日新增星标',day.get('at',''),[(n,n,'https://github.com/'+n,f'+{s:,} ★') for n,_,_,s in split_projects(day)]),
      ('models','热门模型','趋势排名 · 下载量',models.get('at',''),[(n,n,'https://huggingface.co/'+n,f'{downloads:,}') for n,_,_,downloads in models.get('rows',[])])]
    today=state['checked'][:10]
    prev=state.get('rank_history',{}).get(str(datetime.fromisoformat(today).date()-timedelta(days=1)),{})
    out='<section id="ai-ranks"><div class="bar"><h2>AI 热榜</h2>'
    out+=('<a href="radar.html">全部榜单 ↗</a>' if compact else '<a href="#board-search" class="muted">下方可检索完整列表 ↓</a>')+'</div><div class="ranks">'
    for k,label,metric,stamp_,rows in lists:
        out+=f'<div><h3>{label}</h3><small>{metric} · {esc(stamp_ or "暂无快照")}</small>'
        old=prev.get(k,[]) if stamp_[:10]==today else []
        if not rows:out+='<p class="muted">暂无有效榜单</p>'
        for j,(ident,title,url,num) in enumerate(rows[:3 if compact else 5],1):
            badge=''
            if old:
                move=old.index(ident)+1-j if ident in old else None
                badge='新上榜' if move is None else ('↑'+str(move) if move>0 else '↓'+str(-move) if move<0 else '持平')
            out+=f'<a href="{esc(validate(url))}" target="_blank" rel="noopener noreferrer"><i>{j:02}</i><span><strong title="{esc(title)}">{esc(title)}</strong><small>{esc(num)}　{badge}</small></span></a>'
        out+='</div>'
    return out+'</div><p class="market-note">北京时间 · 近七天新论文按投票排序，开源项目从 GitHub 趋势中按 AI 关键词筛选，模型沿用 Hugging Face 趋势顺序。排名变化对比昨日快照。</p></section>'
