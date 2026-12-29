<section id="visitors" aria-labelledby="world-heading">
  <div class="world-copy">
    <span class="world-label">VISITOR ATLAS</span>
    <h2 id="world-heading">访客地图</h2>
    <dl><div><dt>今日浏览</dt><dd id="today-pv">—</dd></div><div><dt>今日访客</dt><dd id="today-uv">—</dd></div><div><dt>近 30 天浏览</dt><dd id="month-pv">—</dd></div></dl>
    <div class="world-sub">近 30 天 · 国家和地区 <span id="place-count"></span></div>
    <div id="places"></div>
    <p id="world-state" role="status">正在读取访问统计…</p>
    <details><summary>统计与隐私</summary>按北京时间统计。每天用加密摘要对 IP 去重，访客数为估算值。本站数据库不保存原始 IP，次日清理临时标识。地图仅标注地区中心，网络代理可能影响归属。浏览量、访客估算、地区、来源类别和公开文章浏览量按日分别汇总并长期保留。统计接口不收集来源网址、搜索词和个人阅读记录。前台阅读满 10 秒后记录一次，离开时补充停留秒数、是否到达文末和是否跨日回访。浏览器本地只为回访统计保存上次阅读日期。按文章和小时计算独立的去重摘要，正常巡检时三小时内清理，分时排行数据保留 30 天，阅读质量按日长期汇总。启用 DNT 或 GPC 时不计入访问。<br>地图数据来自 Natural Earth 和 <a href="https://github.com/mledoze/countries" rel="noopener">world-countries</a>（<a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>）。</details>
  </div>
  <div class="world-stage">
    <canvas id="earth" width="680" height="680" tabindex="0" aria-label="访客地球仪，可拖动或用方向键旋转"></canvas>
    <div><span id="world-focus">拖动地球旋转</span><button type="button" id="spin" aria-pressed="false">自动旋转</button></div>
  </div>
</section>
