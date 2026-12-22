<div class="tool-actions"><button id="add-paper">＋ 添加论文</button><button id="demo">载入对比示例</button><button id="clear-papers">清空</button><button id="save-papers" class="primary">导出 Markdown ↓</button></div>
<p class="muted">支持 2–4 篇论文。可从近期热门论文开始，或直接粘贴原文。提取功能仅填入空白栏，匹配摘要中的线索，实验条件需要核对全文。</p>
<div id="comparisons"></div>
<template id="paper-form">
<section class="note">
<div class="bar"><b></b><button class="remove">移除</button></div>
<select class="pool" aria-label="选择论文"><option value="">自行填写或选取热门论文</option><!--papers--></select>
<a class="original" target="_blank" rel="noopener noreferrer" hidden>去 arXiv 核对原文 ↗</a>
<label>论文标题<textarea rows="2" class="name"></textarea></label>
<label>论文摘要 / 原文摘录<textarea rows="5" class="source"></textarea></label>
<button class="extract">从摘录提取线索</button>
<label>研究问题<textarea rows="3" class="problem"></textarea></label>
<label>核心方法<textarea rows="4" class="method"></textarea></label>
<label>数据集 / 评测环境<textarea rows="2" class="data"></textarea></label>
<label>指标和实验结果<textarea rows="4" class="scores"></textarea></label>
<label>局限与复现要点<textarea rows="3" class="limits"></textarea></label>
</section>
</template>
<div id="findings" aria-live="polite"></div>
