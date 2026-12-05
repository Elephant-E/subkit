/** 配置本身有问题时抛出；渲染层只报错，不替用户修配置。 */
export class ConfigError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ConfigError';
    this.code = code;
  }
}
