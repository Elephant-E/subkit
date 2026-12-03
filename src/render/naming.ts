/** 节点命名与分组：统一成「国旗 + 地区 + 序号」，并识别机场自带的垃圾节点。 */
import type { ProxyNode } from '../parsers/types.ts';

export type Region = { key: string; label: string; flag: string };

type RegionRule = Region & { alias: RegExp; code: RegExp };

/** 地区表：alias 匹配中英文名，code 匹配 HK-01 这类大写短代码。顺序即优先级。 */
const REGIONS: RegionRule[] = [
  { key: 'HK', label: '香港', flag: '🇭🇰', alias: /香港|hong ?kong|🇭🇰|hkp?\d/i, code: /(?:^|[^A-Za-z])HK(?![A-Za-z])/ },
  { key: 'TW', label: '台湾', flag: '🇹🇼', alias: /台湾|台灣|台北|taiwan|taipei|🇹🇼/i, code: /(?:^|[^A-Za-z])TW(?![A-Za-z])/ },
  { key: 'JP', label: '日本', flag: '🇯🇵', alias: /日本|东京|大阪|japan|tokyo|osaka|🇯🇵/i, code: /(?:^|[^A-Za-z])JP(?![A-Za-z])/ },
  { key: 'SG', label: '新加坡', flag: '🇸🇬', alias: /新加坡|狮城|singapore|🇸🇬/i, code: /(?:^|[^A-Za-z])SG(?![A-Za-z])/ },
  { key: 'US', label: '美国', flag: '🇺🇸', alias: /美国|洛杉矶|硅谷|西雅图|united ?states|los ?angeles|seattle|🇺🇸|🇺🇲/i, code: /(?:^|[^A-Za-z])US(?![A-Za-z])/ },
  { key: 'KR', label: '韩国', flag: '🇰🇷', alias: /韩国|首尔|korea|seoul|🇰🇷/i, code: /(?:^|[^A-Za-z])KR(?![A-Za-z])/ },
  { key: 'DE', label: '德国', flag: '🇩🇪', alias: /德国|法兰克福|germany|frankfurt|🇩🇪/i, code: /(?:^|[^A-Za-z])DE(?![A-Za-z])/ },
  { key: 'GB', label: '英国', flag: '🇬🇧', alias: /英国|伦敦|britain|london|🇬🇧/i, code: /(?:^|[^A-Za-z])UK(?![A-Za-z])/ },
  { key: 'FR', label: '法国', flag: '🇫🇷', alias: /法国|巴黎|france|paris|🇫🇷/i, code: /(?:^|[^A-Za-z])FR(?![A-Za-z])/ },
  { key: 'NL', label: '荷兰', flag: '🇳🇱', alias: /荷兰|阿姆斯特丹|netherlands|amsterdam|🇳🇱/i, code: /(?:^|[^A-Za-z])NL(?![A-Za-z])/ },
  { key: 'RU', label: '俄罗斯', flag: '🇷🇺', alias: /俄罗斯|莫斯科|russia|moscow|🇷🇺/i, code: /(?:^|[^A-Za-z])RU(?![A-Za-z])/ },
  { key: 'CA', label: '加拿大', flag: '🇨🇦', alias: /加拿大|canada|🇨🇦/i, code: /(?:^|[^A-Za-z])CA(?![A-Za-z])/ },
  { key: 'AU', label: '澳大利亚', flag: '🇦🇺', alias: /澳大利亚|悉尼|australia|sydney|🇦🇺/i, code: /(?:^|[^A-Za-z])AU(?![A-Za-z])/ },
  { key: 'IN', label: '印度', flag: '🇮🇳', alias: /印度|孟买|india|mumbai|🇮🇳/i, code: /(?:^|[^A-Za-z])IN(?![A-Za-z])/ },
  { key: 'TR', label: '土耳其', flag: '🇹🇷', alias: /土耳其|turkey|🇹🇷/i, code: /(?:^|[^A-Za-z])TR(?![A-Za-z])/ },
  { key: 'BR', label: '巴西', flag: '🇧🇷', alias: /巴西|brazil|🇧🇷/i, code: /(?:^|[^A-Za-z])BR(?![A-Za-z])/ },
  { key: 'MY', label: '马来西亚', flag: '🇲🇾', alias: /马来西亚|吉隆坡|malaysia|🇲🇾/i, code: /(?:^|[^A-Za-z])MY(?![A-Za-z])/ },
  { key: 'TH', label: '泰国', flag: '🇹🇭', alias: /泰国|thailand|🇹🇭/i, code: /(?:^|[^A-Za-z])TH(?![A-Za-z])/ },
  { key: 'VN', label: '越南', flag: '🇻🇳', alias: /越南|vietnam|🇻🇳/i, code: /(?:^|[^A-Za-z])VN(?![A-Za-z])/ },
  { key: 'PH', label: '菲律宾', flag: '🇵🇭', alias: /菲律宾|philippines|🇵🇭/i, code: /(?:^|[^A-Za-z])PH(?![A-Za-z])/ },
  { key: 'ID', label: '印尼', flag: '🇮🇩', alias: /印尼|印度尼西亚|indonesia|🇮🇩/i, code: /(?:^|[^A-Za-z])ID(?![A-Za-z])/ },
  { key: 'AE', label: '阿联酋', flag: '🇦🇪', alias: /阿联酋|迪拜|dubai|🇦🇪/i, code: /(?:^|[^A-Za-z])AE(?![A-Za-z])/ },
  { key: 'CN', label: '中国', flag: '🇨🇳', alias: /中国|大陆|上海|北京|广州|深圳|杭州|成都|china|shanghai|beijing|🇨🇳/i, code: /(?:^|[^A-Za-z])CN(?![A-Za-z])/ },
];

