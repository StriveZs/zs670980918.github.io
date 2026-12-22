<div id="cost" class="instrument">
<div class="fields">
<label>单次输入 Token<input id="tokens-in" type="number" min="0" value="8000"></label>
<label>单次输出 Token<input id="tokens-out" type="number" min="0" value="1500"></label>
<label>输入单价 / 百万 Token<input id="price-in" type="number" min="0" step="any" value="1"></label>
<label>输出单价 / 百万 Token<input id="price-out" type="number" min="0" step="any" value="4"></label>
<label>每天请求次数<input id="calls" type="number" min="1" value="10"></label>
<label>计价货币<select id="currency"><option>USD</option><option>CNY</option></select></label>
</div><div><small>预计 30 天费用</small><output id="bill" aria-live="polite"></output><p id="unit"></p><p>单价为演示值。请按服务商报价填写，货币选项只标记单位。</p></div>
</div>
