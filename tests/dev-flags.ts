/** 测试环境：允许内网订阅源、跳过目标 DNS 校验（等价 dev-server 的本地开关）。 */
import { setAllowPrivateSources } from '../src/server/nodes.ts';
import { setDnsCheckEnabled } from '../src/server/ssrf.ts';

setAllowPrivateSources(true);
setDnsCheckEnabled(false);
