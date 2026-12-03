export const PART = `
tr.grp td{background:var(--card-2);padding:8px 12px;border-top:1px solid var(--border)}
tr.grp .grp-check{display:inline-flex;align-items:center;gap:8px;font-weight:600}
tr.grp .grp-meta{margin-left:10px;font-size:12px;color:var(--text-3)}
#set-rename{height:120px;min-height:120px;width:100%;font-family:ui-monospace,"SF Mono",monospace;font-size:12px;line-height:1.7}.urls .row{display:flex;align-items:center;gap:14px;padding:11px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .12s}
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
`;
