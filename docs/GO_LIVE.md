# دليل الإطلاق والتشغيل في الإنتاج — إديو نور (EduNor)

دليل مختصر لإطلاق نسخة **بنك الأسئلة (صف واحد أولاً ثم التوسع)** وتشغيلها بأمان.

## 1. قائمة الأمان ومتغيرات البيئة

قبل فتح الموقع للطلاب، تأكد من ضبط المتغيرات التالية في بيئة الخادم (`server/.env` أو متغيرات Docker/الاستضافة):

- `JWT_SECRET`: قيمة عشوائية طويلة (32+ حرفاً) ولا تُستخدم قيمة التطوير.
- `CERTIFICATE_HMAC_SECRET`: مفتاح عشوائي مستقل عن `JWT_SECRET` لتوقيع الشهادات.
- `COOKIE_SECURE=true`: إجباري عند التشغيل خلف HTTPS.
- `TRUST_PROXY_HOPS`: عدد الـ proxies قدام السيرفر. الـ `Dockerfile` الموحد مظبوط على `1` لـ Cloud Run؛ خليه `2` لو قدامه load balancer. لو أقل من الواقع كل الطلاب يتحسبوا IP واحد في حد الطلبات.
- `ENABLE_API_DOCS=false`: إغلاق Swagger في الإنتاج (إلا لو محمي بـ VPN/Basic Auth).
- `CORS_ORIGINS=https://your-domain.com`: ضع نطاق الواجهة الحقيقي فقط.
- `APP_PUBLIC_URL=https://your-domain.com`: يُستخدم في روابط تفعيل البريد واستعادة كلمة المرور.
- `SUPER_ADMIN_EMAIL` و`SUPER_ADMIN_PASSWORD`: غيّر كلمة المرور الافتراضية فوراً لقيمة قوية وفريدة.
- `SEED_ON_START=false`: عطّل الـ seed بعد أول تشغيل حتى لا يُعاد ملء البيانات عند كل إعادة تشغيل.
- الحساب التجريبي `admin@edunor.local` لم يعد يُنشأ. لو قاعدة البيانات اتعمل لها seed قبل كده، احذفه من لوحة المستخدمين لأن كلمة مروره منشورة.
- **المصادقة الثنائية (2FA):** ادخل بحساب السوبر أدمن وفعّل TOTP 2FA من لوحة الأمان واحتفظ بأكواد الاسترداد في مكان آمن.

### البريد الإلكتروني والدفع (اختياري حسب التفعيل)

- **Resend (البريد):** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- **Paywall:** `PAYWALL_FREE_DAILY_QUESTIONS=15` (ويمكن تعديله لاحقاً من لوحة الأدمن)
- **Vodafone Cash (التحويل اليدوي):** `VODAFONE_CASH_WALLET`, `VODAFONE_CASH_INSTRUCTIONS`
- **Paymob Accept (الدفع الإلكتروني):**
  - `PAYMOB_API_KEY`
  - `PAYMOB_INTEGRATION_ID`
  - `PAYMOB_IFRAME_ID`
  - `PAYMOB_HMAC_SECRET`
  - سجّل رابط الـ **Webhook** التالي في لوحة Paymob (Transaction processed callback):
    `https://your-domain.com/api/v1/webhooks/paymob`

> ملاحظة: مسار `/api/v1/webhooks/` مستثنى تلقائياً من فحص CSRF ومؤمّن بالتحقق من `HMAC-SHA512`.

---

## 2. تسلسل إطلاق بنك الأسئلة (صف واحد أولاً)

1. شغّل migrations على قاعدة البيانات:
   ```bash
   npm run db:migrate
   ```
2. ادخل لوحة الإدارة (`/admin/settings`) واختر **الصفوف النشطة** (Active Grades) — ابدأ بالصف المستهدف فقط، وعند التوسع لاحقاً أضف الصفوف الأخرى بدون تعديل كود.
3. من `/admin/question-bank`:
   - حمّل قالب Excel / CSV / JSON.
   - ارفع الأسئلة باستخدام **Dry Run** أولاً لمراجعة أي أخطاء.
   - اعتمد الاستيراد وتأكد من علامة `isFreePreview` على عينة الأسئلة المجانية.
