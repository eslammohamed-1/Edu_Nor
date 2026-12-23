import { z } from 'zod';

function envBool(defaultValue: boolean) {
  return z.preprocess((val) => {
    if (val === undefined || val === null) return defaultValue;
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === '') return defaultValue;
      if (['false', '0', 'no'].includes(normalized)) return false;
      if (['true', '1', 'yes'].includes(normalized)) return true;
    }
    return val;
  }, z.boolean());
}

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 chars'),
  /** اختياري: مفتاح منفصل لتوقيع الشهادات؛ إن غاب يُستخدم JWT_SECRET (تطوير فقط) */
  CERTIFICATE_HMAC_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_EXPIRES_SEC: z.coerce.number().default(900),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().default(7),
  PORT: z.coerce.number().default(3001),
  SUPER_ADMIN_EMAIL: z.string().email(),
  SUPER_ADMIN_PASSWORD: z.string().min(8),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: envBool(false),
  /**
   * عدد الـ proxies الموثوقة أمام السيرفر (Cloud Run = 1، أو 2 لو قدامه load balancer).
   * صفر = السيرفر مكشوف مباشرة، ويُتجاهل X-Forwarded-For لأن أي حد يقدر يزوّره.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** مجلد ملفات الواجهة المبنية (app/dist) عند الاستضافة الموحدة على Cloud Run */
  SERVE_STATIC_DIR: z.string().optional(),
  /** مجلد ملفات CSV في المستودع؛ افتراضيًا ../data/csv من مجلد تشغيل السيرفر */
  CSV_DATA_DIR: z.string().optional(),
  /** جذر بنك الأسئلة: `<repo>/data/question-bank` إن وُجد؛ أو مسار نسبي لمستودع المشروع */
  /** في الإنتاج اضبطها false — غالبًا true للتطوير المحلي عبر .env */
  ENABLE_API_DOCS: envBool(false),
  /** رابط الواجهة العام لروابط استعادة كلمة المرور */
  APP_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  /** مفتاح Resend لإرسال البريد (اختياري) */
  RESEND_API_KEY: z.string().optional(),
  /** الإيميل الذي سيُرسل منه البريد (مثل noreply@edunor.com) */
  RESEND_FROM_EMAIL: z.string().default('onboarding@resend.dev'),
  /** تعطيل فحص haveibeenpwned (مفيد محلياً بدون شبكة) */
  SKIP_BREACH_CHECK: envBool(false),
  /** CSP: يسمح بالاتصال بهذه الأصول بالإضافة لـ self (مفصول بفواصل) */
  CSP_EXTRA_CONNECT_SRC: z.string().optional(),
  /** CSP: مواقع إضافية مسموح بتضمينها في iframe غير يوتيوب وفيميو (مفصول بفواصل) */
  CSP_EXTRA_FRAME_SRC: z.string().optional(),
  /** S3-compatible (MinIO محليًا) — كلها اختيارية حتى تفعيل الرفع */
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_USE_PATH_STYLE: envBool(true),
  /** حد الأسئلة اليومي المجاني (يمكن تعديله لاحقاً من لوحة الأدمن) */
  PAYWALL_FREE_DAILY_QUESTIONS: z.coerce.number().int().min(0).default(15),
  /** إعدادات Paymob Accept (اختيارية حتى التفعيل الفعلي) */
  PAYMOB_API_KEY: z.string().optional(),
  PAYMOB_INTEGRATION_ID: z.string().optional(),
  PAYMOB_IFRAME_ID: z.string().optional(),
  PAYMOB_HMAC_SECRET: z.string().optional(),
  /** بيانات محفظة Vodafone Cash الافتراضية للتحويل اليدوي */
  VODAFONE_CASH_WALLET: z.string().optional(),
  VODAFONE_CASH_INSTRUCTIONS: z.string().optional()
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(parsed.error.flatten().fieldErrors);
    throw new Error('Invalid server environment');
  }
  return parsed.data;
}
