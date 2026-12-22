"""Daily observations only. Each instrument keeps its own observation calendar."""
import csv,io,json,math
from concurrent.futures import ThreadPoolExecutor
from datetime import date,datetime,timedelta
from html import escape as esc
from publishing import ZONE

# Key, name, unit, scale, source link. No intraday prices.
SERIES={
 'sh000001':('上证指数','点',2,'腾讯证券','https://gu.qq.com/sh000001/zs'),
 'sz399006':('创业板指','点',2,'腾讯证券','https://gu.qq.com/sz399006/zs'),
 'SP500':('标普 500','点',2,'FRED','https://fred.stlouisfed.org/series/SP500'),
 'NASDAQCOM':('纳斯达克综合','点',2,'FRED','https://fred.stlouisfed.org/series/NASDAQCOM'),
 'CNY':('美元兑人民币','人民币',4,'ECB · Frankfurter','https://frankfurter.dev/'),
 'DGS10':('美国十年期国债收益率','%',2,'FRED','https://fred.stlouisfed.org/series/DGS10'),
 'DCOILWTICO':('WTI 原油','美元 / 桶',2,'FRED','https://fred.stlouisfed.org/series/DCOILWTICO'),
 'BTC':('比特币','美元',2,'Coinbase','https://exchange.coinbase.com/trade/BTC-USD')
}

def url(key,now):
    since=now.date()-timedelta(days=393)
    if key.startswith(('sh','sz')):return f'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={key},day,,,275,qfq'
    if key=='CNY':return f'https://api.frankfurter.dev/v1/{since}..{now.date()}?base=USD&symbols=CNY'
    if key=='BTC':return 'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400'
    return f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={key}&cosd={since}'

def parse(key,data,now):
    cutoff=now.date()
    if key.startswith(('sh','sz')):
        if now.hour<16:cutoff-=timedelta(days=1)
        doc=json.loads(data)['data'][key]
        rows=((r[0],r[2]) for r in (doc.get('day') or doc['qfqday']))
    elif key=='CNY':
        doc=json.loads(data)
        if doc['base']!='USD':raise ValueError('unexpected base')
        rows=((d,v['CNY']) for d,v in doc['rates'].items())
    elif key=='BTC':
        cutoff=datetime.utcfromtimestamp(now.timestamp()).date()-timedelta(days=1)
        rows=((str(datetime.utcfromtimestamp(r[0]).date()),r[4]) for r in json.loads(data))
    else:
        rows=((r['observation_date'],r[key]) for r in csv.DictReader(io.StringIO(data.decode('utf-8-sig'))))
    points={}
    for d,x in rows:
        if not x or x=='.':continue
        v=float(x)
        if not math.isfinite(v) or (v<=0 and key not in ('DGS10','DCOILWTICO')):continue
        if now.date()-timedelta(days=395)<=date.fromisoformat(d)<=cutoff:points[d]=v
    if len(points)<2:raise ValueError('insufficient points')
    return sorted([d,v] for d,v in points.items())

def refresh(state,now,download,proxy='',force=False):
    cache=state.setdefault('markets',{})
    def read(key):
        old=cache.get(key,{})
        try:
            if not force and old.get('ok') and now-datetime.fromisoformat(old['at']).replace(tzinfo=ZONE)<timedelta(hours=4):return
            points=parse(key,download(url(key,now),proxy,None)[0],now)
            if old.get('points') and points[-1][0]<old['points'][-1][0]:raise ValueError('older data')
            if key=='BTC':
                series=dict(old.get('points',[]))
                series.update(points)
                points=sorted([d,v] for d,v in series.items())[-395:]
            cache[key]=dict(points=points,at=now.strftime('%Y-%m-%d %H:%M'),ok=True)
        except Exception as err:
            if old:old['ok']=False
            print('行情暂不可用',key,type(err).__name__)
    with ThreadPoolExecutor(max_workers=4) as pool:list(pool.map(read,SERIES))

def delta(key,a,b):
    if key=='DGS10':return f'{(b-a)*100:+.0f} bp'
    return f'{(b-a)/abs(a)*100:+.2f}%' if a else '—'

def line(points,w,h):
    values=[v for _,v in points]
    lo,hi=min(values),max(values)
    coords=' '.join(f'{j*w/(len(values)-1):.1f},{(hi-v)*h/(hi-lo) if hi>lo else h/2:.1f}' for j,v in enumerate(values))
    return f'<svg aria-hidden="true" viewBox="-2 -2 {w+4} {h+4}"><polyline points="{coords}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'

def board(state):
    cards=[]
    for key,(name,unit,scale,source,link) in SERIES.items():
        item=state.get('markets',{}).get(key,{})
        pts=item.get('points',[])
        if len(pts)<2:continue
        day,v=pts[-1]
        old=pts[-2][1]
        stale=(date.fromisoformat(state['checked'][:10])-date.fromisoformat(day)).days>5
        flag=' · 延迟' if stale or not item['ok'] else ''
        color='rise' if v>old else 'fall' if v<old else 'flat'
        data=esc(json.dumps(pts,separators=(',',':')))
        cards.append(f'''<button type="button" class="ticker {color}" data-series="{data}" data-name="{name}" data-unit="{unit}" data-src="{source}" data-url="{link}" data-precision="{scale}" aria-pressed="false">
        <span>{name}</span><b>{v:,.{scale}f}{'%' if unit=='%' else ''}</b>
        <em>{delta(key,old,v)}</em>{line(pts[-24:],95,32)}<small>{day}{flag}</small></button>''')
    if not cards:return '<section id="markets"><h2>市场看板</h2><p class="muted">行情暂不可用，简报仍可阅读。</p></section>'
    return '''<section id="markets"><div class="bar"><h2>市场看板</h2><a href="#issue-start">读金融简报 ↓</a></div>
    <p class="market-note">日线数据，涨跌与前一有效观测日比较。各市场更新日期不同，收益率变化以基点（bp）计。</p>
    <div class="tickers">'''+''.join(cards)+'''</div>
    <div class="plot" hidden><div class="bar"><h3 id="instrument"></h3>
    <div class="switches">'''+''.join(f'<button data-range="{days}" aria-pressed="{str(days==30).lower()}">{name}</button>' for days,name in [(7,'7 天'),(30,'30 天'),(365,'1 年')])+'''</div></div>
    <div id="plot-value" aria-live="polite"></div><svg id="series-plot" role="img" aria-label="价格趋势" viewBox="0 0 840 180" preserveAspectRatio="none"></svg>
    <input type="range" id="plot-date" min="0" aria-label="逐日查看数据"><div class="bar"><small id="plot-span"></small><a id="plot-link" target="_blank" rel="noopener noreferrer"></a></div></div></section>'''
