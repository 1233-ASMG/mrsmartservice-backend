/**
 * Límite simple en memoria (un proceso). Sirve para el panel y credenciales
 * públicas; no sustituye un WAF en un producto con mucho tráfico.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_KEYS = 50_000;

function sweep(now: number) {
  for (const [k, v] of buckets) {
    if (now >= v.resetAt) buckets.delete(k);
  }
}

export function allowAttempt(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > MAX_KEYS) sweep(now);
  const cur = buckets.get(key);
  if (!cur || now >= cur.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) return false;
  cur.count += 1;
  return true;
}

/**
 * IP del cliente para el rate limit.
 * NO se lee X-Forwarded-For a mano: cualquiera puede inventar esa cabecera.
 * Express calcula req.ip respetando "trust proxy" (configurado en main.ts con
 * TRUST_PROXY_HOPS), así solo cuentan los saltos de proxies propios (Cloud Run).
 */
export function clientKey(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}
