import type { PortRange } from '../shared/ports.ts';

export type TlsUtls = {
  enabled: boolean;
  fingerprint?: string;
};

export type TlsReality = {
  enabled: boolean;
  public_key?: string;
  short_id?: string;
};

export type Tls = {
  enabled: boolean;
  insecure?: boolean;
  server_name?: string;
  alpn?: string[];
  utls?: TlsUtls;
  reality?: TlsReality;
};

export type Transport =
  | { type: 'ws'; path?: string; host?: string; headers?: Record<string, string>; early_data_header_name?: string; max_early_data?: number }
  | { type: 'http'; host?: string | string[]; path?: string; method?: string; headers?: Record<string, string> }
  | { type: 'grpc'; service_name?: string }
  | { type: 'quic' }
  | { type: 'httpupgrade'; host?: string; path?: string; headers?: Record<string, string> };

export type Multiplex = {
  enabled: boolean;
  protocol?: string;
  max_streams?: number;
  max_connections?: number;
  min_streams?: number;
  padding?: boolean;
};

export type ProxyNode = {
  tag: string;
  type: string;
  server?: string;
  server_port?: number;
  /** Hysteria2 端口跳跃区间（结构化；各输出自行序列化） */
  server_ports?: PortRange[];
  [key: string]: unknown;
  /** 来源：'manual' 手动节点、'inline' 内联文本，或订阅源的 host */
  origin?: string;
  detour?: string;
  tls?: Tls;
  transport?: Transport;
  multiplex?: Multiplex;
};

export type ParseResult = ProxyNode | null;
export type ParseOutput = ProxyNode | [ProxyNode, ProxyNode] | null;

export type Parser = (uri: string) => ParseResult;

export type UriParts = {
  scheme: string;
  netloc: string;
  path: string;
  query: string;
  fragment: string;
};
