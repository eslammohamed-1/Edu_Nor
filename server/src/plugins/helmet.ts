import helmet from '@fastify/helmet';
import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';
import type { Env } from '../env.js';

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const helmetPluginImpl: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  const origins = list(env.CORS_ORIGINS).filter((s) => s !== 'same-origin' && s !== '*');

  await app.register(helmet, {
    global: true,
    contentSecurityPolicy: env.ENABLE_API_DOCS ? false : {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        // فيديوهات الدروس: ملفات مباشرة من أي https، وHLS يحتاج نطاقه في CSP_EXTRA_CONNECT_SRC
        mediaSrc: ["'self'", 'blob:', 'https:'],
        workerSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", ...origins, ...list(env.CSP_EXTRA_CONNECT_SRC)],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        frameSrc: [
          "'self'",
          'https://www.youtube.com',
          'https://www.youtube-nocookie.com',
          'https://player.vimeo.com',
          ...list(env.CSP_EXTRA_FRAME_SRC)
        ],
        objectSrc: ["'none'"],
        // على http (تشغيل محلي أو شبكة داخلية) الترقية التلقائية لـ https توقف الموقع
        upgradeInsecureRequests: env.COOKIE_SECURE ? [] : null
      }
    },
    // يوتيوب يرفض تشغيل الفيديو المضمّن لو الصفحة لا ترسل Referer
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false
  });
};

/** fastify-plugin: بدونه تنحصر الـ headers داخل هذا الملحق ولا تصل لأي مسار. */
export const helmetPlugin = fp(helmetPluginImpl, { name: 'security-headers' });
