import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

const NO_CACHE_BASENAMES = new Set([
  'index.html',
  'sw.js',
  'registerSW.js',
  'manifest.webmanifest',
  'manifest.json'
]);

function cacheControlFor(pathname: string, basename: string): string {
  if (pathname.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (NO_CACHE_BASENAMES.has(basename) || /^workbox-.*\.js$/.test(basename)) {
    return 'no-cache, no-store, must-revalidate';
  }
  return 'public, max-age=3600';
}

export function registerStaticSpa(app: FastifyInstance, staticDir: string): boolean {
  const rootDir = path.resolve(staticDir);
  const indexPath = path.join(rootDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    app.log.warn({ staticDir: rootDir }, 'SERVE_STATIC_DIR missing index.html; SPA serving disabled');
    return false;
  }

  app.setNotFoundHandler(async (req, reply) => {
    const rawUrl = req.url ?? '/';
    const pathnameRaw = rawUrl.split('?')[0] ?? '/';

    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      pathnameRaw === '/api' ||
      pathnameRaw.startsWith('/api/') ||
      pathnameRaw.startsWith('/documentation') ||
      pathnameRaw === '/health' ||
      pathnameRaw === '/ready'
    ) {
      return reply.status(404).send({ error: 'Not Found' });
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent(pathnameRaw);
    } catch {
      return reply.status(400).send({ error: 'Bad Request' });
    }

    const relPath = pathname.replace(/^\/+/, '');
    const candidate = path.resolve(rootDir, relPath);
    if (candidate !== rootDir && !candidate.startsWith(rootDir + path.sep)) {
      return reply.status(404).send({ error: 'Not Found' });
    }

    if (relPath && fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        const ext = path.extname(candidate).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
        const base = path.basename(candidate);
        reply
          .status(200)
          .header('Content-Type', contentType)
          .header('Cache-Control', cacheControlFor(pathname, base));
        if (req.method === 'HEAD') return reply.send();
        return reply.send(fs.createReadStream(candidate));
      }
    }

    const accept = String(req.headers.accept ?? '');
    if (!path.extname(pathname) || accept.includes('text/html')) {
      reply
        .status(200)
        .header('Content-Type', 'text/html; charset=utf-8')
        .header('Cache-Control', 'no-cache, no-store, must-revalidate');
      if (req.method === 'HEAD') return reply.send();
      return reply.send(fs.createReadStream(indexPath));
    }

    return reply.status(404).send({ error: 'Not Found' });
  });

  return true;
}
