"""Assemble a clean static site; never publish private build inputs."""
import argparse
import json
import re
from html.parser import HTMLParser
from pathlib import Path
import shutil
from lab import TOOLS
from article_photos import FILENAME,asset,published_images
from urllib.parse import quote, unquote, urlsplit
from publishing import ROOT, FRIENDS, RESEARCH
import xml.etree.ElementTree as ET

BASE=Path(__file__).resolve().parent
OUTPUT=BASE.parent/'.strivezs-site'

class Links(HTMLParser):
    def __init__(self,page):
        super().__init__()
        self.page=page
        self.ids=set()
        self.fragments=[]
        self.meta={}
        self.canonical=[]
        self.refresh=[]
        self.alternates={}
        self.title=[]
        self.in_title=False
        self.structured=[]
        self.reading=False

    def handle_starttag(self,tag,attrs):
        data=dict(attrs)
        if 'id' in data:self.ids.add(data['id'])
        if tag=='meta':
            # Inspect each directive, including duplicates, before reducing metadata to a dict.
            if ((data.get('name') or '').lower() in ('robots','googlebot') and
                    re.search(r'(?:^|[,\s])(?:noindex|none)(?:$|[,\s])',data.get('content') or '',re.I)):
                raise ValueError(f'Indexing blocked in public page: {self.page}')
            if (data.get('http-equiv') or '').lower()=='refresh':
                self.refresh.append(data.get('content'))
            self.meta[data.get('property') or data.get('name')]=data.get('content')
        if tag=='title':self.in_title=True
        if tag=='link' and 'hreflang' in data:
            self.alternates[data['hreflang']]=data['href']
        if tag=='link' and data.get('rel')=='canonical':
            self.canonical.append(data['href'])
        if tag=='script' and data.get('type')=='application/ld+json':
            self.reading=True
        if tag in ('link','img','a','script'):
            self.check_link(data.get('src' if tag in ('img','script') else 'href'))
        if 'srcset' in data:
            for candidate in data['srcset'].split(','):
                self.check_link(candidate.split()[0])

    def handle_data(self,data):
        if self.in_title:self.title.append(data)
        if self.reading:self.structured.append(json.loads(data))

    def handle_endtag(self,tag):
        if tag=='title':self.in_title=False
        if tag=='script':self.reading=False

    def check_link(self,src):
        if not src:return
        url=urlsplit(src)
        if url.scheme in ('http','https','mailto'):return
        target=(self.page.parent/unquote(url.path)).resolve() if url.path else self.page
        if target.is_dir():target=target/'index.html'
        if url.scheme or url.netloc or not target.is_relative_to(OUTPUT) or not target.is_file():
            raise ValueError(f'Broken link {src} in {self.page}')
        if url.fragment:self.fragments.append((target,unquote(url.fragment)))

    def verify_metadata(self):
        url=ROOT+quote(self.page.relative_to(OUTPUT).as_posix().removesuffix('index.html'))
        obj,=self.structured
        if self.canonical!=[url] or self.meta.get('og:url')!=url or obj.get('url')!=url:
            raise ValueError(f'Canonical URL mismatch in {self.page}')
        for key,field in [('title','name'),('description','description'),('image','image')]:
            value=obj.get(field)
            if not value or any(self.meta.get(prefix+key)!=value for prefix in ('og:','twitter:')):
                raise ValueError(f'Invalid {key} in {self.page}')
        if self.meta.get('description')!=obj['description'] or not obj['image'].startswith((ROOT+'media/',ROOT+'article-images/')):
            raise ValueError(f'Invalid metadata in {self.page}')
        if not (OUTPUT/obj['image'].removeprefix(ROOT)).is_file():
            raise ValueError(f'Missing sharing image in {self.page}')
        return url

