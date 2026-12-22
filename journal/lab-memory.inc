<div id="memory" class="instrument">
<div class="fields">
<label>模型参数量（十亿）<input id="params" type="number" min="0.01" step="any" value="7"></label>
<label>权重精度<select id="bits"><option value="16">FP16 / BF16</option><option value="8">INT8</option><option value="4">INT4</option></select></label>
<label>网络层数<input id="layers" type="number" min="1" value="32"></label>
<label>KV 头数<input id="kv" type="number" min="1" value="8"></label>
<label>每头维度<input id="width" type="number" min="1" value="128"></label>
<label>上下文 Token 数<input id="length" type="number" min="1" value="8192"></label>
</div><div><small>权重与 KV 缓存合计</small><output id="vram" aria-live="polite"></output><p id="parts"></p><p>估算单序列、全层注意力、16 位 KV 缓存。实际运行还需激活值、量化元数据和框架开销。</p></div>
</div>
