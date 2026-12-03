import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'karyasetu_sid';

export function parseCookies(
  cookieHeader: string | undefined
): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const cookies: Record<string, string> = {};
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const rawValue = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function isHttpsDeployment(req: Request): boolean {
  const forwardedProto = req.get('x-forwarded-proto');
  if (forwardedProto) {
    const firstProto = forwardedProto.split(',')[0]?.trim().toLowerCase();
    if (firstProto === 'https') return true;
  }
  if (req.secure) return true;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  expiresAt: Date
): void {
  const maxAgeSeconds = Math.max(
    0,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000)
  );
  const https = isHttpsDeployment(req);

  const segments = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresAt.toUTCString()}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];

  if (https) {
    segments.push('Secure', 'Partitioned');
  }

  res.append('Set-Cookie', segments.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsDeployment(req);
  const segments = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];

  if (https) {
    segments.push('Secure', 'Partitioned');
  }

  res.append('Set-Cookie', segments.join('; '));
}

export function getAllowedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();
  const forwardedHost = req.get('x-forwarded-host');
  const host = req.get('host');
  if (forwardedHost) {
    for (const h of forwardedHost.split(',')) {
      const trimmed = h.trim().toLowerCase();
      if (trimmed) hosts.add(trimmed);
    }
  }
  if (host) {
    hosts.add(host.trim().toLowerCase());
  }
  if (process.env.APP_URL) {
    try {
      const appUrl = new URL(process.env.APP_URL);
      hosts.add(appUrl.host.toLowerCase());
    } catch {
      // Ignore malformed APP_URL placeholder
    }
  }
  return hosts;
}

export function isTrustedOriginHeader(
  req: Request,
  headerValue: string
): boolean {
  try {
    const parsed = new URL(headerValue);
    const allowedHosts = getAllowedHosts(req);
    return allowedHosts.has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}
