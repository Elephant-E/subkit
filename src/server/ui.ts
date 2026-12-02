export function renderUi(nonce = ''): string {
  const n = nonce ? ` nonce="${nonce}"` : '';
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>subkit</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23161618'/><path d='M9 16h14M16 9v14' stroke='%23f2f2f4' stroke-width='2.4' stroke-linecap='round'/></svg>"/>
<style${n}>
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#0c0c0e;--side:#0f0f11;--card:#151517;--card-2:#191a1d;--hover:#1f2023;
  --border:#26262a;--border-2:#33343a;
  --text:#f0f0f2;--text-2:#a2a2ab;--text-3:#8f8f9a;
  --accent:#7aa2ff;--accent-soft:#1b2740;--accent-border:#2f4370;
  --ok:#4ade80;--ok-soft:#122a1c;
  --code:#101012;
  --r:10px;--r-sm:7px;
}
html,body{height:100%}
body{background:var(--bg);color:var(--text);font-size:13.5px;line-height:1.5;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased}
.app{display:flex;height:100%}
aside{width:232px;flex:none;background:var(--side);border-right:1px solid var(--border);
  padding:18px 12px;display:flex;flex-direction:column;gap:18px}
.brand{font-size:16px;font-weight:650;letter-spacing:-.02em;padding:2px 10px 6px}
aside nav{display:flex;flex-direction:column;gap:4px}
aside nav button{display:flex;align-items:center;gap:11px;background:none;border:0;color:var(--text-2);
  padding:10px 12px;border-radius:10px;font-size:14.5px;cursor:pointer;text-align:left;transition:.12s;white-space:nowrap;flex:none}
aside nav button svg{width:18px;height:18px;flex:none;opacity:.72}
aside nav button:hover{background:var(--hover);color:var(--text)}
aside nav button.on{background:var(--card-2);color:var(--text);font-weight:550}
aside nav button.on svg{opacity:1;color:var(--accent)}

main{flex:1;min-width:0;display:flex;flex-direction:column;padding:18px 24px 22px;gap:16px}
header.page{display:flex;align-items:center;gap:10px;flex:none;flex-wrap:wrap}
header.page h1{font-size:19px;font-weight:650;letter-spacing:-.02em;white-space:nowrap;flex:none}
header.page .sp{flex:1}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:2px 9px;border-radius:999px;
  border:1px solid var(--border);color:var(--text-2)}
.pill.on{background:var(--ok-soft);border-color:transparent;color:var(--ok)}
.pill .dot{width:5px;height:5px;border-radius:50%;background:currentColor}
.switch{position:relative;display:inline-flex;cursor:pointer}
.switch input{position:absolute;opacity:0;width:0;height:0}
.switch .track{width:36px;height:21px;border-radius:999px;background:var(--border-2);transition:background .16s;position:relative}
.switch .track:after{content:"";position:absolute;top:3px;left:3px;width:15px;height:15px;border-radius:50%;
  background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.35);transition:transform .16s}
.switch input:checked+.track{background:var(--ok)}
.switch input:checked+.track:after{transform:translateX(15px)}
.switch input:focus-visible+.track{box-shadow:0 0 0 3px var(--accent-soft);outline:1px solid var(--accent)}
.btn.primary:focus-visible{outline-color:#7aa7ff}

.btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:8px;
  border:1px solid var(--border-2);background:var(--card-2);color:var(--text);font-size:13px;cursor:pointer;transition:.12s}
