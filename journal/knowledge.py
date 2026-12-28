"""Build the archive index, explicit research links and related reading."""
import json
import re
from collections import Counter, defaultdict
from traffic import CATALOG
from html import escape as esc
from urllib.parse import quote, unquote

ALIASES={'programing':'编程','pat':'PAT','algorithm':'算法','算法那':'算法','ga':'遗传算法',
         'machine learnig':'机器学习','machine learning':'机器学习','pytorch':'PyTorch',
         'hexo':'Hexo','java':'Java','mac':'macOS','vscode':'VS Code','windows':'Windows',
         'matlab':'MATLAB','wordpress':'WordPress','nerual network':'神经网络','neural network':'神经网络',
         'ptqt5':'PyQt5','learningnote':'学习笔记','latex':'LaTeX','anaconda':'Anaconda',
         'database':'数据库','os':'操作系统','sort':'排序','data analysis':'数据分析'}
RULES=[
    ('计算机视觉',r'MVSNet|Focal Loss|图片搜索|高斯模糊|Non-Maximum|^IOU$|彩色图像|offset max'),
    ('机器学习',r'机器学习|TensorFlow|PyTorch|RNN|Word Embedding|深度学习|Logistic|k-邻近|Whitening|神经网络|PageRank|KNN|决策树|贝叶斯'),
    ('算法题解',r'LeetCode|^PAT[_ ]|\bOJ\b'),
    ('数学与优化',r'优化|无偏|KKT|估计|遗传|退火|NSGA|SGA|向量|最小二乘|轮盘赌|求极值|归结原理'),
    ('系统与网络',r'操作系统|Linux|服务器|网络|网线|IPV6|云服务|进程|线程|内存回收|适应算法|银行家|调度|地址变换|生产者|DNS|Centos|Ubuntu|Xshell|加法器|汇编'),
    ('算法与结构',r'链表|排序|LRU|动态规划|查找|2-3-4树|大数|贪婪|算法|进制转换|Dijkstra'),
    ('网站与数据',r'Hexo|博客|WordPress|github page|Vue|SQL|数据库|HTML|JavaScript|Flask|Web|爬虫|爬取|数据分析|PHP|网站|网页|Cesium'),
    ('编程语言',r'Python|C\+\+|STL|PyQt|Matlab|Java|tkinter|模板|模式|文法|正则|C语言|QtDesigner'),
    ('开发工具',r'环境|安装|配置|Anaconda|Vim|PyCharm|VS Code|VSCode|MAC|命令|Windows|工具|MarkDown|Sublime|Chrome|jetbrains|maven|cmd|FileZilla|ICO|PotPlayer|Cliclick'),
]
# Only link notes with a specific methodological connection.
BRIDGES={
    'MVSNet depthfusion配置流程':('多视图深度估计与融合',('Edge-aware MVS','ARAI-MVSNet','DSC-MVSNet','SA-SatMVS','TS-SatMVSNet')),
    'Non-Maximum Suppression(NMS)':('目标检测与候选框筛选',('TiG-BEV',)),
    'IOU':('目标检测中的区域重叠度',('TiG-BEV',)),
}
LEET_TAGS={
    '链表':{2,19,21,23,24,25,61,82,83,86,92,109,138,141,142,143,147,148,160},
    '二叉树':{94,95,96,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,116,117,124,129,144,145,156},
    '动态规划':{5,10,32,44,53,62,63,64,70,72,87,91,96,97,115,120,121,122,123,132,139,140,152},
    '二分查找':{4,33,34,35,69,74,81,153,154,162},
    '回溯':{17,22,37,39,40,46,47,51,52,77,78,79,90,93,131,140},
    '双指针':{11,15,16,18,19,26,27,42,75,80,88,125,141,142,160},
    '栈':{20,32,71,84,85,94,144,145,150,155},
}
def prepare(posts):
    out=[]
    for path,title,tags in posts:
        clean=list(dict.fromkeys(ALIASES.get(t.casefold(),t) for t in tags))
        if 'LeetCode' in clean:
            # Use problem numbers only for the existing numbered LeetCode series.
            number=re.search(r'No\.(\d+)',title)
            if number:
                key=int(number[1])
                for label,ids in LEET_TAGS.items():
                    if key in ids:clean.append(label)
        if title in BRIDGES:
            clean+=['三维重建','MVSNet'] if 'MVSNet' in title else ['目标检测']
        out.append([path,title,clean])
    return out

def topic(title,tags):
    for text in [title,' '.join(tags)]:
        for name,pattern in RULES:
            if re.search(pattern,text,re.I):return name
    return '随笔与其他'

def options(items):
    return ''.join(f'<option value="{esc(t)}">{esc(t)} · {n}</option>' for t,n in items.most_common())

