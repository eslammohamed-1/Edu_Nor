/**
 * يعيد بناء جداول Quiz من لقطة `AdminSnapshot.quizzes`.
 * الحفظ من لوحة الإدارة يزامنها تلقائيًا؛ السكريبت للإصلاح اليدوي فقط.
 * من جذر المستودع: `npm run migrate:quizzes`
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') });

const { migrateQuizzesFromAdminSnapshot } = await import('../src/lib/sync-quizzes-relational.js');
const { prisma } = await import('../src/db.js');

try {
  console.log('تمت المزامنة:', await migrateQuizzesFromAdminSnapshot());
} finally {
  await prisma.$disconnect();
}