.btn:hover{background:var(--hover);border-color:#3d3e45}
.btn.primary{background:#f0f0f2;border-color:#f0f0f2;color:#0c0c0e;font-weight:550}
.btn.primary:hover{background:#fff;border-color:#fff}
.btn.link{border:0;background:none;color:var(--text-2);height:auto;padding:2px 4px;min-width:56px;text-align:center}
.btn.link:hover{color:var(--text);background:none}
.btn.link.danger:hover{color:#ff6b60}
.btn svg{width:14px;height:14px}

.card{background:var(--card);border:1px solid var(--border);border-radius:var(--r);display:flex;flex-direction:column;min-height:0}
.card-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border);flex:none;min-height:48px}
.card-title{font-size:13.5px;font-weight:600;color:var(--text);letter-spacing:.01em}
.card-head .sp{flex:1}
.meta{color:var(--text-3);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.urls{flex:none}
.urls .row{display:flex;align-items:center;gap:14px;padding:11px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .12s}
.urls .row:hover{background:var(--hover)}
.urls .row:last-child{border-bottom:0}
.urls .k{width:104px;flex:none;font-size:12.5px;color:var(--text-2);white-space:nowrap}
.urls .v{flex:1;min-width:0;font-family:ui-monospace,"SF Mono",monospace;font-size:12px;color:var(--text-2);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.urls .row.off .v{color:var(--text-3);opacity:.6}

.panels{flex:1;display:grid;grid-template-columns:1fr 1.05fr;gap:14px;min-height:0}
.panel .body,.card>.body{flex:0 0 auto;min-height:0;padding:14px 16px}
#output{min-height:200px;max-height:440px}
#manual-nodes{width:calc(100% - 24px);margin:12px;height:150px;min-height:150px;font-size:12px;line-height:1.7;padding:10px 12px;
  background:var(--code);border:1px solid var(--border);border-radius:10px;white-space:pre-wrap;word-break:break-all;resize:vertical}
#manual-nodes::placeholder{color:var(--text-3)}
.parse-hint{margin:0 12px 12px;padding:8px 10px;border-radius:8px;background:var(--card-2);
  border:1px solid var(--border);font-size:12px;color:var(--text-2);min-height:32px;line-height:1.6;word-break:break-all}
.parse-hint.bad{border-color:#5a2a26;color:#ff9a90}
.parse-hint.ok{border-color:#2c4f3a;color:#8fd3a6}
#edit-content{height:360px;min-height:220px}
.card>.body.tight{padding:0}
textarea{width:100%;height:100%;min-height:120px;resize:none;background:var(--code);
  border:1px solid var(--border);border-radius:var(--r-sm);color:var(--text);padding:10px;outline:none;
  font-family:ui-monospace,"SF Mono","Fira Code",monospace;font-size:12px;line-height:1.75;transition:border-color .12s}
textarea::placeholder{color:var(--text-3)}
textarea:focus{border-color:var(--accent-border)}
pre{margin:0;height:100%;overflow:auto;background:var(--code);border:1px solid var(--border);border-radius:var(--r-sm);
  padding:10px;font-family:ui-monospace,"SF Mono","Fira Code",monospace;font-size:12px;line-height:1.75;
  color:var(--text-2);white-space:pre-wrap;word-break:break-all}
pre.err{color:#ff8f85;border-color:#4a2b28;background:#1a1211}
pre.empty{color:var(--text-3)}

input[type=text],input[type=url],input[type=number],input[type=password],input[type=search],select{background:var(--card-2);border:1px solid var(--border-2);border-radius:8px;
  color:var(--text);font-size:13px;height:30px;padding:0 10px;outline:none;font-family:inherit;transition:.12s}
input[type=text]:focus,input[type=url]:focus,input[type=number]:focus,input[type=search]:focus,select:focus{border-color:var(--accent-border);box-shadow:0 0 0 3px var(--accent-soft)}
select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-right:26px;
  background-image:linear-gradient(45deg,transparent 50%,var(--text-3) 50%),linear-gradient(135deg,var(--text-3) 50%,transparent 50%);
  background-position:calc(100% - 14px) 52%,calc(100% - 9px) 52%;background-size:4px 4px,4px 4px;background-repeat:no-repeat}

table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:12px;font-weight:500;color:var(--text-3);padding:8px 12px;white-space:nowrap;border-bottom:1px solid var(--border);position:sticky;top:0;background:var(--card);z-index:1}
td{padding:8px 12px;border-bottom:1px solid var(--border);color:var(--text-2);vertical-align:middle;font-size:12.5px;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover td{background:var(--hover)}
td.n{color:var(--text);font-weight:500}
td.r{text-align:left;white-space:nowrap}
th.r{text-align:left}
.mono{font-family:ui-monospace,"SF Mono",monospace;font-size:12px}
.tag{display:inline-block;margin-left:6px;font-size:11px;padding:0 7px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent-border)}
.empty{padding:26px 12px;text-align:center;color:var(--text-3);font-size:12.5px}
.hide{display:none}
.fill{flex:1;min-height:0;overflow:auto}
.scroll{overflow:auto}
.sec{border-top:1px solid var(--border)}
.bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bar-lg{gap:18px}
.toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);opacity:0;pointer-events:none;
  background:#1f2024;border:1px solid #33343a;color:var(--text);padding:8px 14px;border-radius:8px;
  font-size:12.5px;transition:.18s;z-index:50}
.toast.show{opacity:1;transform:translate(-50%,0)}
.toast.err{border-color:#5a2a26;color:#ff9a90}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.view{display:flex;flex-direction:column;flex:1;min-height:0;gap:16px;overflow:auto;padding-right:2px}
.view>.card{flex:none}
#view-subs .panels{flex:none;min-height:300px}
.view.hide{display:none}
.panel.full{grid-column:1/-1}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:60}
.modal.hide{display:none}
.modal-card{width:min(560px,92vw);background:var(--card,#141518);border:1px solid var(--border);border-radius:var(--r);overflow:hidden}
.modal-head{padding:12px 16px;border-bottom:1px solid var(--border);font-size:13px;font-weight:600}
.modal-body{padding:14px 16px}
.modal-body textarea{width:100%;height:150px;resize:vertical}
.modal-card.wide{width:min(760px,94vw)}
.modal-form{grid-template-columns:1fr 1fr;padding:0}
.modal-form .full{grid-column:1/-1}
.modal-form .parse-hint{margin:0}
.modal-body .modal-form{padding:0}
.modal-foot{display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid var(--border)}
.table-wrap{max-height:none;overflow:visible}
.table-wrap table{min-width:0}
@media (max-width:1130px){
  #view-nodes th:nth-child(4),#view-nodes td:nth-child(4),
  #view-nodes th:nth-child(5),#view-nodes td:nth-child(5),
  #view-nodes th:nth-child(6),#view-nodes td:nth-child(6){display:none}
  #view-sources th:nth-child(3),#view-sources td:nth-child(3),
  #view-sources th:nth-child(5),#view-sources td:nth-child(5){display:none}
  #view-configs th:nth-child(3),#view-configs td:nth-child(3),
  #view-configs th:nth-child(4),#view-configs td:nth-child(4){display:none}
}
@media (max-width:760px){
  #view-sources th:nth-child(2),#view-sources td:nth-child(2),
  #view-sources th:nth-child(4),#view-sources td:nth-child(4){display:none}
  #view-configs th:nth-child(2),#view-configs td:nth-child(2){display:none}
}
@media (max-width:620px){
  main{padding:14px 12px 18px}
  header.page h1{font-size:17px}
  .search{min-width:0;flex:1}
  .urls .row{padding:10px 12px;gap:8px}
  .urls .k{width:auto;flex:1;font-size:12.5px}
  .urls .v{display:none}
  aside nav button{font-size:12px;padding:6px 8px;gap:5px;white-space:nowrap}
  aside{padding:10px 8px;gap:8px}
  .brand{font-size:14px;padding:0 4px 0 0}
  aside nav button svg{width:16px;height:16px}
  #view-nodes th:nth-child(4),#view-nodes td:nth-child(4){display:none}
  #view-sources th:nth-child(4),#view-sources td:nth-child(4){display:none}
  th,td{padding:8px 10px}
}
#overview .body{display:flex;gap:28px;padding:14px 16px;flex-wrap:wrap}
.st{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;border:1px solid var(--border)}
.st.ok{color:#7fd1a0;border-color:#2c4f3a}
.st.bad{color:#ff9a90;border-color:#5a2a26}
.mrow{display:flex;align-items:center;gap:10px;padding:5px 0;font-size:12.5px}
.mrow .k{width:110px;flex:none;color:var(--text-2)}
.mrow progress{flex:1;height:6px;appearance:none;border:0;border-radius:999px;background:var(--card-2);overflow:hidden}
.mrow progress::-webkit-progress-bar{background:var(--card-2);border-radius:999px}
.mrow progress::-webkit-progress-value{background:var(--accent);border-radius:999px}
.mrow progress::-moz-progress-bar{background:var(--accent);border-radius:999px}
.mrow .n{width:44px;text-align:right;font-family:ui-monospace,"SF Mono",monospace;color:var(--text-2)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid var(--border);color:var(--text-2)}
.chip b{color:var(--text);font-weight:600;margin-left:6px}
@media (max-width:900px){.grid2{grid-template-columns:1fr}}
.stat b{display:block;font-size:20px;font-weight:600;letter-spacing:.2px}
.stat span{display:block;margin-top:3px;font-size:12px;color:var(--text-3)}
.body.tight{padding:0}
.search{background:var(--card-2);border:1px solid var(--border-2);border-radius:8px;color:var(--text);
  padding:0 10px;height:30px;font-size:13px;outline:none;min-width:200px}
.bind{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px}
.field{display:flex;flex-direction:column;gap:6px;min-width:0}
.field>.bar{display:flex;align-items:center;gap:8px}
.field>.bar input{flex:1;min-width:0}
.sel{position:relative;display:block;min-width:0}
.sel>select{position:absolute;width:0;height:0;opacity:0;pointer-events:none}
.sel-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;height:30px;padding:0 10px;
  background:var(--card-2);border:1px solid var(--border-2);border-radius:8px;color:var(--text);
  font-size:13px;font-family:inherit;cursor:pointer;transition:.12s}
.sel-btn:hover{border-color:#3d3e45}
.sel-btn .sel-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sel-btn svg{width:12px;height:12px;flex:none;color:var(--text-3);transition:transform .12s}
.sel.open .sel-btn{border-color:var(--accent-border)}
.sel.open .sel-btn svg{transform:rotate(180deg)}
.sel-pop{position:absolute;z-index:70;top:calc(100% + 6px);left:0;min-width:100%;max-height:264px;overflow:auto;
  background:var(--card);border:1px solid var(--border-2);border-radius:10px;padding:4px;
  box-shadow:0 18px 44px rgba(0,0,0,.55)}
.sel-opt{display:block;width:100%;text-align:left;background:none;border:0;color:var(--text-2);font-size:13px;
  font-family:inherit;padding:7px 10px;border-radius:6px;cursor:pointer;white-space:nowrap;transition:.1s}
.sel-opt:hover{background:var(--hover);color:var(--text)}
.sel-opt.on{color:var(--accent);background:var(--accent-soft)}
.sel-up .sel-pop{top:auto;bottom:calc(100% + 6px)}
.sel-up .sel-btn svg{transform:rotate(180deg)}
.bar .sel{min-width:118px}
input[type=checkbox]{accent-color:var(--accent);width:15px;height:15px;margin:0;cursor:pointer}
label.check{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--text-2);cursor:pointer}
.field>span{font-size:11.5px;color:var(--text-3)}
.form{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px 18px;padding:14px 16px}
.form .full{grid-column:1/-1}
.form textarea{height:300px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.check{display:flex;align-items:center;gap:7px;color:var(--text-2);font-size:12.5px;cursor:pointer}
.check input{width:14px;height:14px;accent-color:#7aa2ff}
@media(max-width:520px){
  th:nth-child(3),td:nth-child(3),th:nth-child(4),td:nth-child(4){display:none}
  .card-head .meta{display:none}
}
@media(max-width:860px){
  .app{flex-direction:column;height:auto}
  aside{width:auto;flex-direction:row;align-items:center;gap:8px;border-right:0;border-bottom:1px solid var(--border);padding:10px 12px;overflow-x:auto}
  aside nav{flex-direction:row}
  .brand{padding:0 6px 0 0}
  main{height:auto;padding:12px}
  .panels{grid-template-columns:1fr}
  .panel .body{height:260px}
  .urls .row{height:auto;padding:8px 12px;flex-wrap:wrap}
  .urls .k{width:56px}
  .grid2,.bind{grid-template-columns:1fr}
  .urls .row{flex-wrap:wrap}
}
</style></head>
<body>
<div class="app">
  <aside>
    <div class="brand">subkit</div>
    <nav>
      <button data-view="subs" class="on">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/></svg>
        仪表盘
      </button>
      <button data-view="sources">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2"/></svg>
        源
      </button>
      <button data-view="nodes">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.5 6h7M7 8.4l3.4 7.4M17 8.4l-3.4 7.4"/></svg>
        节点
      </button>
      <button data-view="configs">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h6M14 7h6M4 17h10M18 17h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></svg>
        模板
      </button>
      <button data-view="settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>
        设置
      </button>
    </nav>
  </aside>

  <main>
    <section id="view-subs" class="view">
      <header class="page">
        <h1>仪表盘</h1>
        <span class="pill" id="state"><span class="dot"></span>未开启</span>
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

    </section>

    <section id="view-sources" class="view hide">
      <header class="page">
        <h1>源</h1>
        <span class="meta">每行一个订阅，状态来自源站的 Subscription-Userinfo</span>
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

    </section>

    <section id="view-nodes" class="view hide">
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
        <div class="card-head"><span class="card-title">节点</span><span class="meta">每行一个节点链接，自动保存</span><span class="sp"></span>
          <button class="btn" id="save-manual">保存</button>
        </div>
        <div class="body tight"><textarea id="manual-nodes" placeholder="ss://…&#10;vmess://…&#10;也可以直接粘贴 base64 / Clash YAML / sing-box JSON"></textarea>
          <div class="parse-hint" id="manual-preview">粘贴后自动解析</div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">节点列表</span><span class="meta" id="node-meta"></span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>名称</th><th>协议</th><th>服务器</th><th>端口</th><th>传输</th><th>来源</th><th class="r">启用</th></tr></thead>
          <tbody id="node-body"><tr><td colspan="7" class="empty">加载中…</td></tr></tbody>
        </table></div>
      </div>
    </section>

    <section id="view-configs" class="view hide">
      <header class="page">
        <h1>模板</h1><span class="sp"></span>
        <button class="btn primary" id="new-config">新建</button>
      </header>
      <div class="card">
        <div class="card-head"><span class="card-title">内置模板</span><span class="meta">没有绑定模板时使用，按此版本生成 sing-box 配置</span></div>
        <div class="form">
          <label class="field"><span>sing-box 版本</span>
            <select id="set-version">
              <option value="1.15">1.15</option><option value="1.14">1.14</option>
              <option value="1.13">1.13</option><option value="1.12">1.12</option><option value="1.11">1.11</option>
            </select>
          </label>
        </div>
      </div>

      <div class="card fill">
        <div class="card-head"><span class="card-title">模板列表</span><span class="meta" id="config-count"></span></div>
        <div class="fill" id="config-list"></div>
      </div>
    </section>

    <section id="view-settings" class="view hide">
      <header class="page"><h1>设置</h1><span class="sp"></span>
        <span class="meta" id="set-msg"></span>
        <button class="btn primary" id="save-settings">保存</button>
      </header>

      <div class="card">
        <div class="card-head"><span class="card-title">订阅</span><span class="meta">决定订阅地址与默认内核版本</span></div>
        <div class="form">
          <label class="field"><span>订阅密钥</span>
            <div class="bar"><input type="text" id="set-token"/><button class="btn" data-rotate="main">轮换</button></div>
          </label>
          <label class="field"><span>订阅更新间隔（小时）· 写入 profile-update-interval，客户端按此周期自动拉取</span><input type="number" id="set-update-interval" min="1" max="168" placeholder="6"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">节点输出</span><span class="meta">影响节点名称与文本客户端的分组名</span></div>
        <div class="form">
          <label class="field full"><span>策略组名 · 文本客户端的策略组标签，如 <code>PROXY = select, 节点…</code>；sing-box / mihomo 用模板里的组名</span><input type="text" id="set-group" placeholder="PROXY"/></label>
          <div class="bar bar-lg full">
            <label class="check"><input type="checkbox" id="set-emoji"/><span>国旗 emoji</span></label>
            <label class="check"><input type="checkbox" id="set-prefix"/><span>序号前缀</span></label>
            <label class="check"><input type="checkbox" id="set-sort"/><span>按名称排序</span></label>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">流量展示</span><span class="meta">会以 Subscription-Userinfo 返回给客户端，留空则显示源站数据</span></div>
        <div class="form">
          <label class="field"><span>总量（GB）</span><input type="text" id="set-total" placeholder="0"/></label>
          <label class="field"><span>已用（GB）</span><input type="text" id="set-used" placeholder="0"/></label>
          <label class="field"><span>到期时间戳（秒）</span><input type="text" id="set-expire" placeholder="0"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">抓取</span><span class="meta">来源被墙或启用了 bot 防护时，填一个转发代理</span></div>
        <div class="form">
          <label class="field full"><span>抓取代理（形如 https://proxy/?url= ，留空则直连）</span><input type="text" id="set-fetch-proxy" placeholder="留空则直连"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">伪装</span><span class="meta">非订阅路径的响应方式，用于隐藏面板</span></div>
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
    </section>
  </main>

    <div class="modal hide" id="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">
      <div class="modal-card wide">
        <div class="modal-head"><span id="edit-title">新建模板</span></div>
        <div class="modal-body">
          <div class="form modal-form">
            <label class="field"><span>名称</span><input type="text" id="edit-name"/></label>
            <label class="field"><span>类型</span>
              <select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option><option value="surge">Surge</option><option value="loon">Loon</option><option value="quanx">Quantumult X</option><option value="surfboard">Surfboard</option><option value="quantumult">Quantumult</option></select>
            </label>
            <div class="parse-hint full hide" id="core-note"></div>
            <label class="field" id="version-field"><span>版本</span>
              <select id="edit-version">
                <option value="1.15">1.15</option><option value="1.14">1.14</option>
                <option value="1.13">1.13</option><option value="1.12">1.12</option><option value="1.11">1.11</option>
              </select>
            </label>
            <label class="field full"><span>内容</span><textarea id="edit-content" class="tall" placeholder="{ }"></textarea></label>
            <div class="parse-hint full" id="edit-validate">填写后自动校验格式</div>
            <div class="full"><button class="btn" id="edit-format">格式化</button>
            <button class="btn" id="edit-import">导入文件</button>
            <input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="edit-cancel">取消</button>
          <button class="btn primary" id="edit-save">保存</button>
        </div>
      </div>
    </div>

  <div class="modal hide" id="add-modal" role="dialog" aria-modal="true" aria-labelledby="add-title">
    <div class="modal-card">
      <div class="modal-head" id="add-title">添加订阅源</div>
      <div class="modal-body">
        <textarea id="add-input" placeholder="每行一个订阅链接，例如：&#10;https://example.com/sub?token=xxx"></textarea>
      </div>
      <div class="modal-foot">
        <button class="btn" id="add-cancel">取消</button>
        <button class="btn primary" id="add-confirm">添加</button>
      </div>
    </div>
  </div>
</div>
<script${n}>
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);

const SEL_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';

function closeAllSelects(except) {
  document.querySelectorAll('.sel.open').forEach((el) => {
    if (el !== except) {
      el.classList.remove('open');
      const pop = el.querySelector('.sel-pop');
      if (pop) pop.classList.add('hide');
    }
  });
}

function enhanceSelect(sel) {
  if (!sel || sel.dataset.enhanced) return;
  sel.dataset.enhanced = '1';
  const wrap = document.createElement('div');
  wrap.className = 'sel';
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sel-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  const label = document.createElement('span');
  label.className = 'sel-label';
  btn.innerHTML = SEL_CHEVRON;
  btn.insertBefore(label, btn.firstChild);
  const pop = document.createElement('div');
  pop.className = 'sel-pop hide';
  pop.setAttribute('role', 'listbox');
  wrap.appendChild(btn);
  wrap.appendChild(pop);

  const rebuild = () => {
    pop.innerHTML = Array.from(sel.options).map((o, i) =>
      '<button type="button" role="option" class="sel-opt' + (o.selected ? ' on' : '') + '" data-i="' + i + '">' + esc(o.textContent) + '</button>').join('');
    const cur = sel.options[sel.selectedIndex];
    label.textContent = cur ? cur.textContent : '';
  };
  rebuild();
  sel.refreshCustom = rebuild;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = wrap.classList.contains('open');
    closeAllSelects(wrap);
    if (!isOpen) {
      wrap.classList.remove('sel-up');
      wrap.classList.add('open');
      pop.classList.remove('hide');
      const rect = btn.getBoundingClientRect();
      const popH = Math.min(pop.scrollHeight + 8, 272);
      const viewportH = window.innerHeight || document.documentElement.clientHeight;
      const spaceBelow = viewportH - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const flipUp = spaceBelow < popH && spaceAbove > spaceBelow;
      wrap.classList.toggle('sel-up', flipUp);
      wrap.classList.toggle('sel-down-tight', !flipUp && spaceBelow < popH);
    } else {
      wrap.classList.remove('open', 'sel-up', 'sel-down-tight');
      pop.classList.add('hide');
    }
  });
  pop.addEventListener('click', (e) => {
    const opt = e.target.closest('.sel-opt');
    if (!opt) return;
    sel.selectedIndex = Number(opt.dataset.i);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    wrap.classList.remove('open');
    pop.classList.add('hide');
    rebuild();
    btn.focus();
  });
  sel.addEventListener('change', rebuild);
}

function enhanceAllSelects() {
  document.querySelectorAll('select:not([data-enhanced])').forEach(enhanceSelect);
}

function refreshSelects() {
  document.querySelectorAll('select[data-enhanced]').forEach((sel) => { if (sel.refreshCustom) sel.refreshCustom(); });
}

function toast(msg, isErr) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(el.__t);
  el.__t = setTimeout(() => { el.className = 'toast'; }, 2600);
}

async function api(path, init) {
  try {
    const res = await fetch(path, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      toast(data.message || ('请求失败 ' + res.status), true);
      return null;
    }
    return data;
  } catch (err) {
    toast('网络错误：' + (err && err.message ? err.message : '未知'), true);
    return null;
  }
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let state = { configs: [], nodes: [], settings: { enabled: false, token: '', disabledNodes: [] }, editingId: null };

function show(view) {
  ['subs', 'sources', 'nodes', 'configs', 'settings'].forEach((v) => $('view-' + v).classList.toggle('hide', v !== view));
  document.querySelectorAll('aside nav button').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === view);
  });
  if (view === 'configs') loadConfigs();
  if (view === 'subs') { loadSubs(); loadOverview(); }
  if (view === 'sources') { loadSubs(); loadSources(); }
  if (view === 'nodes') loadNodes();
  if (view === 'settings') loadSettings();
}
document.querySelectorAll('aside nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

function setOut(text, isErr) {
  const pre = $('output');
  pre.classList.toggle('err', !!isErr);
  pre.classList.toggle('empty', !text);
  pre.textContent = text || '—';
}

function fmtBytes(n) {
  if (!n) return '0';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return v.toFixed(v >= 100 ? 0 : 1) + ' ' + units[i];
}

const TARGETS = [
  ['sub', '通用'],
  ['clash', 'Clash'],
  ['sb', 'sing-box'],
  ['surge', 'Surge'],
  ['loon', 'Loon'],
  ['quanx', 'Quantumult X'],
  ['surfboard', 'Surfboard'],
  ['quantumult', 'Quantumult'],
];

function renderLinks() {
  const s = state.settings;
  const seg = s.token || '';
  const host = document.getElementById('urls');
  const rows = TARGETS.map((t) => {
    const url = seg ? location.origin + '/sub?token=' + encodeURIComponent(seg) + '&' + t[0] : '';
    return '<div class="row"><span class="k">' + t[1] + '</span><span class="v">' +
      (url || '（开启后生成）') + '</span><button class="btn link" aria-label="复制 ' + esc(t[1]) + ' 订阅链接" data-copy="' + t[0] + '" data-url="' + esc(url) + '">复制</button></div>';
  });
  host.innerHTML = rows.join('');
  const copyUrl = async (url, btn) => {
    if (!url) { toast('订阅未开启', true); return; }
    await navigator.clipboard.writeText(url);
    if (btn) {
      const t = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => { btn.textContent = t; }, 1000);
    } else {
      toast('已复制到剪贴板');
    }
  };
  host.querySelectorAll('.row').forEach((row) => {
    const btn = row.querySelector('[data-copy]');
    row.setAttribute('title', '点击复制');
    row.addEventListener('click', (e) => {
      if (e.target === btn) return;
      copyUrl(btn.dataset.url, null);
    });
  });
  host.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyUrl(b.dataset.url, b)));
  $('state').className = 'pill' + (s.enabled ? ' on' : '');
  $('state').innerHTML = '<span class="dot"></span>' + (s.enabled ? '已开启' : '未开启');
  $('enabled').checked = s.enabled;
  host.querySelectorAll('.row').forEach((el) => el.classList.toggle('off', !s.enabled));
}

