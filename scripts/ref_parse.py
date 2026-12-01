import sys, json, io, re, contextlib, importlib
sys.path.insert(0, '/Users/xiangchengjie/Code/sing-box-subscribe')
NAMES = ['vmess','vless','trojan','hysteria2','anytls','tuic','ss','wg','socks','http','https','hysteria']
MODS = {n: importlib.import_module('parsers.' + n) for n in NAMES}
ALIAS = {'hy2':'hysteria2','wireguard':'wg','http2':'http','socks5':'socks'}
def proto(u):
    m = re.match(r'^(.+?)://', u)
    return ALIAS.get(m.group(1), m.group(1)) if m else None
out = []
for line in open(sys.argv[1], encoding='utf-8'):
    line = line.strip()
    if not line: continue
    mod = MODS.get(proto(line))
    if not mod: out.append([]); continue
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            r = mod.parse(line)
    except Exception:
        r = None
    if r is None: out.append([])
    elif isinstance(r, tuple): out.append(list(r))
    else: out.append([r])
print(json.dumps(out, ensure_ascii=False))
