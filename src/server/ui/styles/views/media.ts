export const PART = `@media (max-width:1130px){
  #view-nodes th:nth-child(4),#view-nodes td:nth-child(4),
  #view-nodes th:nth-child(5),#view-nodes td:nth-child(5),
  #view-nodes th:nth-child(6),#view-nodes td:nth-child(6){display:none}
  #view-sources th:nth-child(3),#view-sources td:nth-child(3),
  #view-sources th:nth-child(5),#view-sources td:nth-child(5){display:none}
  #view-configs .col-updated{display:none}
}
@media (max-width:760px){
  #view-sources th:nth-child(2),#view-sources td:nth-child(2),
  #view-sources th:nth-child(4),#view-sources td:nth-child(4){display:none}
  #view-configs .col-version{display:none}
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