async function loadOverview() {
  const [status, nodes] = await Promise.all([api('/api/status'), api('/api/nodes')]);
  if (!status || !nodes) return;

  const clients = nodes.clients || {};
  const total = nodes.enabled || 1;
  const matrix = [
    ['sing-box', clients.singbox || 0],
    ['Mihomo', clients.mihomo || 0],
    ['Surge', clients.surge || 0],
    ['Loon', clients.loon || 0],
    ['Quantumult X', clients.quanx || 0],
    ['Surfboard', clients.surfboard || 0],
    ['Quantumult', clients.quantumult || 0],
  ];
  document.getElementById('client-total').textContent = '共 ' + (nodes.enabled || 0) + ' 个启用节点';
  if ((nodes.enabled || 0) === 0) {
    document.getElementById('client-matrix').innerHTML = '<div class="empty">还没有节点，先去「源」页添加订阅</div>';
    document.getElementById('type-chips').innerHTML = '';
    document.getElementById('type-total').textContent = '';
    document.getElementById('ov-nodes').textContent = '0';
    document.getElementById('ov-sources').textContent = String(status.sources ?? 0);
    document.getElementById('ov-failed').textContent = String((status.sourceStatus || []).filter((x) => !x.ok).length);
    document.getElementById('ov-state').textContent = status.enabled ? '已开启' : '已关闭';
    return;
  }
  document.getElementById('client-matrix').innerHTML = matrix.map(([name, n]) => {
    const pct = total > 0 ? Math.round((n / total) * 100) : 0;
    return '<div class="mrow"><span class="k">' + name + '</span><progress max="100" value="' + pct + '"></progress><span class="n">' + n + '</span></div>';
  }).join('');

  const byType = {};
  (nodes.items || []).filter((n) => !n.disabled).forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
  const entries = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  document.getElementById('type-total').textContent = entries.length + ' 种协议';
  document.getElementById('type-chips').innerHTML = entries.map(([k, v]) => '<span class="chip">' + k + '<b>' + v + '</b></span>').join('') || '<span class="empty">没有节点</span>';
  document.getElementById('ov-nodes').textContent = String(nodes.enabled ?? 0);
  document.getElementById('ov-sources').textContent = String(status.sources ?? 0);
  document.getElementById('ov-failed').textContent = String((status.sourceStatus || []).filter((x) => !x.ok).length);
  document.getElementById('ov-state').textContent = status.enabled ? '已开启' : '已关闭';
  const latest = (status.sourceStatus || []).map((x) => x.updatedAt).sort().pop();
  document.getElementById('ov-updated').textContent = latest ? '更新于 ' + new Date(latest).toLocaleString() : '';
}

