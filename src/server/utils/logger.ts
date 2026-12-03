import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function configuredLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL ?? '').toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return process.env.NODE_ENV === 'production' ? 'info' : 'debug';
}

const SENSITIVE_KEY_PATTERN =
  /password|passcode|token|secret|cookie|authorization|session|note|energy|hash/i;

const SCRYPT_HASH_PATTERN = /scrypt\$[^\s"',}]+/g;
const LONG_TOKEN_PATTERN = /[A-Za-z0-9_-]{43,}/g;

/** Removes credential-shaped substrings from free text (e.g. driver errors). */
export function scrubLogText(value: string): string {
  return value
    .replace(SCRYPT_HASH_PATTERN, '[redacted-hash]')
    .replace(LONG_TOKEN_PATTERN, '[redacted-value]');
}

/**
 * Recursively redacts sensitive keys and credential-shaped values.
 * Intended for small metadata objects, never request or response bodies.
 */
export function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubLogText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    return { name: value.name, message: scrubLogText(value.message) };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactForLog(item, depth + 1));
  }
  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[redacted]'
        : redactForLog(val, depth + 1);
    }
    return output;
  }
  return '[unloggable]';
}

export function logEvent(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {}
): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[configuredLevel()]) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'karyasetu',
    event,
    ...(redactForLog(fields) as Record<string, unknown>),
  };

  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Logs one structured line per API request. Paths only (no query strings),
 * no headers, no cookies and no bodies.
 */
export function requestLogger() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.startsWith('/api')) {
      next();
      return;
    }

    const incoming = req.get('x-request-id');
    const requestId =
      incoming && incoming.length > 0 && incoming.length <= 100
        ? incoming
        : randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      logEvent('info', 'http_request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      });
    });

    next();
  };
}
