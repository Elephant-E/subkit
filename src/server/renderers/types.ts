import type { ProxyNode } from '../../parsers/types.ts';
import type { Settings } from '../../store/settings.ts';
import type { Target } from '../targets.ts';
import type { Env } from '../env.ts';
import type { SingboxVersion } from '../../render/version.ts';

export type RenderInput<T extends Target = Target> = {
  env: Env;
  settings: Settings;
  target: T;
  /** 已按订阅设置重命名/过滤后的节点 */
  named: ProxyNode[];
  /** 源站给的原始链接（可能为空） */
  links: string[];
  group: string;
  /** 仅 sing-box：由 `?ver=` 指定时覆盖模板里的版本 */
  version?: SingboxVersion;
};

export type RenderOutput = {
  body: string;
  contentType: string;
  /** 实际写进输出的节点数 */
  nodes: number;
  /** 输入节点里没写进输出的数量（类型/传输不支持、无 URI 表达等），对应头 x-subkit-skipped */
  skipped: number;
  extraHeaders?: Record<string, string>;
};

/** 渲染器返回 Response 表示「直接结束请求」（例如 409/422）。 */
export type Renderer<T extends Target = Target> = (input: RenderInput<T>) => Promise<RenderOutput | Response>;