async function loadSubs() {
  const [sRes, srcRes] = await Promise.all([fetch('/api/settings'), fetch('/api/sources')]);
  state.settings = (await sRes.json()).item;
  state.sources = ((await srcRes.json()).items || []);
  renderLinks();
}

async function loadSources() {
  const [srcRes, stRes] = await Promise.all([fetch('/api/sources'), fetch('/api/status')]);
  const items = ((await srcRes.json()).items || []);
  const st = await stRes.json();
  state.sources = items;
  const byHost = {};
  ((st.sourceStatus) || []).forEach((x) => { byHost[x.host] = x; });
  const tbody = document.getElementById('source-body');
  document.getElementById('src-count').textContent = items.length + ' 个';
  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">还没有源，点右上角「添加」</td></tr>';
    return;
  }
  tbody.innerHTML = items.map((url, i) => {
    let host = url;
    try { const u = new URL(url); host = u.host + u.pathname; } catch { /* 原样 */ }
    const st2 = byHost[host] || {};
    const used = (st2.upload || 0) + (st2.download || 0);
    const traffic = st2.total ? fmtBytes(used) + ' / ' + fmtBytes(st2.total) : used ? fmtBytes(used) : '—';
    const expire = st2.expire ? new Date(st2.expire * 1000).toLocaleDateString() : '—';
    const when = st2.updatedAt ? new Date(st2.updatedAt).toLocaleString() : '—';
    const badge = st2.host ? (st2.ok ? '<span class="st ok">正常</span>' : '<span class="st bad">失败</span>') : '<span class="st">未拉取</span>';
    return '<tr><td class="mono" title="' + esc(url) + '">' + esc(host) + '</td><td class="mono">' + esc(traffic) +
      '</td><td class="mono">' + esc(expire) + '</td><td class="mono">' + esc(String(st2.nodes ?? '—')) +
      '</td><td class="mono">' + esc(when) + '</td><td>' + badge +
      '</td><td class="r"><button class="btn link danger" data-del-src="' + i + '">删除</button></td></tr>';
  }).join('');
  tbody.querySelectorAll('[data-del-src]').forEach((b) => b.addEventListener('click', async () => {
    const idx = Number(b.dataset.delSrc);
    const next = state.sources.slice();
    const removed = next.splice(idx, 1)[0];
    if (!confirm('删除该源？' + String.fromCharCode(10) + removed)) return;
    const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: next }) });
    if (!data) return;
    toast('已删除');
    loadSources();
    loadOverview();
  }));
}

