/* 视图：nodes */
export const VIEW = `<section id="view-nodes" class="view hide">
      <header class="page">
        <h1>节点</h1>
        <span class="pill" id="node-count">0 / 0</span>
        <span class="sp"></span>
        <input type="search" id="node-search" placeholder="搜索名称/服务器/类型" class="search"/>
        <select id="node-type"><option value="">全部协议</option></select>
        <select id="node-origin"><option value="">全部来源</option></select>
        <button class="btn" id="node-enable-all">全部启用</button>
        <button class="btn" id="node-disable-all">全部禁用</button>
      </header>
      <div class="card">
        <div class="card-head"><span class="card-title">节点</span><span class="sp"></span>
          <button class="btn" id="pick-node-file">导入文件</button>
          <input type="file" id="node-file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
          <button class="btn" id="save-manual">保存</button>
        </div>
        <div class="body tight"><textarea id="manual-nodes" placeholder="节点链接 / base64 / Clash YAML / sing-box JSON"></textarea>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">节点列表</span><span class="meta" id="node-meta"></span></div>
        <div class="grp-head-row node-cols">
          <span>名称</span><span>协议</span><span>服务器</span><span>端口</span><span>传输</span><span>来源</span><span class="r">启用</span>
        </div>
        <div class="grp-list" id="node-body"><div class="empty">加载中</div></div>
      </div>
    </section>`;
