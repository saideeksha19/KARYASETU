import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../src/server/app.ts';
import { redactForLog, scrubLogText } from '../src/server/utils/logger.ts';

const originalNodeEnv = process.env.NODE_ENV;
const originalLogLevel = process.env.LOG_LEVEL;

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
  if (originalLogLevel === undefined) {
    delete process.env.LOG_LEVEL;
  } else {
    process.env.LOG_LEVEL = originalLogLevel;
  }
  vi.restoreAllMocks();
});

describe('KARYASETU security headers and CSP', () => {
  it('sends baseline headers and no CSP in development', async () => {
    process.env.NODE_ENV = 'development';
    const app = createApiApp({ enableRequestLogging: false });
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe(
      'strict-origin-when-cross-origin'
    );
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toBeUndefined();
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });

  it('applies a CSP and HSTS in production without breaking iframe previews', async () => {
    process.env.NODE_ENV = 'production';
    const app = createApiApp({ enableRequestLogging: false });
    const response = await request(app).get('/api/health');

    const csp = response.headers['content-security-policy'];
    expect(typeof csp).toBe('string');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(csp).toContain('font-src');
    expect(csp).toContain('fonts.gstatic.com');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('frame-ancestors *');
    expect(response.headers['strict-transport-security']).toBe(
      'max-age=15552000; includeSubDomains'
    );
  });

  it('returns a request id and never logs query strings or bodies', async () => {
    process.env.NODE_ENV = 'development';
    process.env.LOG_LEVEL = 'debug';
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => {
      logs.push(String(line));
    });

    const app = createApiApp();
    const response = await request(app)
      .get('/api/health?token=super-secret-token-value')
      .set('X-Request-Id', 'test-request-id-123')
      .send();

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe('test-request-id-123');

    const line = logs.find((entry) => entry.includes('http_request'));
    expect(line).toBeDefined();
    const parsed = JSON.parse(line as string);
    expect(parsed.event).toBe('http_request');
    expect(parsed.path).toBe('/api/health');
    expect(parsed.status).toBe(200);
    expect(typeof parsed.durationMs).toBe('number');
    expect(line).not.toContain('super-secret-token-value');
    expect(line).not.toContain('token=');
  });

  it('correlates unexpected errors with a request id and scrubs their message', async () => {
    process.env.NODE_ENV = 'development';
    process.env.LOG_LEVEL = 'debug';
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((line: string) => {
      errors.push(String(line));
    });

    const secret = `token=${'a'.repeat(60)}`;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = createApiApp({
      mountExtraApiRoutes: (expressApp) => {
        expressApp.get('/api/test-explode', () => {
          throw new Error(`Unexpected failure ${secret}`);
        });
      },
    });

    const response = await request(app).get('/api/test-explode');
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(typeof response.body.error.requestId).toBe('string');
    expect(response.body.error.message).not.toContain(secret);

    const logged = errors.join('\n');
    expect(logged).toContain('unhandled_api_error');
    expect(logged).not.toContain(secret);
    expect(logged).not.toContain('a'.repeat(60));
  });
});

describe('KARYASETU log redaction', () => {
  it('redacts credential-shaped keys and values', () => {
    const redacted = redactForLog({
      email: 'person@example.com',
      password: 'SuperSecret#2026',
      token: 'abc',
      sessionCookie: 'sid=123',
      privateNote: 'burnout details',
      energyLevel: 2,
      nested: {
        newPassword: 'AnotherSecret#2026',
        safe: 'visible',
      },
      list: [{ passwordHash: 'scrypt$N=16384,r=8,p=1$c2FsdA$aGFzaA' }],
    }) as Record<string, unknown>;

    expect(redacted.email).toBe('person@example.com');
    expect(redacted.password).toBe('[redacted]');
    expect(redacted.token).toBe('[redacted]');
    expect(redacted.sessionCookie).toBe('[redacted]');
    expect(redacted.privateNote).toBe('[redacted]');
    expect(redacted.energyLevel).toBe('[redacted]');
    expect(redacted.list).toEqual([{ passwordHash: '[redacted]' }]);
    expect(redacted.nested).toEqual({
      newPassword: '[redacted]',
      safe: 'visible',
    });
    expect(JSON.stringify(redacted)).not.toContain('SuperSecret');
    expect(JSON.stringify(redacted)).not.toContain('scrypt$');
  });

  it('scrubs scrypt hashes and long tokens embedded in free text', () => {
    const message = `failed query params: scrypt$N=16384,r=8,p=1$c2FsdA$aGFzaA and ${'B'.repeat(50)}`;
    const scrubbed = scrubLogText(message);

    expect(scrubbed).not.toContain('scrypt$');
    expect(scrubbed).not.toContain('B'.repeat(50));
    expect(scrubbed).toContain('[redacted-hash]');
    expect(scrubbed).toContain('[redacted-value]');
  });
});
