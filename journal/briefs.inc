<section class="brief-library" aria-label="检索简报">
  <div class="brief-toolbar">
    <input type="search" id="brief-query" aria-label="检索简报标题、来源和正文" placeholder="搜索标题、来源和正文…">
    <select id="brief-channel" aria-label="栏目"><option value="">全部栏目</option><option value="ai">AI 前沿</option><option value="finance">金融前沿</option></select>
    <select id="brief-period" aria-label="周期"><option value="">全部周期</option><option value="daily">日报</option><option value="weekly">周报</option><option value="monthly">月报</option></select>
    <button id="brief-stars" aria-pressed="false">☆ 只看收藏</button>
  </div>
  <div class="brief-layout">
    <aside class="brief-calendar" aria-label="出刊日历">
      <div class="bar"><h2>出刊日历 <small id="brief-grid-month"></small></h2><button id="brief-all">全部日期</button></div>
      <div class="month-chooser">
        <button id="brief-prev" aria-label="上一个有出刊的月份">‹</button>
        <select id="brief-year" aria-label="年份"></select><select id="brief-month" aria-label="月份"></select>
        <button id="brief-next" aria-label="下一个有出刊的月份">›</button>
      </div>
      <div id="brief-grid"></div>
      <div class="calendar-key"><span class="ink-ai">AI 前沿</span><span class="ink-finance">金融前沿</span></div>
      <p>按北京时间 21:00 截稿。周报归入周日，月报归入月末。仅收录已出刊的简报。</p>
      <p>收藏仅保存在当前浏览器中。</p>
    </aside>
    <div class="brief-list">
      <div class="bar"><h2 id="brief-heading">全部期次</h2><button id="brief-reset">重置筛选</button></div>
      <p id="brief-status" role="status"></p>
      <div id="brief-results"></div>
      <button id="brief-more" hidden>加载更多 ↓</button>
      <noscript>请启用 JavaScript 使用日历与检索，或直接阅读 <a href="ai.html">AI 简报</a> 和 <a href="finance.html">金融简报</a>。</noscript>
    </div>
  </div>
</section>