let lastFocused = null;
let editLastFocused = null;

function modalFocusables() {
  return Array.from(document.querySelectorAll('#add-modal button, #add-modal textarea'));
}

function openAddModal() {
  const modal = document.getElementById('add-modal');
  lastFocused = document.activeElement;
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.setAttribute('inert', '');
  modal.classList.remove('hide');
  const input = document.getElementById('add-input');
  input.value = '';
  input.focus();
  modal.addEventListener('keydown', trapFocus);
}

function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const items = modalFocusables();
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function closeAddModal() {
  const modal = document.getElementById('add-modal');
  modal.removeEventListener('keydown', trapFocus);
  modal.classList.add('hide');
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.removeAttribute('inert');
  if (lastFocused && lastFocused.focus) lastFocused.focus();
}

$('add-source').addEventListener('click', openAddModal);
$('add-cancel').addEventListener('click', closeAddModal);
document.getElementById('add-modal').addEventListener('click', (e) => {
  if (e.target && e.target.id === 'add-modal') closeAddModal();
});
document.getElementById('edit-modal').addEventListener('click', (e) => {
  if (e.target && e.target.id === 'edit-modal') closeEditModal();
});
document.addEventListener('click', () => closeAllSelects());
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeAllSelects();
  closeAddModal();
  const em = document.getElementById('edit-modal');
  if (em && !em.classList.contains('hide')) closeEditModal();
});