def verify_site():
    ids,urls,anchors={},set(),[]
    localized={}
    titles=set()
    published={}
    english_count=0
    english_articles=0
    roundups=0
    dated=0
    closed=set(json.loads((OUTPUT/'brief-data/index.json').read_text()))
    for page in OUTPUT.rglob('*.html'):
        parser=Links(page)
        parser.feed(page.read_text(encoding='utf8'))
        parser.close()
        ids[page]=parser.ids
        anchors.extend((page,target,key) for target,key in parser.fragments)
        if page==OUTPUT/'research.html':
            if parser.canonical!=[RESEARCH] or parser.refresh!=['0;url='+RESEARCH]:
                raise ValueError('Invalid research redirect')
        else:
            url=parser.verify_metadata()
            urls.add(url)
            if parser.alternates:localized[url]=parser.alternates
            path=page.relative_to(OUTPUT).as_posix()
            if path.startswith('en/'):english_count+=1
            if re.fullmatch(r'(?:en/)?(?:ai|finance)-(?:weekly|daily|monthly)-[0-9-]+\.html',path):
                title=''.join(parser.title)
                if title in titles or path[-15:-5] not in title:raise ValueError('Ambiguous issue title '+path)
                titles.add(title)
                stamp=parser.structured[0].get('datePublished')
                if path.removeprefix('en/') in closed:
                    if stamp!=path[-15:-5]+'T21:00:00+08:00':raise ValueError('Wrong publication time '+path)
                    published[url]=stamp
                    dated+=1
                elif stamp:raise ValueError('Premature publication time '+path)
                if path.startswith('en/'):
                    english_articles+=1
                    roundups+=int('Headline roundup ·' in page.read_text())
    legacy=json.loads((BASE/'cloudflare/legacy-index.json').read_text(encoding='utf8'))
    archive=ids[OUTPUT/'archive.html']
    for path,keys in legacy.items():
        if not all('note-'+key in archive for key in keys):
            raise ValueError('Missing archive note for '+path)
        if len(keys)>1 and path.startswith(('categories/','tags/')) and path not in archive:
            raise ValueError('Missing archive group for '+path)
    for url,alts in localized.items():
        for language in ('zh-CN','en'):
            if localized.get(alts.get(language))!=alts:raise ValueError('Unpaired language link '+url)
    # Timeline links are rendered client-side, so the HTML parser cannot see them.
    feed=(OUTPUT/'events.js').read_text(encoding='utf8')
    for event in json.loads(feed.removeprefix('window.aiHistory=').strip().removesuffix(';')):
        filename,fragment=event[6].split('#')
        if not re.fullmatch(r'ai-daily-\d{4}-\d{2}-\d{2}\.html',filename):
            raise ValueError('Unexpected timeline target')
        anchors.append((OUTPUT/'timeline.html',OUTPUT/filename,fragment))
    for page,target,key in anchors:
        if key not in ids.get(target,set()):
            raise ValueError(f'Broken anchor {target}#{key} in {page}')
    locations=[node.text for node in ET.parse(OUTPUT/'sitemap.xml').findall('.//{*}loc')]
    if len(ids)!=len(urls)+1 or len(locations)!=len(urls) or set(locations)!=urls:
        raise ValueError('Sitemap does not match published pages')
    modified={node.findtext('{*}loc'):node.findtext('{*}lastmod') for node in ET.parse(OUTPUT/'sitemap.xml').findall('.//{*}url') if node.findtext('{*}lastmod')}
    if modified!=published:raise ValueError('Sitemap edition dates do not match')
    report=dict(pages=len(urls),english=english_count,paired=len(localized)//2,issues=len(titles),dated=dated,
                englishIssues=english_articles,headlines=roundups,guides=len(list((OUTPUT/'en').glob('note-*.html'))),
                topics=len(list(OUTPUT.glob('topic-*.html'))),checked=json.loads((BASE/'feeds.json').read_text())['checked'])
    (OUTPUT/'search-health.json').write_text(json.dumps(report))
    if 'Sitemap: '+ROOT+'sitemap.xml' not in (OUTPUT/'robots.txt').read_text().splitlines():
        raise ValueError('Sitemap missing in robots.txt')
    for feed in OUTPUT.glob('*.xml'):
        if feed.name=='sitemap.xml':continue
        seen=set()
        for item in ET.parse(feed).findall('./channel/item'):
            guid=item.findtext('guid')
            link=item.findtext('link','')
            if not guid or guid in seen or (link.startswith(ROOT) and link not in urls):
                raise ValueError(f'Invalid RSS item in {feed}: {link}')
            seen.add(guid)