const CTRL = /[\u0000-\u001f\u007f]+/g;

/** 机场常见「非节点」条目：官网、公告、到期/流量提示、群组等。 */
const JUNK = [
  /官网|官方|website|https?:\/\//i,
  /地址|域名|备用站|防失联|订阅地址|订阅链接/i,
  /剩余流量|流量重置|已用流量|套餐|到期|过期|有效期|重置日/i,
  /电报|telegram|(?:^|[^a-z])tg(?:[^a-z]|$)|tg群|客服|交流群|群组|邀请|返利|优惠|折扣|购买|续费|充值/i,
  /邀请码|注册|登录|下载客户端|使用教程|教程|帮助|公告|通知|说明/i,
  /expire|traffic|reset|renew|subscribe|subscription|premium|upgrade/i,
];

const stripCtrl = (v: unknown) => String(v ?? '').replace(CTRL, ' ').replace(/\s+/g, ' ').trim();

export function regionOf(tag: string): Region | null {
  const text = stripCtrl(tag);
  if (!text) return null;
  for (const r of REGIONS) {
    if (r.alias.test(text) || r.code.test(text)) return { key: r.key, label: r.label, flag: r.flag };
  }
  return null;
}

/** 一眼就是机场公告/官网的条目，不作为节点输出。 */
export function isJunkName(tag: string): boolean {
  const text = stripCtrl(tag);
  if (!text) return true;
  return JUNK.some((re) => re.test(text));
}

export type NamedNode = ProxyNode & { country?: string; flag?: string };

/**
 * 统一命名：「🇭🇰 香港 01」。
 * 认不出地区的保持原名（去控制字符），同名自动补序号。
 */
export function unifyNames(nodes: ProxyNode[]): NamedNode[] {
  const counters = new Map<string, number>();
  const used = new Set<string>();
  const rename = new Map<string, string>();

  const out = nodes.map((node) => {
    const original = stripCtrl(node.tag) || '节点';
    const region = regionOf(original);
    const base = region ? `${region.flag} ${region.label}` : original;
    const seq = (counters.get(base) ?? 0) + 1;
    counters.set(base, seq);

    let final = `${base} ${String(seq).padStart(2, '0')}`;
    let n = 2;
    while (used.has(final)) {
      final = `${base} ${String(seq).padStart(2, '0')}-${n}`;
      n += 1;
    }
    used.add(final);
    if (original !== final) rename.set(original, final);
    return { ...node, tag: final, country: region?.label ?? '', flag: region?.flag ?? '' };
  });

  if (rename.size === 0) return out;
  return out.map((node) => {
    const target = node.detour ? rename.get(stripCtrl(node.detour)) : undefined;
    return target ? { ...node, detour: target } : node;
  });
}