$('add-confirm').addEventListener('click', async () => {
  const raw = document.getElementById('add-input').value || '';
  const urls = raw.split(new RegExp('[' + String.fromCharCode(10, 13) + ']+')).map((x) => x.trim())
    .filter((x) => x.indexOf('http://') === 0 || x.indexOf('https://') === 0);
  if (urls.length === 0) { toast('没有识别到订阅链接', true); return; }
  const next = [...(state.sources || []), ...urls];
  const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: next }) });
  if (!data) return;
  closeAddModal();
  toast('已添加 ' + urls.length + ' 条');
  loadSources();
  loadOverview();
  loadNodes();
});

$('refresh-src').addEventListener('click', async () => {
  toast('正在刷新…');
  const data = await api('/api/nodes?refresh=1');
  if (data) await loadSources();
  await loadOverview();
  if (data) toast('已刷新 ' + data.total + ' 个节点');
});

$('enabled').addEventListener('change', async () => {
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: $('enabled').checked }),
  });
  if (!data) { $('enabled').checked = state.settings.enabled; return; }
  state.settings = data.item;
  renderLinks();
  toast(state.settings.enabled ? '已开启订阅' : '已关闭订阅');
});

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const text = await f.text();
  const urls = text.split(new RegExp('[' + String.fromCharCode(10, 13) + ']+')).map((x) => x.trim())
    .filter((x) => x.indexOf('http://') === 0 || x.indexOf('https://') === 0);
  if (urls.length === 0) { toast('文件里没有订阅链接', true); return; }
  const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: [...(state.sources || []), ...urls] }) });
  if (!data) return;
  toast('已导入 ' + urls.length + ' 条');
  loadSources();
});

async function loadSettings() {
  const s = (await (await fetch('/api/settings')).json()).item;
  state.settings = s;
  $('set-token').value = s.token || '';
  $('set-group').value = s.groupName || '';
  $('set-emoji').checked = !!(s.naming && s.naming.emoji);
  $('set-prefix').checked = !!(s.naming && s.naming.prefix);
  $('set-sort').checked = !!(s.naming && s.naming.sort);
  $('set-total').value = s.traffic && s.traffic.total ? String(s.traffic.total) : '';
  $('set-used').value = s.traffic && s.traffic.used ? String(s.traffic.used) : '';
  $('set-expire').value = s.traffic && s.traffic.expire ? String(s.traffic.expire) : '';
  $('set-mask').value = (s.mask && s.mask.mode) || 'off';
  $('set-mask-target').value = (s.mask && s.mask.target) || '';
  $('set-version').value = s.defaultVersion || '1.15';
  $('set-fetch-proxy').value = s.fetchProxy || '';
  $('set-update-interval').value = s.updateInterval || 6;
}

document.querySelectorAll('[data-rotate]').forEach((btn) => btn.addEventListener('click', async () => {
  const kind = btn.dataset.rotate;
  const label = kind === 'guest' ? '访客密码' : '主密码';
  if (!confirm('轮换' + label + '后旧链接立即失效，继续？')) return;
  const data = await api('/api/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind }) });
  if (!data) return;
  state.settings = data.item;
  $('set-token').value = data.item.token || '';
  renderLinks();
  toast(label + '已轮换');
}));

$('save-settings').addEventListener('click', async () => {
  const num = (v) => { const n = Number(String(v).trim()); return Number.isFinite(n) && n > 0 ? n : 0; };
  const body = {
    token: $('set-token').value.trim(),
    groupName: $('set-group').value.trim(),
    naming: { emoji: $('set-emoji').checked, prefix: $('set-prefix').checked, sort: $('set-sort').checked },
    traffic: { total: num($('set-total').value), used: num($('set-used').value), expire: num($('set-expire').value) },
    mask: { mode: $('set-mask').value, target: $('set-mask-target').value.trim() },
    defaultVersion: $('set-version').value,
    fetchProxy: $('set-fetch-proxy').value.trim(),
    updateInterval: Number($('set-update-interval').value) || 6,
  };
  const before = state.settings || {};
  const tokenChanged = body.token !== (before.token || '');
  if (tokenChanged) {
    const msg = body.token
      ? '更换主密码后旧订阅地址立即失效，继续？'
      : '清空主密码会重新生成，旧订阅地址立即失效，继续？';
    if (!confirm(msg)) return;
  }
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!data) return;
  state.settings = data.item;
  $('set-token').value = data.item.token || '';
  toast('设置已保存');
  renderLinks();
});

const KIND_LABEL = {
  singbox: 'sing-box', mihomo: 'mihomo', surge: 'Surge', loon: 'Loon',
  quanx: 'Quantumult X', surfboard: 'Surfboard', quantumult: 'Quantumult',
};

function isBound(c) {
  const map = state.settings.bindings || {};
  if (map[c.core]) return map[c.core] === c.id;
  if (c.core === 'mihomo') return state.settings.mihomoConfigId === c.id;
  if (c.core === 'singbox') return state.settings.singboxConfigId === c.id;
  return false;
}

function useCell(c) {
  const on = isBound(c);
  return '<td class="r"><label class="switch" aria-label="使用 ' + esc(c.name) + '">' +
    '<input type="checkbox" data-bind="' + esc(c.id) + '" data-core="' + esc(c.core) + '"' + (on ? ' checked' : '') +
    '/><span class="track"></span></label></td>';
}

