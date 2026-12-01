export interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

export class MemoryKV implements KV {
  private map = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async put(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

type KVNamespaceLike = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ keys: { name: string }[] }>;
};

export class CloudflareKV implements KV {
  private ns: KVNamespaceLike;

  constructor(ns: KVNamespaceLike) {
    this.ns = ns;
  }

  get(key: string) {
    return this.ns.get(key);
  }

  put(key: string, value: string) {
    return this.ns.put(key, value);
  }

  delete(key: string) {
    return this.ns.delete(key);
  }

  async list(prefix: string) {
    const res = await this.ns.list({ prefix });
    return res.keys.map((k) => k.name).sort();
  }
}

export class FileKV implements KV {
  private dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private async fs() {
    return import('node:fs/promises');
  }

  private path(key: string) {
    const safe = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${this.dir}/${safe}.json`;
  }

  async get(key: string): Promise<string | null> {
    const fs = await this.fs();
    try {
      return await fs.readFile(this.path(key), 'utf8');
    } catch {
      return null;
    }
  }

  async put(key: string, value: string): Promise<void> {
    const fs = await this.fs();
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(this.path(key), value, 'utf8');
  }

  async delete(key: string): Promise<void> {
    const fs = await this.fs();
    try {
      await fs.unlink(this.path(key));
    } catch {
      /* ignore */
    }
  }

  async list(prefix: string): Promise<string[]> {
    const fs = await this.fs();
    try {
      const files = await fs.readdir(this.dir);
      return files
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
        .filter((k) => k.startsWith(prefix.replace(/[^a-zA-Z0-9._-]/g, '_')))
        .sort();
    } catch {
      return [];
    }
  }
}

export function newId(length = 8): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
