from html import escape
from html.parser import HTMLParser
import re

def redact_example(text):
    return re.sub(r'(?i)(secret\s*[:=]\s*)[a-z0-9]{32,}',r'\1YOUR_CLIENT_SECRET',text)

def tools(title,body):
    return f'''<div class="md-tools"><button data-copy-md>复制 Markdown</button><button data-save-md>下载 .md ↓</button>
    <span role="status"></span><textarea readonly hidden aria-label="Markdown 正文" data-title="{escape(title)}">{escape(body)}</textarea></div>'''

def source(base,slug,title):
    root=base.parent/'source'/'_posts'
    md=root/(slug+'.md')
    if md.exists():
        body=md.read_text(encoding='utf-8-sig')
        body=re.sub(r'\A---[ \t]*\n.*?\n---[ \t]*\n','',body,count=1,flags=re.S).strip()
    else:
        raw=(root/(slug+'.html')).read_text(encoding='utf-8-sig')
        raw=re.sub(r'<head\b.*?</head>|<style\b.*?</style>|<script\b.*?</script>','',raw,flags=re.S|re.I)
        body=math_text(raw)
    if not body.startswith('# '+title):body='# '+title+'\n\n'+body
    return tools(title,redact_example(body)+'\n')

class MathReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts=[]
        self.depth=0
        self.tex=False
    def handle_starttag(self,tag,attrs):
        if tag=='span' and (self.depth or 'katex' in (dict(attrs).get('class') or '').split()):
            self.depth+=1
        if tag=='annotation':
            self.parts.append('$')
            self.tex=True
        if not self.depth:
            if tag in ('h1','h2','h3','h4'):self.parts.append('\n'+'#'*int(tag[1])+' ')
            elif tag=='li':self.parts.append('- ')
            elif tag=='br':self.parts.append('\n')
    def handle_endtag(self,tag):
        if tag=='annotation':
            self.tex=False
            self.parts.append('$')
        if self.depth and tag=='span':self.depth-=1
        if tag in ('p','h1','h2','h3','h4','li','div'):self.parts.append('\n\n')
    def handle_data(self,text):
        if not self.depth or self.tex:self.parts.append(text)

def math_text(raw):
    reader=MathReader()
    reader.feed(raw)
    return re.sub(r'\n{3,}','\n\n',''.join(reader.parts)).strip()