async function bindConfig(id, core, on) {
  const patch = { bindings: { [core]: on ? id : '' } };
  const data = await api('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
  if (!data) return false;
  state.settings = data.item;
  toast(on ? '已绑定 ' + (KIND_LABEL[core] || core) + ' 模板' : '已取消 ' + (KIND_LABEL[core] || core) + ' 绑定');
  return true;
}

async function loadConfigs() {
  const [cRes, sRes] = await Promise.all([fetch('/api/configs'), fetch('/api/settings')]);
  state.configs = (await cRes.json()).items || [];
  state.settings = (await sRes.json()).item;
  const verSel = document.getElementById('set-version');
  if (verSel) verSel.value = state.settings.defaultVersion || '1.15';
  const list = $('config-list');
  const countEl = document.getElementById('config-count');
  if (countEl) countEl.textContent = state.configs.length + ' 个';
  if (!state.configs.length) { list.innerHTML = '<div class="empty">还没有模板，点右上角「新建」</div>'; return; }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>类型</th><th>版本</th><th>更新</th><th class="r">使用</th><th class="r"></th></tr></thead><tbody>' +
    state.configs.map((c) =>
      '<tr><td class="n">' + esc(c.name) +
      (c.id === state.settings.singboxConfigId || c.id === state.settings.mihomoConfigId ? '<span class="tag">使用中</span>' : '') +
      '</td><td>' + esc(KIND_LABEL[c.core] || c.core) + '</td><td>' + esc(c.version || '-') + '</td>' +
      '<td class="mono">' + (c.updatedAt ? new Date(c.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '-') + '</td>' +
      useCell(c) +
      '<td class="r"><button class="btn link" data-edit="' + esc(c.id) + '">编辑</button> <button class="btn link danger" data-del="' + esc(c.id) + '" data-name="' + esc(c.name) + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';
  list.querySelectorAll('[data-bind]').forEach((el) => el.addEventListener('change', async () => {
    const ok = await bindConfig(el.dataset.bind, el.dataset.core, el.checked);
    if (!ok) { el.checked = !el.checked; return; }
    loadConfigs();
    loadOverview();
  }));
  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit)));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.del;
    const bound = state.settings.singboxConfigId === id || state.settings.mihomoConfigId === id;
    const label = b.dataset.name || '该模板';
    const ask = bound ? '「' + label + '」正在使用中，删除后订阅会失效，继续？' : '删除「' + label + '」？';
    if (!confirm(ask)) return;
    const ok = await api('/api/configs/' + id, { method: 'DELETE' });
    if (!ok) return;
    if (bound) {
      await api('/api/settings', {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          singboxConfigId: state.settings.singboxConfigId === id ? '' : state.settings.singboxConfigId,
          mihomoConfigId: state.settings.mihomoConfigId === id ? '' : state.settings.mihomoConfigId,
        }),
      });
      toast('已删除并解除绑定');
    } else {
      toast('已删除');
    }
    loadConfigs();
  }));
}

async function openEditor(id) {
  state.editingId = id || null;
  $('edit-title').textContent = id ? '编辑模板' : '新建模板';
  if (id) {
    const c = (await (await fetch('/api/configs/' + id)).json()).item;
    $('edit-name').value = c.name; $('edit-core').value = c.core;
    $('edit-version').value = c.version || '1.15'; $('edit-content').value = c.content;
  } else {
    $('edit-name').value = ''; $('edit-core').value = 'singbox';
    $('edit-version').value = '1.15';
    $('edit-content').value = '';
    $('edit-content').dataset.skeleton = '1';
    fillSkeleton('singbox');
  }
  syncVersionField();
  editLastFocused = document.activeElement;
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.setAttribute('inert', '');
  document.getElementById('edit-modal').classList.remove('hide');
  enhanceAllSelects();
  document.getElementById('edit-name').focus();
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.add('hide');
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.removeAttribute('inert');
  if (editLastFocused && editLastFocused.focus) editLastFocused.focus();
}

function syncVersionField() {
  const kind = $('edit-core').value;
  const isSingbox = kind === 'singbox';
  $('version-field').classList.toggle('hide', !isSingbox);
  const note = document.getElementById('core-note');
  if (note) {
    const hints = {
      mihomo: 'mihomo 不区分版本，内容按 Clash / mihomo YAML 解析',
      surge: '文本客户端模板：{nodes} 节点行、{names} 节点名、{group} 分组名、{rules} 规则行',
      loon: '文本客户端模板：{nodes} 节点行、{names} 节点名、{group} 分组名、{rules} 规则行',
      quanx: '文本客户端模板：{nodes} 节点行、{names} 节点名、{group} 分组名、{rules} 规则行',
      surfboard: '文本客户端模板：{nodes} 节点行、{names} 节点名、{group} 分组名、{rules} 规则行',
      quantumult: '文本客户端模板：{nodes} 节点行、{names} 节点名、{group} 分组名、{rules} 规则行',
    };
    note.textContent = hints[kind] || '';
    note.classList.toggle('hide', !hints[kind]);
  }
  validateContent();
}

let validateTimer = null;

async function fillSkeleton(kind) {
  const ta = $('edit-content');
  try {
    const res = await fetch('/api/skeleton?kind=' + encodeURIComponent(kind));
    const data = await res.json();
    if (data && data.ok) {
      ta.value = data.content;
      ta.dataset.skeleton = '1';
      validateContent();
    }
  } catch {
    /* 忽略，留空让用户自己写 */
  }
}

async function validateContent() {
  const box = document.getElementById('edit-validate');
  if (!box) return;
  const content = $('edit-content').value;
  if (!content.trim()) { box.className = 'parse-hint full'; box.textContent = '填写后自动校验格式'; return; }
  let data = null;
  try {
    const res = await fetch('/api/validate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ core: $('edit-core').value, content }),
    });
    data = await res.json();
  } catch {
    box.className = 'parse-hint full bad';
    box.textContent = '校验请求失败';
    return;
  }
  if (!data) { box.className = 'parse-hint full bad'; box.textContent = '校验请求失败'; return; }
  if (!data.ok) {
    const loc = data.error && data.error.line ? '第 ' + data.error.line + ' 行' + (data.error.column ? ' 第 ' + data.error.column + ' 列' : '') + '：' : '';
    box.className = 'parse-hint full bad';
    box.textContent = loc + ((data.error && data.error.message) || '格式有误');
    return;
  }
  const warn = data.warnings && data.warnings.length ? '；' + data.warnings[0] : '';
  const kind = $('edit-core').value;
  const label = kind === 'mihomo' ? 'YAML 正常' : kind === 'singbox' ? 'JSON 正常' : '模板正常';
  box.className = 'parse-hint full ok';
  box.textContent = label + (data.summary ? '（' + data.summary + '）' : '') + warn;
}

$('set-version').addEventListener('change', async () => {
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ defaultVersion: $('set-version').value }),
  });
  if (data) { state.settings = data.item; toast('内置模板版本：' + $('set-version').value); }
});

$('new-config').addEventListener('click', () => openEditor(null));
$('edit-core').addEventListener('change', () => {
  const ta = $('edit-content');
  const kind = $('edit-core').value;
  if (!ta.value.trim() || ta.dataset.skeleton === '1') fillSkeleton(kind);
  syncVersionField();
});
$('edit-content').addEventListener('input', () => { $('edit-content').dataset.skeleton = '0'; });
$('edit-format').addEventListener('click', async () => {
  const ta = $('edit-content');
  if (!ta.value.trim()) { toast('内容为空', true); return; }
  let data = null;
  try {
    const res = await fetch('/api/format', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ core: $('edit-core').value, content: ta.value }),
    });
    data = await res.json();
  } catch {
    toast('格式化请求失败', true);
    return;
  }
  if (!data || !data.ok) {
    const e = (data && data.error) || {};
    const loc = e.line ? '第 ' + e.line + ' 行' + (e.column ? ' 第 ' + e.column + ' 列' : '') + '：' : '';
    toast(loc + (e.message || '格式有误，无法格式化'), true);
    validateContent();
    return;
  }
  ta.value = data.content;
  toast($('edit-core').value === 'mihomo' ? '已格式化为 YAML' : '已格式化为 JSON');
  validateContent();
});

