"""Immutable, public, text-only editions. Never serialize feed or image caches."""
from collections import defaultdict
from datetime import date
from pathlib import Path
import json
import re
import time
import urllib.request
from publishing import SECTIONS, ROOT, validate
from reports import PERIODS, LABELS, bounds

BASE=Path(__file__).resolve().parent
CACHE=BASE/'brief-cache.json'
KEY=re.compile(r'(ai|finance)-(daily|weekly|monthly)-(20\d\d-\d\d-\d\d)\.html')
CHANNELS={SECTIONS[i][0]:i for i in (2,3)}

def encode(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':'))

def freeze(issue):
    stories=[]
    for kind,source,_,stamp,_,url in issue['rows']:
        headline,body=issue['texts'][url]
        stories.append([kind,source,headline,stamp,body,url,url in issue['extracts']])
    item=dict(path=issue['path'],overview=issue['overview'],generated=issue['generated'],stories=stories)
    if issue.get('translations'):item['translations']=issue['translations']
    if issue.get('groups'):item['groups']=issue['groups']
    if issue.get('signals'):item['signals']=issue['signals']
    if issue.get('via'):item['via']=issue['via']
    if issue.get('viewpoint'):item['viewpoint']=issue['viewpoint']
    if issue.get('related'):item['related']=issue['related']
    return item

def thaw(item,pictures):
    slug,period,ymd=KEY.fullmatch(item['path']).groups()
    start,end=bounds(date.fromisoformat(ymd),period)
    if str(end)!=ymd or not item['stories'] or ((slug,period)!=('ai','daily') and len(item['stories'])>32):raise ValueError(item['path'])
    span=ymd if start==end else f'{start} — {end}'
    title=SECTIONS[CHANNELS[slug]][1]+' '+PERIODS[period]+' · '+span
    rows=[];texts={};extracts=set()
    for kind,source,headline,stamp,body,url,quoted in item['stories']:
        if kind not in LABELS or not re.fullmatch(r'20\d\d-\d\d-\d\d(?: \d\d:\d\d)?',stamp):
            raise ValueError('Bad story in '+item['path'])
        rows.append([kind,source,headline,stamp,body,validate(url)])
        texts[url]=[headline,body]
        if quoted:extracts.add(url)
    translations=item.get('translations',{})
    if not isinstance(translations,dict) or not set(translations)<=texts.keys():raise ValueError('Unexpected English entry')
    for pair in translations.values():
        if not isinstance(pair,list) or len(pair)!=2 or not all(isinstance(s,str) and len(s)<=650 and not re.search(r'[<>\x00-\x1f]',s) for s in pair):
            raise ValueError('Invalid English text')
    from viewpoint import validate as validate_view
    validate_view(item.get('viewpoint'),texts)
    via=item.get('via',{})
    if not isinstance(via,dict) or not set(via)<=texts.keys() or not all(isinstance(day,str) and re.fullmatch(r'20\d\d-\d\d-\d\d',day) for day in via.values()):
        raise ValueError('Invalid lead attribution')
    from hexi import GROUPS
    groups=item.get('groups',{})
    if not isinstance(groups,dict) or not groups.keys()<=texts.keys() or any(x not in GROUPS for x in groups.values()):
        raise ValueError('Invalid daily sections')
    signals=item.get('signals',[])
    if not isinstance(signals,list) or len(signals)>240:raise ValueError('Invalid lead count')
    seen=set(texts)
    for s in signals:
        if (not isinstance(s,dict) or not set(s)<={'url','day','title','section','question'} or
            s.get('section') not in GROUPS or not isinstance(s.get('title'),str) or not 1<=len(s['title'])<=110 or
            not isinstance(s.get('question',''),str) or len(s.get('question',''))>160 or
            not re.fullmatch(r'20\d\d-\d\d-\d\d',s['day']) or validate(s['url']) in seen):
            raise ValueError('Invalid daily lead')
        seen.add(s['url'])
    related=item.get('related',{})
    if not isinstance(related,dict) or not set(related)<=texts.keys():raise ValueError('Unexpected citation')
    for group in related.values():
        if not isinstance(group,list) or not 1<=len(group)<=3:raise ValueError('Bad citation count')
        for source,headline,url in group:
            if not all(isinstance(v,str) for v in [source,headline,url]):raise ValueError('Bad citation')
            validate(url)
    lead=' '.join(dict.fromkeys([rows[0][2],item['overview']]+[r[2] for r in rows[1:4]]))
    return dict(path=item['path'],groups=groups,signals=signals,viewpoint=item.get('viewpoint'),via=via,translations=translations,related=related,title=title,span=span,closed=True,stamp=ymd+' 21:00',
        overview=item['overview'],lead=lead,stats=f'精选 {len(rows)} 条',texts=texts,
        rows=rows,highlights=rows[:4],extracts=extracts,generated=item['generated'],pictures=pictures)

