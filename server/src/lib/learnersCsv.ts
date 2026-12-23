import fs from 'fs';
import path from 'path';
import type { User } from '@prisma/client';

const HEADER = 'id,email,name,phone,stage,grade,secondary_track,registered_at\n';

function csvCell(raw: string): string {
  // اسم يبدأ بـ = أو @ ينفّذه Excel كمعادلة عند فتح الملف؛ أرقام الهاتف (+20...) تُترك كما هي
  const value = /^[=+\-@\t\r]/.test(raw) && !/^\+?\d+$/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** مجلد private متجاهَل في Git وDocker لأن الملف فيه أسماء وتليفونات طلاب. */
function resolvePrivateDir(csvDataDir?: string): string {
  const base = csvDataDir?.trim() || path.join('..', 'data', 'csv');
  return path.resolve(base, 'private');
}

/**
 * إلحاق صف بمسجّل جديد في private/learners_export.csv (بدون كلمة مرور).
 * يُستخدم مع مصدر CSV المؤقت؛ الأخطاء تُسجَّل ولا تُفشل الطلب.
 */
export function appendLearnerExportCsv(csvDataDir: string | undefined, user: User): void {
  try {
    const dir = resolvePrivateDir(csvDataDir);
    const file = path.join(dir, 'learners_export.csv');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(file) || fs.statSync(file).size === 0) {
      fs.writeFileSync(file, HEADER, 'utf-8');
    }
    const row = [
      csvCell(user.id),
      csvCell(user.email),
      csvCell(user.name),
      csvCell(user.phone ?? ''),
      csvCell(user.stage ?? ''),
      csvCell(user.grade ?? ''),
      csvCell(user.secondaryTrack ?? ''),
      csvCell(user.createdAt.toISOString())
    ].join(',');
    fs.appendFileSync(file, `${row}\n`, 'utf-8');
  } catch (e) {
    console.error('[learnersCsv] append failed', e);
  }
}
