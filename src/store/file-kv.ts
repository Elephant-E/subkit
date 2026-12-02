import type { KV } from './kv.ts';

export class FileKV implements KV {
  private dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private async fs() {
    return import('node:fs/promises');
  }

  private name(key: string): string {
    return Buffer.from(key, 'utf8').toString('base64url');
  }

  private path(key: string) {
    return `${this.dir}/${this.name(key)}.json`;
  }

  async get(key: string): Promise<string | null> {
    const fs = await this.fs();
    try {
      return await fs.readFile(this.path(key), 'utf8');
    } catch (err) {
      if ((err as { code?: string }).code === 'ENOENT') return null;
      throw err;
    }
  }

  async put(key: string, value: string): Promise<void> {
    const fs = await this.fs();
    await fs.mkdir(this.dir, { recursive: true });
    const tmp = `${this.path(key)}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, value, 'utf8');
    await fs.rename(tmp, this.path(key));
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
        .map((f) => Buffer.from(f.slice(0, -5), 'base64url').toString('utf8'))
        .filter((k) => k.startsWith(prefix))
        .sort();
    } catch {
      return [];
    }
  }
}
