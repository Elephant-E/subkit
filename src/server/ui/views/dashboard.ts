/* 视图：dashboard */
export const VIEW = `<section id="view-subs" class="view">
      <header class="page">
        <h1>仪表盘</h1>
        <label class="switch" title="开启后外部可访问"><input type="checkbox" id="enabled" aria-label="订阅开关"/><span class="track"></span></label>
      </header>

      <div class="card" id="overview">
        <div class="card-head"><span class="card-title">概览</span><span class="sp"></span><span class="meta" id="ov-updated"></span></div>
        <div class="body bar">
          <div class="stat"><b id="ov-nodes">0</b><span>可用节点</span></div>
          <div class="stat"><b id="ov-sources">0</b><span>订阅源</span></div>
          <div class="stat"><b id="ov-failed">0</b><span>失败源</span></div>
          <div class="stat"><b id="ov-state">—</b><span>订阅状态</span></div>
        </div>
      </div>

      <div class="card urls" id="urls"></div>

      <div class="grid2">
        <div class="card">
          <div class="card-head"><span class="card-title">客户端支持</span><span class="meta" id="client-total"></span></div>
          <div class="body" id="client-matrix"></div>
        </div>
        <div class="card">
          <div class="card-head"><span class="card-title">协议分布</span><span class="meta" id="type-total"></span></div>
          <div class="body chips" id="type-chips"></div>
        </div>
      </div>

    </section>`;