def merge(books,records,pictures,checked):
    """Only immutable editions replace existing issues. Drafts always come from the live feed."""
    for i in (2,3):
        for period in PERIODS:
            entries={e['path']:e for e in books[i].get(period,[])}
            for path,item in records.items():
                if not path.startswith(SECTIONS[i][0]+'-'+period+'-'):continue
                if item['path']!=path:raise ValueError('Edition key mismatch')
                edition=thaw(item,pictures)
                if edition['stamp']<=checked:entries[path]=edition
            if entries:books[i][period]=[entries[k] for k in sorted(entries,reverse=True)]
    return {e['path']:freeze(e) for book in books.values() for versions in book.values() for e in versions if e['closed']}

def read_records():
    records=json.loads((BASE/'brief-seed.json').read_text(encoding='utf8'))
    if CACHE.exists():
        for key,entry in json.loads(CACHE.read_text(encoding='utf8')).items():
            records.setdefault(key,entry)
    return records

def write_data(records):
    folder=BASE/'brief-data'
    folder.mkdir(exist_ok=True)
    groups=defaultdict(list)
    catalog=[]
    for path in sorted(records,key=lambda p:(p[-15:-5],p),reverse=True):
        item=records[path]
        month=path[-15:-8]
        groups[month].append(item)
        catalog.append([path,item['stories'][0][2],len(item['stories'])])
    for month,items in groups.items():
        (folder/(month+'.json')).write_text(encode(items),encoding='utf8')
    (folder/'index.json').write_text(encode(sorted(records)),encoding='utf8')
    (BASE/'brief-catalog.js').write_text('window.briefCatalog='+encode(catalog)+';\n',encoding='utf8')

def download(path):
    for n in range(3):
        try:
            req=urllib.request.Request(ROOT+path,headers={'User-Agent':'StriveZs-Archive/1.0 (+https://strivezs.com/)'})
            with urllib.request.urlopen(req,timeout=20) as response:
                return json.load(response)
        except (OSError,ValueError):
            if n==2:raise
            time.sleep(2**n)

def restore():
    records=read_records()
    # D1 is authoritative. The last published static copy also bridges cron delays.
    sources=0
    required=set()
    for prefix,suffix in [('api/briefs/',''),('brief-data/','.json')]:
        try:
            keys=download(prefix+'index'+suffix)
            if not isinstance(keys,list) or not all(KEY.fullmatch(p) for p in keys):raise ValueError('Invalid index')
            required.update(keys)
            missing=set(keys)-set(records)
            for month in sorted({k[-15:-8] for k in missing}):
                for item in download(prefix+month+suffix):
                    if item['path'] in missing:
                        thaw(item,{})
                        records[item['path']]=item
            if missing-set(records):raise ValueError('Incomplete month')
            sources+=1
        except (OSError,ValueError) as err:
            print('::warning::Archive unavailable at '+prefix+' ('+str(err)+')')
    if not sources or required-set(records):raise RuntimeError('Cannot verify the history. Keep the last successful deployment.')
    CACHE.write_text(encode(records),encoding='utf8')
    print('Restored',len(records),'published issues')

if __name__=='__main__':restore()
