#!/usr/bin/env node
/**
 * إعادة تعيين كلمة مرور سوبر الأدمن من سطر الأوامر (استرداد وصول)، مع إنهاء جلساته المفتوحة.
 * التشغيل:
 *   cd server && npm run superadmin:reset -- "NewSecurePass10!"
 */
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/lib/password.js';
import { evaluatePasswordPolicy } from '../src/lib/passwordPolicy.js';
import { clearLoginFailures } from '../src/lib/loginLockout.js';
import { revokeUserSessions } from '../src/lib/session.js';

const newPass = process.argv[2];
const email = (process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@edunor.local').trim().toLowerCase();

if (!newPass) {
  console.error('الاستخدام: npm run superadmin:reset -- "<كلمة المرور الجديدة>"');
  process.exit(1);
}

const user = await prisma.user.findUnique({ where: { email } });
if (!user) {
  console.error('لا يوجد مستخدم بهذا البريد:', email);
  process.exit(1);
}

const pol = await evaluatePasswordPolicy(newPass, { email: user.email, name: user.name });
if (!pol.ok) {
  console.error('سياسة كلمة المرور:', pol.errors.join(' — '));
  process.exit(1);
}

const passwordHash = await hashPassword(newPass);
await prisma.$transaction(async (tx) => {
  await tx.user.update({
    where: { id: user.id },
    data: { passwordHash, role: 'super_admin' }
  });
  await revokeUserSessions(tx, user.id);
});
await clearLoginFailures(email);

await prisma.auditLog.create({
  data: {
    actorName: 'CLI',
    actorRole: 'system',
    action: 'security.superadmin_password.cli_reset',
    actorId: null,
    targetJson: JSON.stringify({ type: 'user', id: user.id, label: email })
  }
});

console.log('تم تحديث كلمة مرور السوبر أدمن وكُتب سجل تدقيق.');
await prisma.$disconnect();