def canonical_links(html):
    # Directory URLs match sitemap.xml. Leave file:// preview and storage keys intact.
    def clean(match):
        start,href=match.groups()
        if re.fullmatch(r'(?:\.\./){4}research\.html#p-[A-Za-z0-9_-]+',href):
            return start+RESEARCH+href[href.index('#'):]+'"'
        url=urlsplit(href)
        if url.scheme or url.netloc or not re.fullmatch(r'(?:[^/?#]+/)*index\.html',url.path):
            return match[0]
        return start+(url.path[:-10] or './')+href[len(url.path):]+'"'
    return re.sub(r'(<a\b[^>]*?\shref=")([^"]*)"',clean,html)

def bundle():
    names=['subscribe.html','subscribe.js','en/index.html','timeline.html','timeline.js','events.js','notes.html','notes.js','note-index.js','markdown-it.js','prose.js','briefs.html','briefs.js','brief-catalog.js','brief-data/index.json','friends.html','reading-links.js','engage.js','qrcode.js','visits.js','atlas.js','globe.js','extras.js','lab.html','radar.html','index.html','research.html','archive.html','cinema.html','ai.html','finance.html',
           'publications.bib','mark.svg','style.css','library.js','markdown.js','theme.js','site.js','calendar.js','schedule.js',
           'search-index.js','rss.xml','ai.xml','finance.xml','cinema.xml','sitemap.xml',
           'robots.txt','editions.js','ai-stream.js','finance-stream.js','cinema-stream.js']
    from topics import paths
    names+=paths()
    from subscriptions import assets, TOPICS
    names+=assets()+['brief-data/following.json','brief-data/wechat.json']+['topic-'+s+'.xml' for s in TOPICS]
    names.extend(icon for _,_,icon,_ in FRIENDS)
    names+=[f'media/{k}-{size}.jpg' for k in ('home','research','coast','ai','finance') for size in (480,900,1560)]
    names+=['reader/'+name for name in ('reader.js','reader.css','highlight.min.js','highlight.LICENSE','katex.min.js','katex.LICENSE')]
    names+=['tools.js','katex/katex.min.js','katex/katex.min.css','katex/LICENSE']
    names+=['lab-'+k+'.html' for k in TOOLS]
    names+=['katex/'+name for name in re.findall(r'url\((fonts/[\w.-]+)\)',(BASE/'katex/katex.min.css').read_text())]
    issues=json.loads((BASE/'issue-files.json').read_text())
    if not all(re.fullmatch(r'(ai|finance)-(daily|weekly|monthly)-\d{4}-\d{2}-\d{2}\.html',f) for f in issues):
        raise ValueError('Invalid issue path')
    from traffic import reading_catalog, CATALOG
    catalog=reading_catalog()
    if json.loads(CATALOG.read_text())!=catalog:
        raise ValueError('Update public reading IDs with python traffic.py')
    articles={path:key for key,(path,_) in catalog.items()}
    from fieldnotes import GUIDES
    original_links={x[0]:'note-'+x[1]+'.html' for x in GUIDES}
    translated={path:original_links[title] for path,title,_ in json.loads((BASE/'archive.json').read_text()) if title in original_links}
    english=json.loads((BASE/'en-files.json').read_text())
    fixed={'en/'+k+'.html' for k in ['ai','finance','briefs','lab','notes','radar','subscribe']+['lab-'+k for k in TOOLS]+['note-'+g[1] for g in GUIDES]}
    fixed.update('en/'+path for path in paths())
    if not fixed<=set(english)<=fixed|{'en/'+p for p in issues}:raise ValueError('Invalid English page list')
    names+=english+['en/edition.js','en/tools.js','en/extras.js','shelf.js','full-briefs.js','full-notes.js','full-english.js']
    names+=issues+['reports.xml']+[f'{slug}-{period}.xml' for slug in ('ai','finance') for period in ('daily','weekly','monthly')]
    archived=json.loads((BASE/'brief-data/index.json').read_text())
    if not set(archived)<=set(issues):raise ValueError('Archive paths missing')
    for month in sorted({k[-15:-8] for k in archived}):
        name='brief-data/'+month+'.json'
        if sorted(row['path'] for row in json.loads((BASE/name).read_text()))!=sorted(k for k in archived if k[-15:-8]==month):
            raise ValueError('Invalid archived month '+month)
        names.append(name)
    # Copy only the validated image files referenced by the current issue set.
    photos=set()
    for name in issues+english+['ai.html','finance.html','index.html','en/index.html']:
        photos.update(re.findall(r'<img [^>]*src="(?:\.\./)?(article-images/[^"]+)"',(BASE/name).read_text(encoding='utf8')))
    registered={item['path'] for item in published_images().values()}
    if photos-registered:raise ValueError('Missing or invalid article image. Rebuild the pages.')
    for photo in sorted(photos):
        if not FILENAME.fullmatch(photo):raise ValueError('Unexpected photo path')
        path=BASE/photo
        if path.resolve()!=path or (asset(path.read_bytes()) or {}).get('path')!=photo:
            raise ValueError(f'Invalid photo file: {photo}')
        names.append(photo)
    # Build in a fresh staging directory so files from a previous release cannot leak.
    if OUTPUT.exists():
        raise SystemExit('Choose a fresh directory using --out')
    OUTPUT.mkdir(parents=True)
    for src in [BASE/n for n in names]+list(BASE.glob('20[0-9][0-9]/*/*/*/index.html')):
        if src.resolve()!=src:raise ValueError('Unexpected symlink')
        dest=OUTPUT/src.relative_to(BASE)
        dest.parent.mkdir(parents=True,exist_ok=True)
        if src.suffix in ('.html','.bib','.js','.xml','.json') and re.search(r'/Users/[^/]+/|/home/runner/work/',src.read_text(encoding='utf8'),re.I):
            raise ValueError('Check public name in '+str(src))
        if src.name=='index.html' and src.parent not in (BASE,BASE/'en'):
            page=src.read_text(encoding='utf8')
            # Legacy posts often repeat the title inside the Markdown. Normalize
            # the reading copy only. Preserve the source and downloadable Markdown.
            head,article=page.split('<article>',1)
            article,tail=article.split('</article>',1)
            title=re.search('<h1>(.*?)</h1>',head,re.S)
            if title:article=article.removeprefix('<h1>'+title[1]+'</h1>')
            if '<h1>' in article:
                article=re.sub(r'<(/?)h([1-5])>',lambda m:f'<{m[1]}h{int(m[2])+1}>',article)
            page=head+'<article>'+article+'</article>'+tail
            page=page.replace("script-src 'self';", "script-src 'self'; connect-src 'self';",1)
            page=page.replace('<a class="icp"', '<a href="../../../../index.html#visitors">访客地图</a>　<a class="icp"',1)
            page=page.replace('← 返回技术笔记</a>', '历史笔记</a><a href="../../../../notes.html">文章与笔记 →</a>',1)
            page=page.replace('</head>','<link rel="stylesheet" href="../../../../reader/reader.css"></head>',1)
            page=page.replace('</body>','<script src="../../../../reader/reader.js?v=p2"></script></body>',1)
            key=articles[quote(src.parent.relative_to(BASE).as_posix()+'/')]
            page=page.replace('</body>', f'<script data-article="{key}" src="../../../../visits.js?v=p6"></script></body>')
            page=page.replace('</header>','<a href="../../../../index.html#find">搜索</a></header>')
            path=src.relative_to(BASE).as_posix().removesuffix('index.html')
            if path in translated:
                from english import alternatives
                page=page.replace('</head>',alternatives(quote(path),translated[path])+'</head>')
                page=page.replace('</header>',f'<a class="language" lang="en" href="../../../../en/{translated[path]}">EN</a></header>')
            page=page.replace('style.css"','style.css?v=p12"')
            page=page.replace('</body>','<script src="../../../../shelf.js?v=p3"></script></body>')
            dest.write_text(page,encoding='utf8')
        elif src.relative_to(BASE).as_posix() in articles:
            key=articles[src.relative_to(BASE).as_posix()]
            dest.write_text(src.read_text().replace('<script src="../visits.js',f'<script data-article="{key}" src="../visits.js'))
        else:
            shutil.copyfile(src,dest)
    for page in OUTPUT.rglob('*.html'):
        page.write_text(canonical_links(page.read_text(encoding='utf8')),encoding='utf8')
    (OUTPUT/'.nojekyll').touch()
    verify_site()
    print('Verified',len(list(OUTPUT.rglob('*.html'))),'pages,',sum(p.stat().st_size for p in OUTPUT.rglob('*') if p.is_file()),'bytes')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=OUTPUT)
    OUTPUT=parser.parse_args().out.resolve()
    bundle()
