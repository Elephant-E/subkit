/* 视图：sources */
export const VIEW = `<section id="view-sources" class="view hide">
      <header class="page">
        <h1>源</h1>
        
        <span class="sp"></span>
        <button class="btn primary" id="add-source">添加</button>
        <button class="btn" id="pick">导入文件</button>
        <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
      </header>

      <div class="card">
        <div class="card-head"><span class="card-title">订阅源</span><span class="meta" id="src-count"></span><span class="sp"></span>
          <button class="btn link" id="refresh-src">刷新状态</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>源</th><th>流量</th><th>到期</th><th>节点</th><th>更新</th><th>状态</th><th class="r">操作</th></tr></thead>
          <tbody id="source-body"><tr><td colspan="7" class="empty">还没有源</td></tr></tbody>
        </table></div>
      </div>

    </section>`;
