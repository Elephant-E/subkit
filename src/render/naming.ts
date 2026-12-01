import type { ProxyNode } from '../parsers/types.ts';

const FLAGS: [RegExp, string][] = [
  [/香港|\bhk\b|hong ?kong/i, '🇭🇰'],
  [/台湾|台北|\btw\b|taiwan/i, '🇹🇼'],
  [/日本|东京|大阪|\bjp\b|japan|tokyo|osaka/i, '🇯🇵'],
  [/新加坡|狮城|\bsg\b|singapore/i, '🇸🇬'],
  [/美国|洛杉矶|硅谷|西雅图|\bus\b|united ?states|los ?angeles/i, '🇺🇸'],
  [/韩国|首尔|\bkr\b|korea|seoul/i, '🇰🇷'],
  [/德国|法兰克福|\bde\b|germany/i, '🇩🇪'],
  [/英国|伦敦|\buk\b|\bgb\b|london/i, '🇬🇧'],
  [/法国|巴黎|\bfr\b|france|paris/i, '🇫🇷'],
  [/荷兰|阿姆斯特丹|\bnl\b|netherlands/i, '🇳🇱'],
  [/俄罗斯|莫斯科|\bru\b|russia/i, '🇷🇺'],
  [/加拿大|\bca\b|canada/i, '🇨🇦'],
  [/澳大利亚|悉尼|\bau\b|australia/i, '🇦🇺'],
  [/印度|孟买|\bin\b|india/i, '🇮🇳'],
  [/土耳其|\btr\b|turkey/i, '🇹🇷'],
  [/巴西|\bbr\b|brazil/i, '🇧🇷'],
  [/阿根廷|\bar\b|argentina/i, '🇦🇷'],
  [/马来西亚|吉隆坡|\bmy\b|malaysia/i, '🇲🇾'],
  [/泰国|\bth\b|thailand/i, '🇹🇭'],
  [/越南|\bvn\b|vietnam/i, '🇻🇳'],
  [/菲律宾|\bph\b|philippines/i, '🇵🇭'],
  [/印尼|印度尼西亚|\bid\b|indonesia/i, '🇮🇩'],
  [/阿联酋|迪拜|\bae\b|dubai/i, '🇦🇪'],
  [/瑞士|\bch\b|switzerland/i, '🇨🇭'],
  [/意大利|\bit\b|italy/i, '🇮🇹'],
  [/西班牙|\bes\b|spain/i, '🇪🇸'],
  [/波兰|\bpl\b|poland/i, '🇵🇱'],
  [/瑞典|\bse\b|sweden/i, '🇸🇪'],
];

export type NamingOptions = {
  emoji?: boolean;
  prefix?: boolean;
  sort?: boolean;
};

function flagOf(tag: string): string {
  if (/\p{Regional_Indicator}{2}/u.test(tag)) return '';
  for (const [re, flag] of FLAGS) if (re.test(tag)) return flag;
  return '';
}

export function applyNaming(nodes: ProxyNode[], opts: NamingOptions = {}): ProxyNode[] {
  let list = nodes.slice();
  if (opts.sort) list = list.sort((a, b) => String(a.tag).localeCompare(String(b.tag), 'zh-Hans-CN'));

  const used = new Map<string, number>();
  const rename = new Map<string, string>();
  const renamed = list.map((node, i) => {
    let tag = String(node.tag ?? '').trim() || `节点${i + 1}`;
    if (opts.emoji) {
      const flag = flagOf(tag);
      if (flag && !tag.startsWith(flag)) tag = `${flag} ${tag}`;
    }
    if (opts.prefix) tag = `${String(i + 1).padStart(2, '0')} ${tag}`;
    const seen = used.get(tag) ?? 0;
    used.set(tag, seen + 1);
    if (seen > 0) tag = `${tag} ${seen + 1}`;
    if (String(node.tag) !== tag) rename.set(String(node.tag), tag);
    return { ...node, tag };
  });
  if (rename.size === 0) return renamed;
  return renamed.map((node) => {
    const target = node.detour ? rename.get(String(node.detour)) : undefined;
    return target ? { ...node, detour: target } : node;
  });
}
