const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/;
const MAX_COOKIES = 20;
const MAX_VALUE = 4096;

/**
 * A small cookie jar for one origin (the exchange). It keeps what the exchange sets, for example the hosted sandbox's
 * `seance_room` cookie, for the life of the process, and sends it back on every request. Nothing is written to disk.
 */
export class CookieJar {
  private readonly jar = new Map<string, { value: string; expires?: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Takes the `Set-Cookie` lines of one response. */
  store(setCookies: readonly string[]): void {
    for (const line of setCookies) {
      const [pair = "", ...attrs] = line.split(";");
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      let value = pair.slice(eq + 1).trim();
      if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
      if (!TOKEN.test(name) || !VALUE.test(value) || value.length > MAX_VALUE) continue;
      let expires: number | undefined;
      for (const a of attrs) {
        const [k = "", ...rest] = a.split("=");
        const key = k.trim().toLowerCase();
        const v = rest.join("=").trim();
        if (key === "max-age" && /^-?\d+$/.test(v)) expires = this.now() + Number(v) * 1000;
        else if (key === "expires" && expires === undefined) {
          const t = Date.parse(v);
          if (!Number.isNaN(t)) expires = t;
        }
      }
      if (expires !== undefined && expires <= this.now()) {
        this.jar.delete(name);
        continue;
      }
      if (!this.jar.has(name) && this.jar.size >= MAX_COOKIES) continue;
      this.jar.set(name, { value, ...(expires !== undefined ? { expires } : {}) });
    }
  }

  get(name: string): string | undefined {
    const c = this.jar.get(name);
    if (!c) return undefined;
    if (c.expires !== undefined && c.expires <= this.now()) {
      this.jar.delete(name);
      return undefined;
    }
    return c.value;
  }

  /** The `Cookie` request header, or undefined when the jar is empty. */
  header(): string | undefined {
    const parts: string[] = [];
    for (const name of [...this.jar.keys()]) {
      const v = this.get(name);
      if (v !== undefined) parts.push(`${name}=${v}`);
    }
    return parts.length ? parts.join("; ") : undefined;
  }
}