$('edit-content').addEventListener('input', () => {
  clearTimeout(validateTimer);
  validateTimer = setTimeout(validateContent, 500);
});
$('edit-cancel').addEventListener('click', () => {
  if (confirm('放弃未保存的修改？')) closeEditModal();
});
$('edit-import').addEventListener('click', () => $('edit-file').click());
$('edit-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) $('edit-content').value = await f.text();
});
$('edit-save').addEventListener('click', async () => {
  const payload = { name: $('edit-name').value.trim(), core: $('edit-core').value,
    version: $('edit-version').value, content: $('edit-content').value };
  if (!payload.name) { alert('缺名称'); return; }
  const data = await api(state.editingId ? '/api/configs/' + state.editingId : '/api/configs', {
    method: state.editingId ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!data) return;
  toast('模板已保存');
  closeEditModal();
  show('configs');
  loadConfigs();
  loadOverview();
});

async function saveDisabled(list) {
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ disabledNodes: list }),
  });
  if (!data) return null;
  state.settings = data.item;
  return data.item;
}

async function loadNodes() {
  const data = await api('/api/nodes');
  if (!data) return;
  state.nodes = data.items || [];
  const manual = document.getElementById('manual-nodes');
  if (manual && !manual.dataset.touched) manual.value = (state.settings.manualNodes || []).join(NL);
  const types = Array.from(new Set(state.nodes.map((n) => n.type))).sort();
  const origins = Array.from(new Set(state.nodes.map((n) => n.origin).filter(Boolean))).sort();
  const osel = document.getElementById('node-origin');
  const ocur = osel.value;
  osel.innerHTML = '<option value="">全部来源</option>' + origins.map((o) => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
  osel.value = ocur;
  const sel = document.getElementById('node-type');
  const cur = sel.value;
  sel.innerHTML = '<option value="">全部协议</option>' + types.map((t) => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('');
  sel.value = cur;
  refreshSelects();
  renderNodes();
}

function renderNodes() {
  const q = (document.getElementById('node-search').value || '').trim().toLowerCase();
  const type = document.getElementById('node-type').value;
  const origin = document.getElementById('node-origin').value;
  const list = (state.nodes || []).filter((n) =>
    (!origin || n.origin === origin) && (!type || n.type === type) &&
    (!q || n.tag.toLowerCase().includes(q) || n.server.toLowerCase().includes(q) || n.type.includes(q)));
  document.getElementById('node-count').textContent = list.filter((n) => !n.disabled).length + ' / ' + (state.nodes || []).length;
  const byType = {};
  list.forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
  document.getElementById('node-meta').textContent = Object.entries(byType).map(([k, v]) => k + ' ' + v).join(' · ');
  const body = document.getElementById('node-body');
  if (list.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="empty">没有节点</td></tr>';
    return;
  }
  body.innerHTML = list.map((n) =>
    '<tr><td class="n" title="' + esc(n.tag) + '">' + esc(n.tag) + '</td><td>' + esc(n.type) + '</td><td class="mono" title="' + esc(n.server) + '">' + esc(n.server) +
    '</td><td class="mono">' + esc(String(n.port)) + '</td><td>' + esc(n.transport || '-') + '</td>' +
    '<td class="mono">' + esc(n.origin || '-') + '</td>' +
    '<td class="r"><label class="switch" aria-label="启用 ' + esc(n.tag) + '"><input type="checkbox" data-node="' + esc(n.key) + '" aria-label="启用 ' + esc(n.tag) + '"' + (n.disabled ? '' : ' checked') +
    '/><span class="track"></span></label></td></tr>').join('');
  body.querySelectorAll('[data-node]').forEach((el) => el.addEventListener('change', async () => {
    const key = el.dataset.node;
    const disabled = new Set((state.settings.disabledNodes || []));
    if (el.checked) disabled.delete(key); else disabled.add(key);
    const item = await saveDisabled(Array.from(disabled));
    if (!item) { el.checked = !el.checked; return; }
    const node = state.nodes.find((x) => x.key === key);
    if (node) node.disabled = !el.checked;
    renderNodes();
  }));
}

let manualTimer = null;

async function saveManual(silent) {
  const list = (document.getElementById('manual-nodes').value || '').split(NL).map((x) => x.trim()).filter(Boolean);
  const data = await api('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manualNodes: list }) });
  if (!data) return;
  state.settings = data.item;
  if (!silent) toast('已保存 ' + list.length + ' 条节点');
  loadNodes();
  loadOverview();
}

let parseTimer = null;

async function previewManual(text) {
  const box = document.getElementById('manual-preview');
  if (!box) return;
  if (!text.trim()) { box.className = 'parse-hint'; box.textContent = '粘贴后自动解析'; return; }
  const data = await api('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  if (!data) { box.className = 'parse-hint bad'; box.textContent = '解析请求失败'; return; }
  if (data.count === 0) {
    box.className = 'parse-hint bad';
    box.textContent = '没有解析出节点' + (data.invalid && data.invalid.length ? '，无法识别：' + data.invalid[0].slice(0, 60) : '');
    return;
  }
  const names = (data.nodes || []).map((n) => n.tag).slice(0, 6).join('、');
  const more = data.count > 6 ? ' 等 ' + data.count + ' 个' : '';
  box.className = 'parse-hint ok';
  box.textContent = '识别 ' + data.count + ' 个节点（' + data.format + '）：' + names + more +
    (data.invalid && data.invalid.length ? '；另有 ' + data.invalid.length + ' 行无法识别' : '');
}

document.getElementById('manual-nodes').addEventListener('input', () => {
  const el = document.getElementById('manual-nodes');
  el.dataset.touched = '1';
  const text = el.value;
  clearTimeout(manualTimer);
  manualTimer = setTimeout(() => { saveManual(true); }, 900);
  clearTimeout(parseTimer);
  parseTimer = setTimeout(() => { previewManual(text); }, 450);
});

document.getElementById('save-manual').addEventListener('click', () => saveManual(false));

document.getElementById('node-search').addEventListener('input', renderNodes);
document.getElementById('node-type').addEventListener('change', renderNodes);
document.getElementById('node-origin').addEventListener('change', renderNodes);
document.getElementById('node-enable-all').addEventListener('click', async () => {
  if (!confirm('启用全部节点？')) return;
  const item = await saveDisabled([]);
  if (item) { (state.nodes || []).forEach((n) => { n.disabled = false; }); renderNodes(); toast('已全部启用'); }
});
document.getElementById('node-disable-all').addEventListener('click', async () => {
  if (!confirm('禁用全部节点？订阅将没有可用节点')) return;
  const item = await saveDisabled((state.nodes || []).map((n) => n.key));
  if (item) { (state.nodes || []).forEach((n) => { n.disabled = true; }); renderNodes(); toast('已全部禁用'); }
});

enhanceAllSelects();
loadSubs();
loadSources();
loadOverview();
loadNodes();
</script>
</body></html>`;
}
