import type { KV } from './kv.ts';

export class UpstashKV implements KV {
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/$/, '');
    this.token = token;
  }

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`upstash ${res.status}`);
    const data = (await res.json()) as { result?: unknown; error?: string };
    if (data.error) throw new Error(`upstash: ${data.error}`);
    return data.result;
  }

  async get(key: string): Promise<string | null> {
    const r = await this.command(['GET', key]);
    return typeof r === 'string' ? r : null;
  }

  async put(key: string, value: string): Promise<void> {
    await this.command(['SET', key, value]);
  }

  async delete(key: string): Promise<void> {
    await this.command(['DEL', key]);
  }

  async list(prefix: string): Promise<string[]> {
    const r = (await this.command(['KEYS', `${prefix}*`])) as string[] | null;
    return Array.isArray(r) ? r.sort() : [];
  }
}
