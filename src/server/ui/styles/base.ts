export const PART = `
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

`;
