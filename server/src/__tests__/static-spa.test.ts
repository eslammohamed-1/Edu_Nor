import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../env.js';
import { registerStaticSpa } from '../lib/static-spa.js';

describe('registerStaticSpa', () => {
  let tmpRoot = '';
  let staticDir = '';

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'edunor-spa-test-'));
    staticDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(path.join(staticDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'secret.txt'), 'TOP_SECRET', 'utf8');
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><html><body>EDUNOR_SPA</body></html>', 'utf8');
    fs.writeFileSync(path.join(staticDir, 'assets', 'app.js'), 'console.log("ok");', 'utf8');
    fs.writeFileSync(path.join(staticDir, 'sw.js'), '// service worker', 'utf8');
  });

  afterAll(() => {
    if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('serves hashed assets as immutable, sw.js as no-cache, SPA routes as index.html, keeps /api 404, and blocks traversal', async () => {
    const app = Fastify();
    const enabled = registerStaticSpa(app, staticDir);
    expect(enabled).toBe(true);
    await app.ready();

    try {
      const assetRes = await app.inject({ method: 'GET', url: '/assets/app.js' });
      expect(assetRes.statusCode).toBe(200);
      expect(assetRes.headers['content-type']).toContain('application/javascript');
      expect(assetRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(assetRes.body).toContain('console.log("ok")');

      const swRes = await app.inject({ method: 'GET', url: '/sw.js' });
      expect(swRes.statusCode).toBe(200);
      expect(swRes.headers['cache-control']).toBe('no-cache, no-store, must-revalidate');

      const spaRes = await app.inject({ method: 'GET', url: '/practice' });
      expect(spaRes.statusCode).toBe(200);
      expect(spaRes.headers['content-type']).toContain('text/html');
      expect(spaRes.body).toContain('EDUNOR_SPA');

      const apiRes = await app.inject({ method: 'GET', url: '/api/v1/unknown' });
      expect(apiRes.statusCode).toBe(404);
      expect(apiRes.json()).toEqual({ error: 'Not Found' });

      const traversalRes = await app.inject({ method: 'GET', url: '/..%2Fsecret.txt' });
      expect(traversalRes.statusCode).toBe(404);
      expect(traversalRes.body).not.toContain('TOP_SECRET');
    } finally {
      await app.close();
    }
  });
});

describe('loadEnv boolean parsing', () => {
  const saved: Record<string, string | undefined> = {};
  const keys = [
    'DATABASE_URL',
    'JWT_SECRET',
    'SUPER_ADMIN_EMAIL',
    'SUPER_ADMIN_PASSWORD',
    'COOKIE_SECURE',
    'ENABLE_API_DOCS',
    'SKIP_BREACH_CHECK',
    'S3_USE_PATH_STYLE'
  ];

  beforeAll(() => {
    for (const k of keys) saved[k] = process.env[k];
  });

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("parses string 'false' accurately instead of coercing to true", () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    process.env.JWT_SECRET = 'a-very-long-test-secret-value';
    process.env.SUPER_ADMIN_EMAIL = 'admin@example.com';
    process.env.SUPER_ADMIN_PASSWORD = 'StrongPassword123!';
    process.env.COOKIE_SECURE = 'false';
    process.env.ENABLE_API_DOCS = 'false';
    process.env.SKIP_BREACH_CHECK = '0';
    process.env.S3_USE_PATH_STYLE = 'false';

    const env = loadEnv();
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.ENABLE_API_DOCS).toBe(false);
    expect(env.SKIP_BREACH_CHECK).toBe(false);
    expect(env.S3_USE_PATH_STYLE).toBe(false);
  });
});
