"""Bilingual editorial guides with automatically selected, source-linked coverage."""
import re
from html import escape as esc
from urllib.parse import quote
from fieldnotes import GUIDES
from seo import shorten

# A report can belong to several topics. Match on the headline, not incidental body mentions.
TOPICS={
 'llm':(
  r'大语言模型|大模型|语言模型|推理模型|ChatGPT|Gemini|Claude|DeepSeek|Llama|Qwen|\bGPT|\bLLMs?\b|language models?',
  ('大模型','Large language models'),('模型能力与推理成本','Model capabilities and inference cost'),
  ('一个模型在评测中多答对了几道题，部署它就一定更划算吗？先把任务、工具权限和每次尝试的预算放在一起看。',
   'A model solves more benchmark tasks. Will it cost less in production? Start with the task, the available tools and the budget for each attempt.'),
  [('评测条件','Evaluation setup','先看首次答对率，再看多次尝试后的最佳结果。给模型更多重试机会会同时提高分数和成本。','Separate first-pass accuracy from the best result across retries. More attempts can raise both the score and the bill.'),
   ('实际成本','Cost per success','把失败调用、工具和推理用量都计入总成本，再除以成功任务数。比较长上下文时别漏掉缓存命中率。','Divide the cost of every attempt and tool call by the number of successful tasks. For long prompts, track cache hits too.')],
  ('word-embeddings','recurrent-gradients','pytorch-linear'),('lab-memory.html','显存估算','GPU memory')),
 'multimodal':(
  r'多模态|全模态|图文检索|视觉语言|双目视频|multimodal|multi-modal|vision.language|\bVLMs?\b|visual reasoning|image.text|audio.visual|video understanding',
  ('多模态','Multimodal AI'),('视觉、语言与声音的对齐','Vision, language and sound'),
  ('给模型一张菜单和一段提问，它是读懂了图片，还是靠常识猜了答案？换掉图片中的一个数字，就能开始检验。',
   'Can a model read a menu or is it guessing from prior knowledge? Change a single price in the image and see whether its answer follows.'),
  [('输入对照','Input controls','对同一问题分别提供原图、遮挡关键区域的图和纯文字。比较答案变化，识别模型真正依赖的证据。','Ask the same question with the image, with a crucial region masked and with text alone. Check which evidence changes the answer.'),
   ('定位误差','Grounding errors','描述准确不代表位置正确。把物体识别和区域定位分开评分，观察小目标和遮挡场景下的差别。','Score object identity and location separately. Compare small objects with large ones and repeat with partial occlusion.')],
  ('iou','nms'),('lab-compare.html','论文对比','Compare papers')),
 'aigc':(
  r'AIGC|文生图|图生视频|文生视频|视频模型|(?:图像|视频|音乐|音频|3D)生成|生成(?:式|双目|图像|视频)|Seedance|Sora\b|FLUX\b|image generation|edit images|generating videos|AI video|(?:video|3D|audio|music) generation|text.to.(?:video|image)|generative (?:video|image)|world simulation',
  ('AIGC','Generative media'),('图像、视频与 3D 生成','Image, video and 3D generation'),
  ('一帧清晰的样图无法解释整段视频的质量。让角色转身、经过遮挡，再回到镜头前，观察纹理和几何是否接得上。',
   'A sharp frame tells you little about a complete clip. Track a subject through a turn or an occlusion and compare the geometry and textures when it returns.'),
  [('一致性','Consistency','固定输入，在同一位置截取多个时刻的画面。区分镜头移动带来的透视变化与物体本身的形变。','Compare frames at several points in the same sequence. Separate perspective changes due to camera movement from changes in object shape.'),
   ('可控性','Control','只改一个提示词或相机参数，记录目标元素是否变化、其余内容能否保持稳定。保留失败样例，避免只比较最佳输出。','Change a single instruction or camera setting. Check whether the intended attribute changes and the rest stays fixed. Include failed attempts.')],
  ('mvsnet-fusion','gaussian-blur'),('lab-cost.html','用量估算','Cost estimator'))}

def paths():
    return ['topic-'+slug+'.html' for slug in TOPICS]

def links(en=False,active=''):
    i=int(en)
    return '<div class="topic-tabs"><b>'+('Research topics' if en else '研究专题')+'</b>'+''.join(
        f'<a href="topic-{slug}.html"'+(' aria-current="page"' if active==slug else '')+'>'+v[1][i]+'</a>'
        for slug,v in TOPICS.items())+'</div>'

def stories(pattern,book,en):
    seen=set()
    for e in sorted(book.get('daily',[]),key=lambda x:x['span'],reverse=True):
        if not e['closed']:continue
        for j,r in enumerate(e['rows']):
            title,body=(r[1],r[3]) if en else e['texts'][r[5]]
            key=re.sub(r'[\W_]','',title.casefold())
            if not re.search(pattern,title,re.I) or r[-1] in seen or key in seen:continue
            seen.update((key,r[-1]))
            yield e['span'],e['path']+'#story-'+str(j),title,body

def view(slug,book,papers,posts,en=False):
    pattern,names,titles,lead,lenses,notes,tool=TOPICS[slug]
    i=int(en)
    def tr(zh,eng):return eng if en else zh
    out=links(en,slug)+f'<section class="topic-grid t-{slug}"><div><p class="topic-lead">{lead[i]}</p><div class="topic-lenses">'
    for k,row in enumerate(lenses,1):
        out+=f'<div><small>0{k}</small><h2>{row[i]}</h2><p>{row[i+2]}</p></div>'
    rows=list(stories(pattern,book,en))[:18]
    out+='</div><h2 class="topic-heading">'+tr('近期报道','Recent coverage')+'</h2>'
    if not rows:out+='<p>'+tr('暂未收录同题日报。','No matching daily stories yet.')+'</p>'
    for day,href,title,body in rows:
        summary=next((s.strip() for s in body.splitlines() if s.strip() and s.strip()!=title),'')
        if len(summary)>155:
            summary=shorten(summary,150 if en else 100)
        out+=f'<a class="topic-item" href="{href}"><time>{day}</time><div><h3>{esc(title)}</h3>'+ (f'<p>{esc(summary)}</p>' if summary else '')+'</div></a>'
    out+='</div><aside><h2>'+tr('基础阅读','Foundations')+'</h2>'
    paths={title:quote(path) for path,title,_ in posts}
    for key in notes:
        original,_,_,name,*_=next(g for g in GUIDES if g[1]==key)
        href='note-'+key+'.html' if en else paths[original]
        out+=f'<a href="{href}">{tr(esc(original),esc(name))} →</a>'
    out+=f'<a href="{tool[0]}">{tool[1+i]} →</a>'
    picks=[(r['title'] if en else title,url) for r,url,title,_ in papers if re.search(pattern,r['title']+' '+title,re.I)][:4]
    if picks:
        out+='<h2>'+tr('热门论文','Trending papers')+'</h2>'
        for title,url in picks:out+=f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(title)} ↗</a>'
    out+='<a class="topic-back" href="ai.html">'+tr('浏览全部 AI 简报','Browse AI briefings')+' →</a></aside></section>'
    return out