4. من `/admin/subscriptions`:
   - أنشئ باقات الاشتراك (شهرية / ترم / سنوية).
   - ولّد أكواد التفعيل (Redeem Codes) وصدّرها CSV إن كنت تبيع عبر موزعين أو مجموعات.
   - تأكد من رقم محفظة Vodafone Cash وتعليمات التحويل (أو مفاتيح Paymob).

---

## 3. النشر بـ Docker وReverse Proxy

ملف [docker-compose.staging.yml](../docker-compose.staging.yml) يشغّل `postgres` و`minio` و`server` و`app` (Nginx).

- حاوية الواجهة (`docker/nginx.app.conf`) تفعل:
  - ضغط `gzip` وحد رفع `25m` (لاستيراد ملفات الأسئلة الكبيرة).
  - ترويسات أمان أساسية وCaching ذكي (`immutable` لـ `/assets/`، وإعادة تحقق فوري لـ `sw.js` و`index.html` وملفات الـ manifest).
  - Proxy جاهز لمسار `/api/` نحو `http://server:3001` (باستخدام DNS الداخلي لـ Docker حتى لا تتعطل الحاوية لو شُغلت منفصلة).
- لو ستستخدم نفس النطاق (`https://your-domain.com`) للواجهة والـ API عبر Nginx، اضبط:
  ```env
  VITE_API_BASE_URL=https://your-domain.com
  ```
- في الإنتاج يُفضّل وضع Reverse Proxy خارجي مع TLS (مثل Caddy أو Nginx + Certbot أو Cloudflare) أمام الحاوية لإدارة شهادات HTTPS تلقائياً.

---

## 4. النسخ الاحتياطي والاستعادة لقاعدة البيانات (PostgreSQL)

السكريبتات في `scripts/` تدعم الاتصال المباشر عبر `DATABASE_URL` (من البيئة أو `server/.env`) أو السقوط التلقائي لحاوية `postgres` في Docker Compose.

### نسخ احتياطي يدوي

```bash
npm run db:backup
# أو
bash scripts/pg-backup.sh
```

يُنشئ ملفاً مضغوطاً بصيغة custom داخل `backups/` (مثل `edunor_YYYYMMDD_HHMMSS.dump`) مع ملف بصمة `.sha256` ويحذف النسخ الأقدم من `BACKUP_RETENTION_DAYS` (افتراضياً `14` يوماً).

> مجلد `backups/` مستثنى من Git وDocker حتى لا تُرفع أي بيانات مستخدمين بالخطأ. انسخ الملفات دورياً لتخزين خارجي (مثل S3/R2).

### نسخ احتياطي يومي تلقائي (Cron)

مثال لتشغيل نسخة احتياطية يومياً الساعة **03:00 صباحاً** (أضفه عبر `crontab -e`):

```cron
0 3 * * * cd /path/to/Edu_Nor && bash scripts/pg-backup.sh >> /var/log/edunor-backup.log 2>&1
```

### اختبار الاستعادة (Restore Drill)

اختبر استعادة نسخة احتياطية دورياً على قاعدة بيانات **تجريبية** للتأكد من سلامة النسخ:

```bash
npm run db:restore -- backups/edunor_YYYYMMDD_HHMMSS.dump
# أو بدون مطالبة تأكيد (داخل سكربت آلي)
bash scripts/pg-restore.sh --yes backups/edunor_YYYYMMDD_HHMMSS.dump
```

يتحقق السكريبت تلقائياً من بصمة `.sha256` قبل المساس بقاعدة البيانات، ويطلب كتابة `RESTORE` للتأكيد ما لم يُمرَّر `--yes`.

---

## 5. الإصدار والاختبارات الآلية (CI)

- تم توحيد **Node 22** في `.nvmrc` وملفات `package.json` وDockerfiles وGitHub Actions.
- workflow [.github/workflows/ci.yml](../.github/workflows/ci.yml) يشغّل على كل `push` و`pull_request`:
  - `server`: `prisma validate` + `build` + `vitest run`
  - `app`: `build` + `vitest run` + حارس حجم الحزمة الرئيسية (`dist/assets/index-*.js < 260 KiB`)
- workflow [.github/workflows/db-smoke.yml](../.github/workflows/db-smoke.yml) يتحقق من `prisma validate` و`prisma migrate deploy` على PostgreSQL 16.
