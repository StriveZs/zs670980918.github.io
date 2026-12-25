"""Search snippets and optional public webmaster verification. No provider secrets."""
import os,re
from html import escape

def verification():
    tags=[]
    for variable,name,pattern in [
        ('GOOGLE_SITE_VERIFICATION','google-site-verification',r'[a-zA-Z0-9_-]{12,128}'),
        ('BING_SITE_VERIFICATION','msvalidate.01',r'[a-fA-F0-9]{32}')]:
        token=os.environ.get(variable,'').strip()
        if not token:continue
        if not re.fullmatch(pattern,token):
            raise ValueError(variable+' expects only the public meta content')
        tags.append(f'<meta name="{name}" content="{escape(token)}">')
    return ''.join(tags)

def banner(image,prefix=''):
    if not image:return ''
    stem=prefix+'media/'+image
    return (f'<picture><source media="(max-width: 700px)" srcset="{stem}-900.jpg">'
            f'<img src="{stem}-900.jpg" srcset="{stem}-900.jpg 900w, {stem}-1560.jpg 1560w" '
            'sizes="(max-width: 1080px) 96vw, 1100px" width="1560" height="520" alt="" fetchpriority="high"></picture>')

def shorten(s,n):
    s=' '.join(s.split())
    if len(s)<=n:return s
    cut=s[:n]
    if cut[-1].isascii() and ' ' in cut and cut.rfind(' ')>n*.58:cut=cut.rsplit(' ',1)[0]
    return cut.rstrip('，。、： ·,:-—')+'…'

def snippet(issue,en=False):
    slug,cadence=issue['path'].split('-')[:2]
    date=issue['path'][-15:-5]
    if en:
        label=('AI' if slug=='ai' else 'Finance')+' '+cadence.title()
        stories=[(r[1],r[3]) for r in issue['rows']]
    else:
        label=('AI' if slug=='ai' else '金融')+{'daily':'日报','weekly':'周报','monthly':'月报'}[cadence]
        stories=[issue['texts'][r[5]] for r in issue['rows']]
    headline,body=stories[0]
    focus=shorten(headline,62 if en else 33)
    # The date stays in the title even when several editions lead with the same story.
    title=f'{label} · {date} | {focus}' if en else f'{label}｜{focus} · {date}'
    parts=[headline]
    for name,_ in stories[1:4]:
        if not any(name in x or x in name for x in parts):parts.append(name)
    if len(parts)==1 and body and headline not in body:parts.append(body.splitlines()[0])
    summary=shorten((' • ' if en else '；').join(parts),138)
    if not issue.get('closed',True):
        state='In progress' if en else '更新中'
        summary=state+' · '+shorten(summary,124)
    return title,date+' · '+summary
