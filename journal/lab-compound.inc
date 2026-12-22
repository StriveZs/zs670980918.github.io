<div class="returns"><div class="finance-fields">
<label>初始本金（元）<input id="principal" type="number" min="0" max="1000000000000" step="any" value="100000"></label>
<label>每月追加（元）<input id="payment" type="number" min="0" max="1000000000" step="any" value="2000"></label>
<label>预期年化收益率（%）<input id="rate" type="number" min="-99.99" max="100" step="any" value="6"></label>
<label>投资年数（1–60）<input id="years-invested" type="number" min="1" max="60" value="20"></label>
<label>定投时间<select id="timing"><option value="end">每月末</option><option value="start">每月初</option></select></label>
</div><div class="projection">
<small>预计期末资产（元）</small><output id="balance" aria-live="polite"></output><div id="totals"></div>
<svg id="growth" viewBox="0 0 540 252" role="img" aria-label="每年期末资产与累计投入曲线"></svg>
<p id="finance-status" role="status"></p></div></div>
<div class="bar"><h2>年度明细</h2><button id="csv">导出 CSV ↓</button></div>
<div class="ledger"><table><thead><tr><th>年末</th><th>累计投入</th><th>累计收益</th><th>期末资产</th></tr></thead><tbody id="yearly"></tbody></table></div>
<p class="muted">按有效年化收益率折算月收益率，每月复利。假设收益率恒定，不含手续费、税费和通胀。实际投资可能亏损。</p>
