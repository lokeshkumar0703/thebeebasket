import type { RequestHandler } from 'express';

// Trust only explicitly configured proxy addresses or hop count (e.g., 1 on Render), never arbitrary forwarded headers.
export function proxyTrust(value: string | undefined): false | number | string[] {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    return hops > 0 ? hops : false;
  }
  const addresses = trimmed.split(',').map((entry) => entry.trim()).filter(Boolean);
  return addresses.length ? addresses : false;
}

export function browserWriteGuard(allowedOrigins: ReadonlySet<string>): RequestHandler {
  return (request, response, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
    const origin = request.get('origin');
    // Non-browser clients and signed provider webhooks do not send Fetch Metadata.
    // A cross-site browser write must explicitly identify an allowed origin.
    if ((origin && !allowedOrigins.has(origin)) ||
        (request.get('sec-fetch-site') === 'cross-site' && (!origin || !allowedOrigins.has(origin)))) {
      return response.status(403).json({ error: { code: 'ORIGIN_DENIED', message: 'Origin not allowed.' } });
    }
    return next();
  };
}
