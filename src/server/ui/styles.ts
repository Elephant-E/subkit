/* 管理面板样式（独立文件，便于维护；内容为纯 CSS 文本）。 */
export const UI_CSS = `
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
.tag-warn{font-size:10.5px;flex:none;color:#e0a252;border:1px solid #4a3a22;border-radius:999px;padding:1px 7px;white-space:nowrap}
.tag{display:inline-block;margin-left:6px;font-size:11px;padding:0 7px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent-border)}
.empty{padding:26px 12px;text-align:center;color:var(--text-3);font-size:12.5px}
.hide{display:none !important}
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
.view.hide{display:none !important}
.panel.full{grid-column:1/-1}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:60}
.modal.hide{display:none !important}
.modal-card{width:min(560px,92vw);background:var(--card,#141518);border:1px solid var(--border);border-radius:var(--r);overflow:hidden}
.modal-head{padding:12px 16px;border-bottom:1px solid var(--border);font-size:13px;font-weight:600}
.modal-body{padding:14px 16px}
.modal-body textarea{width:100%;height:150px;resize:vertical}
.modal-card.wide{width:min(760px,94vw)}
.modal-form{grid-template-columns:1fr 1fr;padding:0}
.modal-form .full{grid-column:1/-1}
.modal-form .parse-hint{margin:0}
.tpl-table .col-version{width:96px}
.tpl-table .col-use{width:84px}
.tpl-table .col-act{width:124px}
.tpl-table tbody tr.tpl-section td{padding:18px 16px 6px;border:0}
.tpl-table tbody tr.tpl-section:first-child td{padding-top:12px}
.tpl-section-name{font-size:12px;font-weight:600;color:var(--text-2);letter-spacing:.06em;text-transform:uppercase}
.tpl-section-count{margin-left:8px;font-size:11.5px;color:var(--text-3)}
.tpl-table tbody tr.tpl-section + tr td{border-top:1px solid var(--border)}
.field-error{font-size:12px;color:#ff9a90;line-height:1.6;word-break:break-word}
.field-error:empty{display:none}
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
  .mrow progress{display:none}
  .mrow .k{width:auto;flex:1}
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
.mrow{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:12.5px;flex-wrap:nowrap}
.mrow .k{width:104px;flex:none;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mrow progress{flex:1;min-width:40px;height:6px;appearance:none;border:0;border-radius:999px;background:var(--card-2);overflow:hidden}
.mrow progress::-webkit-progress-bar{background:var(--card-2);border-radius:999px}
.mrow progress::-webkit-progress-value{background:var(--accent);border-radius:999px}
.mrow progress::-moz-progress-bar{background:var(--accent);border-radius:999px}
.mrow .n{width:32px;text-align:right;flex:none;font-family:ui-monospace,"SF Mono",monospace;color:var(--text-2)}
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
.sel-pop{position:absolute;z-index:70;top:calc(100% + 6px);left:0;min-width:100%;max-width:calc(100vw - 32px);max-height:264px;overflow:auto;
  background:var(--card);border:1px solid var(--border-2);border-radius:10px;padding:4px;
  box-shadow:0 18px 44px rgba(0,0,0,.55)}
.sel-opt{display:block;width:100%;text-align:left;background:none;border:0;color:var(--text-2);font-size:13px;
  font-family:inherit;padding:7px 10px;border-radius:6px;cursor:pointer;white-space:nowrap;transition:.1s;
  overflow:hidden;text-overflow:ellipsis}
.sel-opt:hover{background:var(--hover);color:var(--text)}
.sel-opt.on{color:var(--accent);background:var(--accent-soft)}
.sel-up .sel-pop{top:auto;bottom:calc(100% + 6px)}
.sel-end .sel-pop{left:auto;right:0}
.sel-pop.sel-narrow{max-width:calc(100vw - 40px)}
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
`;
