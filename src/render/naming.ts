import type { ProxyNode } from '../parsers/types.ts';

type Rule = { re: RegExp; flag: string };

const NAME_RULES: Rule[] = [
  [/香港|hong ?kong|hk/i, '🇭🇰'],
  [/台湾|台北|taiwan|taipei/i, '🇹🇼'],
  [/日本|东京|大阪|japan|tokyo|osaka/i, '🇯🇵'],
  [/新加坡|狮城|singapore/i, '🇸🇬'],
  [/美国|洛杉矶|硅谷|西雅图|united ?states|los ?angeles|seattle/i, '🇺🇸'],
  [/韩国|首尔|korea|seoul/i, '🇰🇷'],
  [/德国|法兰克福|germany|frankfurt/i, '🇩🇪'],
  [/英国|伦敦|britain|london/i, '🇬🇧'],
  [/法国|巴黎|france|paris/i, '🇫🇷'],
  [/荷兰|阿姆斯特丹|netherlands|amsterdam/i, '🇳🇱'],
  [/俄罗斯|莫斯科|russia|moscow/i, '🇷🇺'],
  [/加拿大|canada/i, '🇨🇦'],
  [/澳大利亚|悉尼|australia|sydney/i, '🇦🇺'],
  [/印度|孟买|india|mumbai/i, '🇮🇳'],
  [/土耳其|turkey/i, '🇹🇷'],
  [/巴西|brazil/i, '🇧🇷'],
  [/阿根廷|argentina/i, '🇦🇷'],
  [/马来西亚|吉隆坡|malaysia|kuala/i, '🇲🇾'],
  [/泰国|thailand/i, '🇹🇭'],
  [/越南|vietnam/i, '🇻🇳'],
  [/菲律宾|philippines/i, '🇵🇭'],
  [/印尼|印度尼西亚|indonesia/i, '🇮🇩'],
  [/阿联酋|迪拜|dubai|emirates/i, '🇦🇪'],
  [/瑞士|switzerland/i, '🇨🇭'],
  [/意大利|italy/i, '🇮🇹'],
  [/西班牙|spain/i, '🇪🇸'],
  [/波兰|poland/i, '🇵🇱'],
  [/瑞典|sweden/i, '🇸🇪'],
  [/中国|大陆|上海|北京|广州|深圳|杭州|成都|china|shanghai|beijing/i, '🇨🇳'],
  [/美国|united ?states|usa/i, '🇺🇸'],
  [/韩国|korea|kor/i, '🇰🇷'],
  [/日本|japan|jpn/i, '🇯🇵'],
  [/香港|hong ?kong|hkg/i, '🇭🇰'],
  [/新加坡|singapore|sgp/i, '🇸🇬'],
  [/台湾|taiwan|twn/i, '🇹🇼'],
];

// 双字母代码必须是独立的大写词块（HK-01 / 🇭🇰 HK / HK_1），避免 "my node" 之类误判
const CODE_RULES: Rule[] = [
  [/(?:^|[^A-Za-z])HK(?![A-Za-z])/, '🇭🇰'],
  [/(?:^|[^A-Za-z])TW(?![A-Za-z])/, '🇹🇼'],
  [/(?:^|[^A-Za-z])JP(?![A-Za-z])/, '🇯🇵'],
  [/(?:^|[^A-Za-z])SG(?![A-Za-z])/, '🇸🇬'],
  [/(?:^|[^A-Za-z])US(?![A-Za-z])/, '🇺🇸'],
  [/(?:^|[^A-Za-z])KR(?![A-Za-z])/, '🇰🇷'],
  [/(?:^|[^A-Za-z])DE(?![A-Za-z])/, '🇩🇪'],
  [/(?:^|[^A-Za-z])UK(?![A-Za-z])/, '🇬🇧'],
  [/(?:^|[^A-Za-z])FR(?![A-Za-z])/, '🇫🇷'],
  [/(?:^|[^A-Za-z])NL(?![A-Za-z])/, '🇳🇱'],
  [/(?:^|[^A-Za-z])RU(?![A-Za-z])/, '🇷🇺'],
  [/(?:^|[^A-Za-z])CA(?![A-Za-z])/, '🇨🇦'],
  [/(?:^|[^A-Za-z])AU(?![A-Za-z])/, '🇦🇺'],
  [/(?:^|[^A-Za-z])IN(?![A-Za-z])/, '🇮🇳'],
  [/(?:^|[^A-Za-z])TR(?![A-Za-z])/, '🇹🇷'],
  [/(?:^|[^A-Za-z])BR(?![A-Za-z])/, '🇧🇷'],
  [/(?:^|[^A-Za-z])AR(?![A-Za-z])/, '🇦🇷'],
  [/(?:^|[^A-Za-z])MY(?![A-Za-z])/, '🇲🇾'],
  [/(?:^|[^A-Za-z])TH(?![A-Za-z])/, '🇹🇭'],
  [/(?:^|[^A-Za-z])VN(?![A-Za-z])/, '🇻🇳'],
  [/(?:^|[^A-Za-z])PH(?![A-Za-z])/, '🇵🇭'],
  [/(?:^|[^A-Za-z])ID(?![A-Za-z])/, '🇮🇩'],
  [/(?:^|[^A-Za-z])AE(?![A-Za-z])/, '🇦🇪'],
  [/(?:^|[^A-Za-z])CH(?![A-Za-z])/, '🇨🇭'],
  [/(?:^|[^A-Za-z])IT(?![A-Za-z])/, '🇮🇹'],
  [/(?:^|[^A-Za-z])ES(?![A-Za-z])/, '🇪🇸'],
  [/(?:^|[^A-Za-z])PL(?![A-Za-z])/, '🇵🇱'],
  [/(?:^|[^A-Za-z])SE(?![A-Za-z])/, '🇸🇪'],
  [/(?:^|[^A-Za-z])CN(?![A-Za-z])/, '🇨🇳'],
];

export type NamingOptions = {
  emoji?: boolean;
  prefix?: boolean;
  sort?: boolean;
};

function flagOf(tag: string): string {
  if (/\p{Regional_Indicator}{2}/u.test(tag)) return '';
  for (const [re, flag] of NAME_RULES) if (re.test(tag)) return flag;
  for (const [re, flag] of CODE_RULES) if (re.test(tag)) return flag;
  return '';
}

export function applyNaming(nodes: ProxyNode[], opts: NamingOptions = {}): ProxyNode[] {
  let list = nodes.slice();
  if (opts.sort) list = list.sort((a, b) => String(a.tag).localeCompare(String(b.tag), 'zh-Hans-CN'));

  const used = new Set<string>();
  const rename = new Map<string, string>();
  const renamed = list.map((node, i) => {
    let tag = String(node.tag ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim() || `节点${i + 1}`;
    if (opts.emoji) {
      const flag = flagOf(tag);
      if (flag && !tag.startsWith(flag)) tag = `${flag} ${tag}`;
    }
    if (opts.prefix) tag = `${String(i + 1).padStart(2, '0')} ${tag}`;
    let final = tag;
    let n = 2;
    while (used.has(final)) {
      final = `${tag} ${n}`;
      n += 1;
    }
    used.add(final);
    if (String(node.tag) !== final) rename.set(String(node.tag), final);
    return { ...node, tag: final };
  });

  if (rename.size === 0) return renamed;
  return renamed.map((node) => {
    const target = node.detour ? rename.get(String(node.detour)) : undefined;
    return target ? { ...node, detour: target } : node;
  });
}
