import { z } from 'zod';
import { prisma } from '../db.js';

export const ACTIVE_GRADES_SETTING_KEY = 'active_grades_config';

export const activeGradeEntrySchema = z.object({
  stage: z.enum(['primary', 'prep', 'secondary']),
  grade: z.string().min(1),
  subjectIds: z.array(z.string().min(1)).optional()
});

export const activeGradesConfigSchema = z.object({
  activeGrades: z.array(activeGradeEntrySchema).default([]),
  questionBankOnlyMode: z.boolean().default(true)
});

export type ActiveGradeEntry = z.infer<typeof activeGradeEntrySchema>;
export type ActiveGradesConfig = z.infer<typeof activeGradesConfigSchema>;

export const DEFAULT_ACTIVE_GRADES_CONFIG: ActiveGradesConfig = {
  activeGrades: [],
  questionBankOnlyMode: true
};

export function isGradeActive(cfg: ActiveGradesConfig, stage: string, grade: string): boolean {
  if (!cfg.activeGrades.length) return true;
  return cfg.activeGrades.some((entry) => entry.stage === stage && entry.grade === grade);
}

export function isSubjectAllowedForGrade(
  cfg: ActiveGradesConfig,
  stage: string,
  grade: string,
  subjectId: string
): boolean {
  if (!cfg.activeGrades.length) return true;
  const entry = cfg.activeGrades.find((e) => e.stage === stage && e.grade === grade);
  if (!entry) return false;
  if (!entry.subjectIds || entry.subjectIds.length === 0) return true;
  return entry.subjectIds.includes(subjectId);
}

export async function getActiveGradesConfig(): Promise<ActiveGradesConfig> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: ACTIVE_GRADES_SETTING_KEY } });
    if (!row?.valueJson) return { ...DEFAULT_ACTIVE_GRADES_CONFIG, activeGrades: [] };
    const parsed = JSON.parse(row.valueJson) as unknown;
    const result = activeGradesConfigSchema.safeParse(parsed);
    if (!result.success) return { ...DEFAULT_ACTIVE_GRADES_CONFIG, activeGrades: [] };
    return result.data;
  } catch {
    return { ...DEFAULT_ACTIVE_GRADES_CONFIG, activeGrades: [] };
  }
}

export async function saveActiveGradesConfig(cfg: ActiveGradesConfig): Promise<ActiveGradesConfig> {
  const validated = activeGradesConfigSchema.parse(cfg);
  await prisma.setting.upsert({
    where: { key: ACTIVE_GRADES_SETTING_KEY },
    create: { key: ACTIVE_GRADES_SETTING_KEY, valueJson: JSON.stringify(validated) },
    update: { valueJson: JSON.stringify(validated) }
  });
  return validated;
}
