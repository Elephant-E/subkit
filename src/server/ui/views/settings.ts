/* 视图：settings */
export const VIEW = `<section id="view-settings" class="view hide">
      <header class="page"><h1>设置</h1><span class="sp"></span>
        <span class="meta" id="set-msg"></span>
        <button class="btn primary" id="save-settings">保存</button>
      </header>

      <div class="card">
        <div class="card-head"><span class="card-title">订阅</span></div>
        <div class="form">
          <label class="field"><span>订阅密钥</span>
            <div class="bar"><input type="text" id="set-token"/></div>
          </label>
          <label class="field"><span>更新间隔（小时）</span><input type="number" id="set-update-interval" min="1" max="168" placeholder="6"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">节点命名</span></div>
        <div class="form">
          <div class="bar bar-lg full">
            <label class="check"><input type="checkbox" id="set-emoji"/><span>国旗 emoji</span></label>
            <label class="check"><input type="checkbox" id="set-prefix"/><span>序号前缀</span></label>
            <label class="check"><input type="checkbox" id="set-sort"/><span>按名称排序</span></label>
          </div>
          <label class="field full"><span>改名规则</span>
            <textarea id="set-rename" class="rules" placeholder="旧名=>新名（每行一条）/正则/gi=>新名"></textarea>
          </label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">流量展示</span></div>
        <div class="form">
          <label class="field"><span>总量（GB）</span><input type="text" id="set-total" placeholder="0"/></label>
          <label class="field"><span>已用（GB）</span><input type="text" id="set-used" placeholder="0"/></label>
          <label class="field"><span>到期时间戳（秒）</span><input type="text" id="set-expire" placeholder="0"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">抓取</span></div>
        <div class="form">
          <label class="field full"><span>代理地址</span><input type="text" id="set-fetch-proxy" placeholder="https://proxy/?url=（留空则直连）"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">伪装</span></div>
        <div class="form">
          <label class="field"><span>模式</span>
            <select id="set-mask">
              <option value="off">关闭（404）</option>
              <option value="nginx">nginx 欢迎页</option>
              <option value="redirect">302 跳转</option>
              <option value="proxy">反向代理</option>
            </select>
          </label>
          <label class="field"><span>目标地址</span><input type="text" id="set-mask-target" placeholder="https://example.com"/></label>
        </div>
      </div>
    </section>`;
