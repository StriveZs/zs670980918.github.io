"""Index only the visible, published reading copy. No private originals or inputs."""
from pathlib import Path
from html import unescape
from urllib.parse import quote
import json
import re
from english import LAB, en_title, CHANNEL, PERIOD
from fieldnotes import GUIDES

BASE=Path(__file__).parent

def text(markup):
    plain=re.sub(r'<[^>]+>', ' ', markup)
    return ' '.join(unescape(plain).split())

def articles(content):
    return [text(body) for body in re.findall(r'<article\b[^>]*>(.*?)</article>',content,re.S)]

def index(results,posts,issues,english_paths):
    titles=json.loads((BASE/'titles-en.json').read_text())
    notes,briefs,english={},{},{}
    paths={t:quote(p) for p,t,_ in posts}
    for path,title,_ in posts:
        url=quote(path)+'index.html'
        notes[url]=articles((BASE/path/'index.html').read_text())
    for row in results:
        if row[2] in notes:
            row.extend(['',en_title(row[1],titles)])
    for _,_,path,*_ in issues:
        raw=(BASE/path).read_text()
        # Story anchors refer to the original row numbers, not their display order.
        entries=re.findall(r'<article id="(story-\d+)"[^>]*>(.*?)</article>',raw,re.S)
        briefs[path]={key:text(body) for key,body in entries}
        briefs[path]['']=text(re.sub(r'<article\b.*?</article>','',raw.split('<div class="issue-body">')[1].split('<aside>')[0],flags=re.S))
    for original,slug,field,title,desc,_ in GUIDES:
        path=f'en/note-{slug}.html'
        results.append(['文章与笔记',title,path,paths[original][:10].replace('/','-'),field+' '+desc])
        english[path]=articles((BASE/path).read_text())
    for path in english_paths:
        if not re.fullmatch(r'en/(ai|finance)-(daily|weekly|monthly)-[0-9-]+\.html',path):continue
        group,period=path[3:].split('-')[:2]
        g=2 if group=='ai' else 3
        stamp=path[-15:-5]
        items=articles((BASE/path).read_text())
        english[path]={'story-'+str(n):item for n,item in enumerate(items)}
        results.append(['AI 前沿' if g==2 else '金融前沿',CHANNEL[g]+' '+PERIOD[period]+' · '+stamp,path,stamp,items[0][:160]])
    for k,(title,summary) in LAB.items():
        results.append(['实验室',title,'en/lab-'+k+'.html','Tool',summary])
    for name,rows in [('notes',notes),('briefs',briefs),('english',english)]:
        (BASE/f'full-{name}.js').write_text('window.full_'+name+'='+json.dumps(rows,ensure_ascii=False,separators=(',',':'))+';\n')
