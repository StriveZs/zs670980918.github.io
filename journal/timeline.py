"""A dated index of published coverage. Never infer release dates from the feed."""
from collections import Counter
import re,json
from html import escape
from publishing import validate

COMPANIES={
 'OpenAI':r'openai|chatgpt|\bgpt[- ]|codex|sora\b',
 'Google':r'google|谷歌|gemini|gemma|deepmind|veo\s?\d',
 'Anthropic':r'anthropic|claude','Meta':r'\bmeta\b|llama(?!\.cpp)',
 'NVIDIA':r'nvidia|英伟达|cuda\b','Microsoft':r'microsoft|微软|copilot',
 '阿里巴巴':r'qwen|通义|阿里','DeepSeek':r'deepseek|深度求索',
 '字节跳动':r'字节跳动|bytedance|豆包|seedance','腾讯':r'tencent|腾讯|混元',
 'Apple':r'苹果|\bapple\b','Hugging Face':r'hugging face|\btransformers\b'}
TOPICS={
 '多模态':r'多模态|语音|视觉|multimodal|speech|audio|vision|embedding|图文',
 '3D 与世界模型':r'\b3d|三维|world model|世界模型|双目|点云|gaussian|nerf',
 '生成式 AI':r'aigc|生成|视频|音乐|video|diffusion|image|generative',
 '智能体':r'agent|智能体|codex|computer use|mcp\b',
 '训练与推理':r'训练|推理|部署|inference|cuda|vllm|training|fine.tun|quantiz|llama\.cpp|token',
 '机器人':r'机器人|具身|robot|embodied|自动驾驶',
 '评测与安全':r'eval|benchmark|safety|security|评测|安全|风险|隐私|攻击|对齐'}
def matches(mapping,text):
    return [k for k,v in mapping.items() if re.search(v,text,re.I)]

def timeline(records):
    events=[]
    seen=set()
    for path in sorted(records):
        if not path.startswith('ai-daily-'):continue
        for j,(kind,source,title,stamp,body,url,_) in enumerate(records[path]['stories']):
            if url in seen:continue
            seen.add(url)
            companies=matches(COMPANIES,source+' '+title)
            topics=matches(TOPICS,title) or matches(TOPICS,body[:160]) or ['其他方向']
            category=('论文' if kind=='论文' or 'arxiv.org/' in url else
              '开源项目' if kind=='开源' or 'github.com/' in url else
              '模型' if kind=='模型' or re.search('GPT|Gemini|Claude|LLM|模型|Qwen|DeepSeek',title,re.I)
              else '研究' if kind=='研究' else '应用与产业')
            events.append([stamp[:10],title,source,companies,topics,category,path+'#story-'+str(j),validate(url),body.split('\n')[0][:170]])
    events.sort(key=lambda r:r[0],reverse=True)
    return 'window.aiHistory='+json.dumps(events,ensure_ascii=False,separators=(',',':'))+';\n'

def timeline_view():
    return """<section id="history"><div class="bar"><h2>技术演进时间轴</h2><a href="radar.html">实时榜单 →</a></div>
    <div class="history-tools"><input type="search" placeholder="模型、论文、项目或关键词" aria-label="搜索时间轴">
    <select aria-label="相关机构"></select><select aria-label="技术方向"></select><select aria-label="内容类型"></select>
    <button id="history-clear">重置</button></div>
    <div class="history-summary"><b role="status"></b>按报道日期排列 · 方向和相关机构由关键词匹配</div>
    <div class="history-layout"><div id="history-months" aria-label="按月份筛选"></div>
    <div><div id="history-list"></div><button id="history-more">继续向前回看 ↓</button></div></div></section>"""
