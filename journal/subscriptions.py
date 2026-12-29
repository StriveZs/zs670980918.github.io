"""One identity, public feed catalogue and client-only reading preferences."""
from html import escape
from pathlib import Path
import json
import re
from publishing import ROOT, rss
from topics import TOPICS

BASE=Path(__file__).resolve().parent
ACCOUNT=json.loads((BASE/'wechat.json').read_text(encoding='utf8'))
CHANNELS={'ai':('AI','AI'),'finance':('金融','Finance')}
PERIODS={'daily':('日报','Daily'),'weekly':('周报','Weekly'),'monthly':('月报','Monthly')}
FEEDS={channel+'-'+period:tuple(x+' '+y for x,y in zip(labels,periods))
       for channel,labels in CHANNELS.items() for period,periods in PERIODS.items()}
FEEDS.update({'topic-'+slug:labels for slug,(_,labels,*_) in TOPICS.items()})

def assets():
    names=[]
    for key in ['qr','icon']:
        name=ACCOUNT[key]
        if not re.fullmatch(r'media/[a-zA-Z0-9_-]+\.(?:jpg|png|webp)|mark\.svg',name):
            raise ValueError('Unexpected public brand asset')
        if name!='mark.svg':names.append(name)
    return names

def publish(books,english):
    """Only public, closed issues. Use the same image choices as the reading page."""
    from reports import selected_images
    labels={e['path']:e['rows'][0][1] for b in english.values() for group in b.values() for e in group}
    editions=[]
    topics={key:[] for key in TOPICS}
    photos={}
    photo_refs={}
    for book in books.values():
        for group in book.values():
            for issue in group:
                if not issue['closed']:continue
                path=issue['path']
                keys=[path[:-16]]
                if path.startswith('ai-daily-'):
                    for key,(pattern,names,*_) in TOPICS.items():
                        hits=[issue['texts'][r[5]][0] for r in issue['rows'] if re.search(pattern,issue['texts'][r[5]][0],re.I)]
                        if hits:
                            keys.append('topic-'+key)
                            topics[key].append([names[0],'AI',hits[0],issue['stamp'],'；'.join(hits[:4]),ROOT+path])
                editions.append([path,issue['texts'][issue['rows'][0][5]][0],labels.get(path,''),keys])
                for url,image in selected_images(issue).items():
                    ref=image.get('ref')
                    if ref:photo_refs[image['path']]=ref
                    photos[url]=[image['path'],image.get('alt',''),'图片来源' if ref else image.get('credit','')]
    for key,items in topics.items():
        rss('topic-'+key,TOPICS[key][1][0],items,'topic-'+key+'.xml')
    editions.sort(key=lambda row:(row[0][-15:],row[0]),reverse=True)
    for key,data in [('following',editions),('wechat',{'account':ACCOUNT,'photos':photos,'photoRefs':photo_refs})]:
        (BASE/'brief-data'/(key+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')

def panel(en=False):
    t=lambda zh,english:english if en else zh
    prefix='../' if en else ''
    name=escape(ACCOUNT['name'])
    qr=escape(prefix+ACCOUNT['qr'])
    icon=escape(prefix+ACCOUNT['icon'])
    groups=''
    for key,label in [('ai','AI'),('finance',t('金融','Finance')),('topic',t('专题','Topics'))]:
        options=''
        for k,labels in FEEDS.items():
            if not k.startswith(key+'-'):continue
            text=(labels if key=='topic' else PERIODS[k.split('-')[1]])[en]
            options+=f'<label><input type="checkbox" value="{k}" data-label="{escape(labels[en])}">{escape(text)}</label>'
        groups+=f'<fieldset><legend>{label}</legend>{options}</fieldset>'
    links=''.join(f'<li data-feed="{k}"><a href="{prefix}{k}.xml">{escape(labels[en])} ↗</a><button type="button">{t("复制地址","Copy URL")}</button></li>' for k,labels in FEEDS.items())
    return f'''<div class="sub-layout">
    <aside class="wx-card"><div class="wx-intro"><img width="38" height="38" src="{icon}" alt=""><div><small>{t('微信公众号','WECHAT OFFICIAL ACCOUNT')}</small><h2>{name}</h2></div></div>
    <img class="wx-code" src="{qr}" alt="{name} {t('公众号二维码','WeChat QR code')}" width="215" height="215">
    <p>{t('用微信扫一扫关注，手机上可保存图片后在微信中识别。','Scan in WeChat or save the image and open it from your WeChat scanner.')}</p>
    <a href="{qr}" download="StriveZs-WeChat.jpg">{t('保存二维码','Save QR image')}</a>
    <button id="wx-copy" data-name="{name}">{t('复制公众号名称','Copy account name')}</button><small role="status" id="wx-status"></small></aside>
    <section class="sub-center"><small>01　/　MY FEEDS</small><h2>{t('我的订阅','My subscriptions')}</h2>
    <p>{t('自由组合栏目和专题。保存后，首页会显示最新出刊内容。偏好仅保存在当前浏览器，不影响公众号推送。','Mix topics and schedules. Your home page shows the latest matching issues. Preferences stay in this browser and do not change WeChat delivery.')}</p>
    <form id="sub-prefs">{groups}<div class="sub-buttons"><button type="submit">{t('保存偏好','Save preferences')}</button>
    <button type="button" id="sub-clear">{t('清空选择','Clear selection')}</button></div><div role="status" id="sub-status"></div></form>
    <h3>{t('订阅到 RSS 阅读器','Use an RSS reader')}</h3><p>{t('复制单条地址，或将所选订阅导出为 OPML 文件，一次导入阅读器。','Copy a feed address or import all selected feeds with an OPML file. Feeds are in Chinese.')}</p>
    <ul id="sub-feeds">{links}<li data-feed="reports"><a href="{prefix}reports.xml">{t('全部简报','All briefings')} ↗</a><button type="button">{t('复制地址','Copy URL')}</button></li></ul>
    <button type="button" id="sub-export">{t('导出所选 OPML','Export OPML')}</button><div role="status" id="rss-status"></div>
    </section></div><section id="sub-sample"><h2>{t('最近出刊','Recent issues')}</h2><div></div></section>'''
