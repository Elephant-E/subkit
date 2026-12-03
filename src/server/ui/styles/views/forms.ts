export const PART = `
/* 分组列表：节点 / 模板共用 */
.grp-head-row,.grp-row{display:grid;align-items:center;gap:12px;padding:0 16px}
.node-cols{grid-template-columns:minmax(150px,1.5fr) 104px minmax(150px,1.3fr) 66px 80px 96px 56px}
.tpl-cols{grid-template-columns:minmax(160px,2fr) minmax(120px,1.4fr) 96px 150px}
.tpl-cols.with-version{grid-template-columns:minmax(140px,1.6fr) 64px minmax(120px,1.2fr) 84px 132px}
.grp-head-row{height:34px;padding:0 17px;font-size:11.5px;color:var(--text-3);letter-spacing:.04em;border-bottom:1px solid var(--border)}
.grp-head-row .r,.grp-row .r{justify-self:end;display:flex;justify-content:flex-end;gap:6px}
.grp-list{display:flex;flex-direction:column;gap:10px;padding:12px 0 14px}
.grp{border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--card-2)}
.grp-head{display:flex;align-items:center;gap:8px;height:40px;padding:0 16px 0 6px;background:var(--hover);
  border-bottom:1px solid var(--border);cursor:pointer;user-select:none}
.grp-head:hover{background:var(--hover)}
.grp-head .sp{flex:1}
.grp-toggle{display:flex;align-items:center;gap:8px;background:none;border:0;color:inherit;cursor:pointer;padding:6px 6px;border-radius:6px}
.grp-toggle:hover{background:var(--hover)}
.grp-toggle .chev{width:0;height:0;border-left:5px solid var(--text-3);border-top:4px solid transparent;border-bottom:4px solid transparent;transform:rotate(90deg);transition:transform .15s}
.grp.collapsed .grp-toggle .chev{transform:rotate(0)}
.grp.collapsed .grp-body{display:none}
.grp.collapsed .grp-head{border-bottom:0}
.grp-flag{font-size:13px;line-height:1;min-width:16px;text-align:center}
.grp-name{font-size:12.5px;font-weight:600;color:var(--text)}
.grp-count{font-size:11px;color:var(--text-3);font-variant-numeric:tabular-nums;border:1px solid var(--border);border-radius:999px;padding:0 6px;line-height:16px}
.grp-row{height:40px;border-top:1px solid var(--border);font-size:12.5px;color:var(--text-2)}
.grp-row:hover{background:var(--hover)}
.grp-row.off{opacity:.5}
.grp-row .cell-name{color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.grp-row .acts{display:flex;gap:10px}
.grp-body .empty{padding:16px}


.urls .row{display:flex;align-items:center;gap:14px;padding:11px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .12s}
.urls .row:hover{background:var(--hover)}
.urls .row:last-child{border-bottom:0}
.urls .k{width:104px;flex:none;font-size:12.5px;color:var(--text-2);white-space:nowrap}
.urls .v{flex:1;min-width:0;font-family:ui-monospace,"SF Mono",monospace;font-size:12px;color:var(--text-2);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.urls .row.off .v{color:var(--text-3);opacity:.6}

.panels{flex:1;display:grid;grid-template-columns:1fr 1.05fr;gap:14px;min-height:0}
.panel .body,.card>.body{flex:0 0 auto;min-height:0;padding:14px 16px}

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
@media (max-width:980px){
  .node-cols{grid-template-columns:minmax(110px,1.6fr) 88px minmax(110px,1.1fr) 54px 52px}
  .node-cols>*:nth-child(5),.node-cols>*:nth-child(6){display:none}
  .tpl-cols.with-version{grid-template-columns:minmax(120px,1.6fr) 56px 96px 118px}
  .tpl-cols.with-version>*:nth-child(3){display:none}
  .tpl-cols{grid-template-columns:minmax(120px,1.6fr) 96px 118px}
}

@media (max-width:640px){
  .grp-list{gap:8px;padding:10px}
  .grp-head-row,.grp-row{gap:8px;padding:0 12px}
  .grp-head-row{display:none}
  .node-cols{grid-template-columns:minmax(0,1fr) 52px}
  .node-cols>*:nth-child(2),.node-cols>*:nth-child(3),.node-cols>*:nth-child(4),
  .node-cols>*:nth-child(5),.node-cols>*:nth-child(6){display:none}
  .tpl-cols,.tpl-cols.with-version{grid-template-columns:minmax(0,1fr) 52px 104px}
  .tpl-cols>*:nth-child(2),.tpl-cols>*:nth-child(3){display:none}
  .grp-row .cell-name{font-size:12.5px}
  .grp-head{height:38px;padding-right:12px}
}
`;
