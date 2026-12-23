/**
 * مسار الرجوع بعد تسجيل الدخول (`?redirect=`): مسار داخلي فقط، لأن القيمة تأتي من الرابط.
 * الصفحة الرئيسية لا تُعدّ وجهة، فيذهب المستخدم إلى لوحته المعتادة.
 */
export function safeRedirect(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  return raw === '/' ? null : raw;
}
