"""Independent static tools with one shared directory."""
from html import escape
from pathlib import Path
from front import popular

TOOLS={
    'compare':('论文对比','按研究问题、方法、数据集和结果横向对照，导出阅读笔记。','⇄'),
    'bibtex':('BibTeX 整理','导入文献库，核对重复条目，统一字段顺序与引用键。','@'),
    'latex':('LaTeX 公式编辑器','插入常用数学结构，实时预览，导出公式源码或 MathML。','∑'),
    'paper':('论文助手','通过 arXiv 编号打开原文，生成中文精读提纲。','¶'),
    'compound':('金融复利计算器','按月定投，比较本金与收益，查看逐年变化并导出 CSV。','↗'),
    'cost':('模型费用','按输入输出单价与日调用次数估算每月开销。','×'),
    'memory':('推理显存','估算模型权重与 KV 缓存占用，比较不同精度配置。','▦'),
}
GROUPS=[('论文与写作',['compare','bibtex','latex','paper']),('金融计算',['compound']),('模型与推理',['cost','memory'])]

def build_lab(page,sections,feeds,papers):
    directory=''
    pool=''.join(f'<option value="{p["id"]}" data-summary="{escape(p["summary"])}" data-title="{escape(p["title"])}">{escape(title)}</option>' for p,url,title,summary in popular(feeds,papers))
    for j,(group,keys) in enumerate(GROUPS,1):
        directory+=f'<section class="tool-group"><div class="bar news"><h2>{group}</h2><small>0{j} / 03</small></div><div class="tool-cards">'
        for key in keys:
            title,description,mark=TOOLS[key]
            slug='lab-'+key
            directory+=f'<a href="{slug}.html"><i>{mark}</i><div><h3>{title}</h3><p>{description}</p></div><span>↗</span></a>'
            sections.append((slug,title,None,'LAB  /  '+group,title,description))
            panel=Path(__file__).with_name(slug+'.inc').read_text(encoding='utf8').replace('<!--papers-->',pool)
            body=f'<section class="bench"><div class="bar"><a href="lab.html">← 全部工具</a><small>本地处理 · 不上传输入内容</small></div>{panel}</section>'
            scripts='<script src="katex/katex.min.js"></script>' if key=='latex' else ''
            scripts+='<script src="'+('extras' if key in ('cost','memory','paper') else 'tools')+'.js"></script>'
            page(len(sections)-1,body,scripts=scripts)
        directory+='</div></section>'
    page(6,directory)
