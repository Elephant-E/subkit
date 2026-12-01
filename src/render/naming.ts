import type { ProxyNode } from '../parsers/types.ts';

const FLAGS: [RegExp, string][] = [
  [/香港|hk|hong ?kong/i, '🇭🇰'],
  [/台湾|台北|tw|taiwan/i, '🇹🇼'],
  [/日本|东京|大阪|jp|japan|tokyo|osaka/i, '🇯🇵'],
  [/新加坡|狮城|sg|singapore/i, '🇸🇬'],
  [/美国|洛杉矶|硅谷|西雅图|us|united ?states|los ?angeles/i, '🇺🇸'],
  [/韩国|首尔|kr|korea|seoul/i, '🇰🇷'],
  [/德国|法兰克福|de|germany/i, '🇩🇪'],
  [/英国|伦敦|uk|gb|london/i, '🇬🇧'],
  [/法国|巴黎|fr|france|paris/i, '🇫🇷'],
  [/荷兰|阿姆斯特丹|nl|netherlands/i, '🇳🇱'],
  [/俄罗斯|莫斯科|ru|russia/i, '🇷🇺'],
  [/加拿大|ca|canada/i, '🇨🇦'],
  [/澳大利亚|悉尼|au|australia/i, '🇦🇺'],
  [/印度|孟买|in|india/i, '🇮🇳'],
  [/土耳其|tr|turkey/i, '🇹🇷'],
  [/巴西|br|brazil/i, '🇧🇷'],
  [/阿根廷|ar|argentina/i, '🇦🇷'],
  [/马来西亚|吉隆坡|my|malaysia/i, '🇲🇾'],
  [/泰国|th|thailand/i, '🇹🇭'],
  [/越南|vn|vietnam/i, '🇻🇳'],
  [/菲律宾|ph|philippines/i, '🇵🇭'],
  [/印尼|印度尼西亚|id|indonesia/i, '🇮🇩'],
  [/阿联酋|迪拜|ae|dubai/i, '🇦🇪'],
  [/瑞士|ch|switzerland/i, '🇨🇭'],
  [/意大利|it|italy/i, '🇮🇹'],
  [/西班牙|es|spain/i, '🇪🇸'],
  [/波兰|pl|poland/i, '🇵🇱'],
  [/瑞典|se|sweden/i, '🇸🇪'],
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
  return list.map((node, i) => {
    let tag = String(node.tag ?? '').trim() || `节点${i + 1}`;
    if (opts.emoji) {
      const flag = flagOf(tag);
      if (flag && !tag.startsWith(flag)) tag = `${flag} ${tag}`;
    }
    if (opts.prefix) tag = `${String(i + 1).padStart(2, '0')} ${tag}`;
    const seen = used.get(tag) ?? 0;
    used.set(tag, seen + 1);
    if (seen > 0) tag = `${tag} ${seen + 1}`;
    return { ...node, tag };
  });
}