def archive_anchors(posts):
    # Only IDs already present in the public reading catalogue may be linked.
    catalog=json.loads(CATALOG.read_text())
    keys={unquote(path):key[2:] for key,(path,_) in catalog.items()}
    valid={keys[path] for path,_,_ in posts}
    pages=json.loads((CATALOG.parent/'legacy-index.json').read_text())
    markers=defaultdict(list)
    for path,ids in pages.items():
        if not set(ids)<=valid or (not ids and path not in {'tags','categories'}):
            raise ValueError('Unresolved historical archive '+path)
        if len(ids)<2 or not path.startswith(('tags/','categories/')):continue
        label=re.sub(r'/page/(\d+)$',r' · 第 \1 页',path.split('/',1)[1]).replace('/',' / ')
        markers[ids[0]].append(f'<span class="legacy-jump" id="{esc(path)}" data-notes="{" ".join(ids)}" data-label="{esc(label)}"></span>')
    return keys,markers

def archive_view(posts):
    keys,markers=archive_anchors(posts)
    years=sorted({p[:4] for p,_,_ in posts},reverse=True)
    groups=Counter(topic(t,l) for _,t,l in posts)
    tags=Counter(t for _,_,l in posts for t in l)
    rows=[]
    for path,title,labels in posts:
        group=topic(title,labels)
        key=keys[path]
        jumps="".join(markers[key])
        rows.append(f'<a class="post" id="note-{key}" data-tags="{esc(json.dumps(labels,ensure_ascii=False))}" data-topic="{group}" data-date="{path[:10].replace("/","-")}" href="{quote(path)}index.html">{jumps}<time>{path[:10].replace("/",".")}</time><strong>{esc(title)}</strong><small>{group}</small></a>')
    return f'''<section class="library"><div class="bar"><h2>知识库 <sup id="results"></sup></h2>
    <div class="switches"><button data-view="heat" aria-pressed="true">发布热力图</button><button data-view="map" aria-pressed="false">知识地图</button></div></div>
    <div class="library-tools"><input type="search" id="terms" placeholder="搜索文章、标签或主题" aria-label="检索笔记">
    <select id="year" aria-label="按年份查看"><option value="">全部年份</option>{''.join(f'<option>{y}</option>' for y in years)}</select>
    <select id="subject" aria-label="选择主题"><option value="">全部主题</option>{options(groups)}</select>
    <select id="tag" aria-label="选择标签"><option value="">全部标签</option>{options(tags)}</select>
    <button id="clear">重置</button></div>
    <div id="heat"><div id="months"></div><div id="dates"></div><p id="heat-note" class="muted"></p></div>
    <div id="map" hidden><div class="bar"><span id="map-note" class="muted"></span><div class="switches"><button id="minus" aria-label="缩小">−</button><button id="center">复位</button><button id="plus" aria-label="放大">＋</button></div></div>
    <div id="graph" tabindex="0" aria-label="知识地图，可拖动或用方向键平移"><svg viewBox="0 0 900 380" width="900" height="380"></svg></div></div>
    <div class="bar news"><h2 id="selection" aria-live="polite">全部笔记</h2><div class="switches"><button id="roll">随机一篇 ↗</button><button id="order">最新在前 ↓</button></div></div>
    <div id="posts">{''.join(rows)}</div><p id="empty" hidden>没有匹配的笔记，请更换关键词或重置筛选。</p></section>'''

def paper_links(p,posts):
    return ''.join(f'<a href="{quote(path)}index.html">相关笔记 · {esc(title)} ↗</a>' for path,title,_ in posts if p['label'] in BRIDGES.get(title,('',()))[1])

def related(posts,papers):
    tags={p:set(l) for p,_,l in posts}
    groups={p:topic(t,l) for p,t,l in posts}
    freq=Counter(t for _,_,l in posts for t in l)
    result={}
    for i,(path,title,labels) in enumerate(posts):
        matches=[]
        for j,(other,name,_) in enumerate(posts):
            if path==other:continue
            common=tags[path]&tags[other]
            same=groups[path]==groups[other]
            if not common and (not same or groups[path]=='随笔与其他'):continue
            weight=sum(1/freq[t]**0.5 for t in common)+0.25*same
            matches.append((weight,-abs(i-j),other,name))
        block=''
        if title in BRIDGES:
            reason,keys=BRIDGES[title]
            block=f'<h2>关联论文 · {reason}</h2>'
            for paper in papers:
                if paper['label'] in keys:
                    block+=f'<a href="../../../../research.html#p-{paper["id"]}">{esc(paper["label"])} · {esc(paper["zh"])} ↗</a>'
        if matches:
            block+='<h2>相关文章</h2>'
            for _,_,other,name in sorted(matches,reverse=True)[:3]:
                block+=f'<a href="../../../../{quote(other)}index.html">{esc(name)} ↗</a>'
        links=''.join(f'<a href="../../../../archive.html?tag={quote(t,safe="")}">{esc(t)}</a>' for t in labels)
        result[path]=f'<div class="note-tags"><a href="../../../../archive.html?topic={quote(groups[path])}">{groups[path]}</a>{links}</div><section class="related">{block}</section>'
    return result
