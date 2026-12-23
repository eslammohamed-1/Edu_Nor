import { z } from 'zod';

export const QUESTION_TYPES = [
  'mcq',
  'mrq',
  'ordering',
  'matching',
  'gap',
  'string',
  'input',
  'frq',
  'counting',
  'puzzle',
  'opinion',
  'gmrq',
  'multipart'
] as const;

export type SupportedQuestionType = (typeof QUESTION_TYPES)[number];
export type QuestionStage = 'primary' | 'prep' | 'secondary';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type ContentStatus = 'draft' | 'published' | 'archived';

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportDefaults {
  stage?: QuestionStage;
  grade?: string;
  secondaryTrack?: string;
  term?: number;
  subjectId?: string;
  chapterId?: string;
  lessonId?: string;
  difficulty?: QuestionDifficulty;
  status?: ContentStatus;
  sourceTag?: string;
  isFreePreview?: boolean;
}

export const importDefaultsSchema = z.object({
  stage: z.enum(['primary', 'prep', 'secondary']).optional(),
  grade: z.string().min(1).optional(),
  secondaryTrack: z.string().min(1).optional(),
  term: z.coerce.number().int().min(1).max(2).optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  lessonId: z.string().min(1).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  sourceTag: z.string().min(1).optional(),
  isFreePreview: z.boolean().optional()
});

export interface NormalizedQuestionBankRecord {
  stage: QuestionStage;
  grade: string;
  secondaryTrack: string | null;
  term: number | null;
  subjectId: string | null;
  chapterId: string | null;
  lessonId: string | null;
  type: SupportedQuestionType;
  difficulty: QuestionDifficulty;
  points: number;
  stem: string;
  payloadJson: Record<string, unknown>;
  explanation: string;
  learningOutcome: string | null;
  tagsJson: string;
  isFreePreview: boolean;
  status: ContentStatus;
  sourceTag: string | null;
}

function cleanKey(k: string): string {
  return k.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function buildLookup(raw: Record<string, unknown>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(raw)) {
    map.set(cleanKey(k), v);
  }
  return map;
}

function pick(map: Map<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    const val = map.get(cleanKey(k));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

function asTrimmedString(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === '' ? undefined : s;
}

function parseJsonString<T>(v: unknown): T | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'object') return v as T;
  const s = String(v).trim();
  if (!s) return undefined;
  try {
    return JSON.parse(s) as T;
  } catch {
    return undefined;
  }
}

export function normalizeStage(raw: unknown): QuestionStage | undefined {
  const s = asTrimmedString(raw)?.toLowerCase();
  if (!s) return undefined;
  if (s === 'primary' || s === 'ابتدائي' || s === 'الابتدائي' || s === 'المرحلة الابتدائية') return 'primary';
  if (s === 'prep' || s === 'preparatory' || s === 'إعدادي' || s === 'اعدادي' || s === 'الإعدادي' || s === 'الاعدادي') {
    return 'prep';
  }
  if (s === 'secondary' || s === 'ثانوي' || s === 'الثانوي' || s === 'ثانوية عامة') return 'secondary';
  return undefined;
}

export function normalizeDifficulty(raw: unknown): QuestionDifficulty | undefined {
  const s = asTrimmedString(raw)?.toLowerCase();
  if (!s) return undefined;
  if (s === 'easy' || s === 'سهل') return 'easy';
  if (s === 'medium' || s === 'med' || s === 'متوسط') return 'medium';
  if (s === 'hard' || s === 'صعب') return 'hard';
  return undefined;
}

export function normalizeStatus(raw: unknown): ContentStatus | undefined {
  const s = asTrimmedString(raw)?.toLowerCase();
  if (!s) return undefined;
  if (s === 'draft' || s === 'مسودة') return 'draft';
  if (s === 'published' || s === 'منشور') return 'published';
  if (s === 'archived' || s === 'مؤرشف') return 'archived';
  return undefined;
}

function parseBool(raw: unknown): boolean | undefined {
  if (typeof raw === 'boolean') return raw;
  const s = asTrimmedString(raw)?.toLowerCase();
  if (!s) return undefined;
  if (['true', '1', 'yes', 'y', 'نعم', 'صح'].includes(s)) return true;
  if (['false', '0', 'no', 'n', 'لا', 'خطأ'].includes(s)) return false;
  return undefined;
}

function normalizeType(raw: unknown): { type: SupportedQuestionType; isTrueFalse: boolean } | null {
  const s = asTrimmedString(raw)?.toLowerCase();
  if (!s) return null;
  if (['true_false', 'truefalse', 'tf', 'صح وخطأ', 'صح/خطأ', 'صواب وخطأ'].includes(s)) {
    return { type: 'mcq', isTrueFalse: true };
  }
  if ((QUESTION_TYPES as readonly string[]).includes(s)) {
    return { type: s as SupportedQuestionType, isTrueFalse: false };
  }
  return null;
}

function buildTrueFalseChoices(correctRaw: unknown): Array<{ id: string; label: string; isCorrect: boolean }> {
  const s = asTrimmedString(correctRaw)?.toLowerCase() ?? '';
  const isTrue = ['true', 'صواب', 'صح', 'a', '1', 'yes', 'نعم'].includes(s);
  const isFalse = ['false', 'خطأ', 'خطا', 'b', '2', 'no', 'لا'].includes(s);
  if (!isTrue && !isFalse) {
    return [
      { id: 'a', label: 'صواب', isCorrect: false },
      { id: 'b', label: 'خطأ', isCorrect: false }
    ];
  }
  return [
    { id: 'a', label: 'صواب', isCorrect: isTrue },
    { id: 'b', label: 'خطأ', isCorrect: isFalse }
  ];
}

function parseChoicesFromFlatRow(
  map: Map<string, unknown>,
  correctRaw: unknown
): Array<{ id: string; label: string; isCorrect: boolean }> {
  const letters = ['a', 'b', 'c', 'd', 'e', 'f'];
  const rawChoices: Array<{ id: string; label: string }> = [];
  for (const ch of letters) {
    const label = asTrimmedString(pick(map, `choice${ch}`, `choice_${ch}`, ch, `option${ch}`));
    if (label) rawChoices.push({ id: ch, label });
  }
  if (rawChoices.length === 0) return [];

  const tokens =
    correctRaw !== undefined && correctRaw !== null
      ? String(correctRaw)
          .split(/[,،;|]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  return rawChoices.map((c, idx) => {
    const numStr = String(idx + 1);
    const isCorrect = tokens.some((tok) => {
      const lower = tok.toLowerCase();
      return lower === c.id || lower === numStr || tok === c.label;
    });
    return { id: c.id, label: c.label, isCorrect };
  });
}

function normalizeChoicesArray(
  rawChoices: unknown
): Array<{ id: string; label: string; isCorrect?: boolean }> {
  if (!Array.isArray(rawChoices)) return [];
  const out: Array<{ id: string; label: string; isCorrect?: boolean }> = [];
  rawChoices.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const rec = item as Record<string, unknown>;
    const label = asTrimmedString(rec.label ?? rec.text ?? rec.value);
    if (!label) return;
    const id = asTrimmedString(rec.id) ?? String.fromCharCode(97 + (idx % 26)) + (idx >= 26 ? idx : '');
    const choice: { id: string; label: string; isCorrect?: boolean } = { id, label };
    if (typeof rec.isCorrect === 'boolean') choice.isCorrect = rec.isCorrect;
    else if (rec.isCorrect !== undefined) {
      const parsed = parseBool(rec.isCorrect);
      if (parsed !== undefined) choice.isCorrect = parsed;
    }
    out.push(choice);
  });
  return out;
}

function parseMatchingPairs(
  rawPairs: unknown,
  answerRaw: unknown
): Array<{ id: string; left: string; right: string }> {
  if (Array.isArray(rawPairs)) {
    const out: Array<{ id: string; left: string; right: string }> = [];
    rawPairs.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const rec = item as Record<string, unknown>;
      const left = asTrimmedString(rec.left);
      const right = asTrimmedString(rec.right);
      if (!left || !right) return;
      out.push({ id: asTrimmedString(rec.id) ?? `p${idx + 1}`, left, right });
    });
    return out;
  }

  const ansStr = asTrimmedString(answerRaw);
  if (!ansStr) return [];
  return ansStr
    .split(/[;\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, idx) => {
      const eq = entry.indexOf('=');
      if (eq < 0) return null;
      const left = entry.slice(0, eq).trim();
      const right = entry.slice(eq + 1).trim();
      if (!left || !right) return null;
      return { id: `p${idx + 1}`, left, right };
    })
    .filter((p): p is { id: string; left: string; right: string } => p !== null);
}

function parseTags(rawTags: unknown): string[] {
  if (Array.isArray(rawTags)) {
    return rawTags.map((t) => String(t).trim()).filter(Boolean);
  }
  const s = asTrimmedString(rawTags);
  if (!s) return [];
  if (s.startsWith('[')) {
    const parsed = parseJsonString<unknown>(s);
    if (Array.isArray(parsed)) return parsed.map((t) => String(t).trim()).filter(Boolean);
  }
  return s
    .split(/[,،;|]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function normalizeAndValidateQuestionInput(
  raw: Record<string, unknown>,
  defaults: ImportDefaults = {},
  rowNumber = 1
):
  | { ok: true; data: NormalizedQuestionBankRecord }
  | { ok: false; errors: ImportRowError[] } {
  const errors: ImportRowError[] = [];
  const map = buildLookup(raw);

  // Merge nested payloadJson object if supplied
  const embeddedPayloadRaw = pick(map, 'payloadJson', 'payload');
  const embeddedPayload = parseJsonString<Record<string, unknown>>(embeddedPayloadRaw) ?? {};
  const combinedPayload: Record<string, unknown> = { ...embeddedPayload };

  const stage = normalizeStage(pick(map, 'stage', 'المرحلة')) ?? defaults.stage;
  if (!stage) {
    errors.push({
      row: rowNumber,
      field: 'stage',
      message: 'المرحلة مطلوبة (primary / prep / secondary أو ابتدائي / إعدادي / ثانوي)'
    });
  }

  const grade = asTrimmedString(pick(map, 'grade', 'الصف')) ?? defaults.grade;
  if (!grade) {
    errors.push({ row: rowNumber, field: 'grade', message: 'الصف الدراسي مطلوب' });
  }

  const stem = asTrimmedString(pick(map, 'stem', 'question', 'السؤال', 'نص السؤال'));
  if (!stem || stem.length < 2) {
    errors.push({ row: rowNumber, field: 'stem', message: 'نص السؤال مطلوب (حرفان على الأقل)' });
  }

  const typeInfo = normalizeType(pick(map, 'type', 'نوع السؤال') ?? 'mcq');
  if (!typeInfo) {
    errors.push({
      row: rowNumber,
      field: 'type',
      message: `نوع السؤال غير مدعوم. الأنواع المتاحة: ${QUESTION_TYPES.join(', ')}`
    });
  }

  const difficultyRaw = pick(map, 'difficulty', 'الصعوبة');
  const difficulty = difficultyRaw !== undefined
    ? normalizeDifficulty(difficultyRaw)
    : (defaults.difficulty ?? 'medium');
  if (!difficulty) {
    errors.push({ row: rowNumber, field: 'difficulty', message: 'مستوى الصعوبة غير صالح (easy/medium/hard)' });
  }

  const statusRaw = pick(map, 'status', 'الحالة');
  const status = statusRaw !== undefined
    ? normalizeStatus(statusRaw)
    : (defaults.status ?? 'published');
  if (!status) {
    errors.push({ row: rowNumber, field: 'status', message: 'الحالة غير صالحة (draft/published/archived)' });
  }

  const pointsRaw = pick(map, 'points', 'الدرجة', 'score');
  let points = 1;
  if (pointsRaw !== undefined) {
    const n = Number(pointsRaw);
    if (!Number.isFinite(n) || n < 1 || n > 100) {
      errors.push({ row: rowNumber, field: 'points', message: 'الدرجة يجب أن تكون رقماً بين 1 و 100' });
    } else {
      points = Math.round(n);
    }
  }

  const termRaw = pick(map, 'term', 'الترم');
  let term: number | null = defaults.term ?? null;
  if (termRaw !== undefined) {
    const t = Number(termRaw);
    if (t !== 1 && t !== 2) {
      errors.push({ row: rowNumber, field: 'term', message: 'الترم يجب أن يكون 1 أو 2' });
    } else {
      term = t;
    }
  }

  const subjectId = asTrimmedString(pick(map, 'subjectId', 'subject', 'المادة')) ?? defaults.subjectId ?? null;
  const chapterId = asTrimmedString(pick(map, 'chapterId', 'chapter', 'unitId', 'الوحدة')) ?? defaults.chapterId ?? null;
  const lessonId = asTrimmedString(pick(map, 'lessonId', 'lesson', 'الدرس')) ?? defaults.lessonId ?? null;
  const secondaryTrack = asTrimmedString(pick(map, 'secondaryTrack', 'track', 'المسار')) ?? defaults.secondaryTrack ?? null;
  const explanation = asTrimmedString(pick(map, 'explanation', 'الشرح')) ?? '';
  const learningOutcome = asTrimmedString(pick(map, 'learningOutcome', 'ناتج التعلم')) ?? null;
  const sourceTag = asTrimmedString(pick(map, 'sourceTag', 'source', 'المصدر')) ?? defaults.sourceTag ?? null;
  const freeRaw = pick(map, 'isFreePreview', 'freePreview', 'free', 'مجاني');
  const isFreePreview = freeRaw !== undefined ? (parseBool(freeRaw) ?? false) : (defaults.isFreePreview ?? false);
  const tags = parseTags(pick(map, 'tags', 'الوسوم'));

  const correctRaw = pick(map, 'correct', 'correctAnswer', 'الإجابة الصحيحة');
  const answerRaw = pick(map, 'answer', 'الإجابة') ?? combinedPayload.answer;
  const unitRaw = asTrimmedString(pick(map, 'unit', 'الوحدة القياسية') ?? combinedPayload.unit);

  const qType = typeInfo?.type ?? 'mcq';

  // Type-specific payload assembly and validation
  if (typeInfo?.isTrueFalse) {
    const choices = buildTrueFalseChoices(correctRaw ?? answerRaw);
    if (choices.filter((c) => c.isCorrect).length !== 1) {
      errors.push({
        row: rowNumber,
        field: 'correct',
        message: 'سؤال صح وخطأ يتطلب تحديد الإجابة الصحيحة (true/صواب أو false/خطأ)'
      });
    }
    combinedPayload.choices = choices;
  } else if (qType === 'mcq' || qType === 'mrq' || qType === 'gap' || qType === 'ordering' || qType === 'opinion') {
    const jsonChoicesRaw = parseJsonString<unknown>(pick(map, 'choicesJson', 'choices') ?? combinedPayload.choices);
    let choices = normalizeChoicesArray(jsonChoicesRaw);
    if (choices.length === 0) {
      choices = parseChoicesFromFlatRow(map, correctRaw);
    }

    if (qType === 'gap') {
      if (!stem || !stem.includes('@BLANK')) {
        errors.push({ row: rowNumber, field: 'stem', message: 'سؤال الفراغات (gap) يجب أن يحتوي على @BLANK' });
      }
      if (choices.length < 1 || choices.filter((c) => c.isCorrect === true).length < 1) {
        errors.push({ row: rowNumber, field: 'choices', message: 'سؤال الفراغات يتطلب اختياراً صحيحاً واحداً على الأقل' });
      }
    } else if (choices.length < 2) {
      errors.push({ row: rowNumber, field: 'choices', message: 'يجب توفير اختيارين على الأقل' });
    } else if (qType === 'mcq') {
      const correctCount = choices.filter((c) => c.isCorrect === true).length;
      if (correctCount !== 1) {
        errors.push({ row: rowNumber, field: 'correct', message: 'سؤال الاختيار من متعدد (mcq) يتطلب إجابة صحيحة واحدة فقط' });
      }
    } else if (qType === 'mrq') {
      const correctCount = choices.filter((c) => c.isCorrect === true).length;
      if (correctCount < 1) {
        errors.push({ row: rowNumber, field: 'correct', message: 'سؤال متعدد الإجابات (mrq) يتطلب إجابة صحيحة واحدة على الأقل' });
      }
    }

    combinedPayload.choices = choices;
  } else if (qType === 'string' || qType === 'input' || qType === 'frq' || qType === 'counting') {
    const answer = asTrimmedString(answerRaw ?? correctRaw);
    if (!answer) {
      errors.push({ row: rowNumber, field: 'answer', message: 'الإجابة النموذجية مطلوبة لهذا النوع من الأسئلة' });
    } else {
      combinedPayload.answer = answer;
    }
    if (unitRaw) combinedPayload.unit = unitRaw;
  } else if (qType === 'matching') {
    const rawPairs = parseJsonString<unknown>(pick(map, 'pairsJson', 'pairs') ?? combinedPayload.pairs);
    const pairs = parseMatchingPairs(rawPairs, answerRaw ?? correctRaw);
    if (pairs.length < 2) {
      errors.push({
        row: rowNumber,
        field: 'pairs',
        message: 'سؤال التوصيل (matching) يتطلب زوجين على الأقل (pairsJson أو left=right;left2=right2)'
      });
    } else {
      combinedPayload.pairs = pairs;
    }
  } else if (qType === 'puzzle') {
    const pieces = parseJsonString<unknown>(pick(map, 'pieces') ?? combinedPayload.pieces);
    const solution = parseJsonString<unknown>(pick(map, 'solution') ?? combinedPayload.solution);
    const completeImage = asTrimmedString(pick(map, 'completeImage') ?? combinedPayload.completeImage);
    if (!Array.isArray(pieces) || pieces.length === 0 || !Array.isArray(solution) || solution.length === 0 || !completeImage) {
      errors.push({
        row: rowNumber,
        field: 'payloadJson',
        message: 'سؤال البازل (puzzle) يتطلب pieces و solution و completeImage داخل payloadJson'
      });
    } else {
      combinedPayload.pieces = pieces;
      combinedPayload.solution = solution;
      combinedPayload.completeImage = completeImage;
    }
  } else if (qType === 'gmrq') {
    const groups = parseJsonString<unknown>(pick(map, 'groups') ?? combinedPayload.groups);
    const validGroups =
      Array.isArray(groups) &&
      groups.length > 0 &&
      groups.every((g) => {
        if (!g || typeof g !== 'object' || Array.isArray(g)) return false;
        const gr = g as Record<string, unknown>;
        const name = asTrimmedString(gr.name);
        const ch = normalizeChoicesArray(gr.choices);
        return Boolean(name && ch.length > 0 && ch.filter((c) => c.isCorrect === true).length === 1);
      });
    if (!validGroups) {
      errors.push({
        row: rowNumber,
        field: 'payloadJson',
        message: 'سؤال gmrq يتطلب مصفوفة groups صالحة بكل مجموعة اسم واختيار صحيح واحد'
      });
    } else {
      combinedPayload.groups = groups;
    }
  } else if (qType === 'multipart') {
    const parts = parseJsonString<unknown>(pick(map, 'parts') ?? combinedPayload.parts);
    const statement = asTrimmedString(pick(map, 'statement') ?? combinedPayload.statement) ?? stem ?? '';
    if (!Array.isArray(parts) || parts.length === 0) {
      errors.push({
        row: rowNumber,
        field: 'payloadJson',
        message: 'السؤال المركّب (multipart) يتطلب مصفوفة parts غير فارغة داخل payloadJson'
      });
    } else {
      combinedPayload.statement = statement;
      combinedPayload.parts = parts;
    }
  }

  if (errors.length > 0 || !stage || !grade || !stem || !typeInfo || !difficulty || !status) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      stage,
      grade,
      secondaryTrack,
      term,
      subjectId,
      chapterId,
      lessonId,
      type: typeInfo.type,
      difficulty,
      points,
      stem,
      payloadJson: combinedPayload,
      explanation,
      learningOutcome,
      tagsJson: JSON.stringify(tags),
      isFreePreview,
      status,
      sourceTag
    }
  };
}

export const TEMPLATE_HEADERS = [
  'stage',
  'grade',
  'term',
  'subjectId',
  'chapterId',
  'lessonId',
  'type',
  'difficulty',
  'points',
  'stem',
  'choiceA',
  'choiceB',
  'choiceC',
  'choiceD',
  'correct',
  'answer',
  'unit',
  'explanation',
  'tags',
  'isFreePreview',
  'status',
  'sourceTag'
];

export const TEMPLATE_SAMPLE_ROWS: string[][] = [
  [
    'secondary',
    'الصف الثالث الثانوي',
    '1',
    '',
    '',
    '',
    'mcq',
    'easy',
    '1',
    'ما وحدة قياس المقاومة الكهربائية؟',
    'الأمبير',
    'الأوم',
    'الفولت',
    'الواط',
    'B',
    '',
    '',
    'المقاومة الكهربائية تُقاس بالأوم وفق قانون أوم.',
    'فيزياء,كهرباء',
    'true',
    'published',
    'template_v1'
  ],
  [
    'secondary',
    'الصف الثالث الثانوي',
    '1',
    '',
    '',
    '',
    'mrq',
    'medium',
    '2',
    'اختر الكميات الفيزيائية المتجهة:',
    'القوة',
    'السرعة المتجهة',
    'الكتلة',
    'الزمن',
    'A,B',
    '',
    '',
    'القوة والسرعة المتجهة لهما مقدار واتجاه.',
    'فيزياء,متجهات',
    'false',
    'draft',
    'template_v1'
  ],
  [
    'primary',
    'الصف الرابع الابتدائي',
    '1',
    '',
    '',
    '',
    'string',
    'easy',
    '1',
    'ما هي عاصمة مصر؟',
    '',
    '',
    '',
    '',
    '',
    'القاهرة',
    '',
    'القاهرة هي عاصمة جمهورية مصر العربية.',
    'دراسات,مصر',
    'true',
    'published',
    'template_v1'
  ]
];

export const TEMPLATE_JSON_SAMPLE = [
  {
    stage: 'secondary',
    grade: 'الصف الثالث الثانوي',
    term: 1,
    type: 'mcq',
    difficulty: 'easy',
    points: 1,
    stem: 'ما وحدة قياس المقاومة الكهربائية؟',
    choices: [
      { id: 'a', label: 'الأمبير', isCorrect: false },
      { id: 'b', label: 'الأوم', isCorrect: true },
      { id: 'c', label: 'الفولت', isCorrect: false },
      { id: 'd', label: 'الواط', isCorrect: false }
    ],
    explanation: 'المقاومة الكهربائية تُقاس بالأوم وفق قانون أوم.',
    tags: ['فيزياء', 'كهرباء'],
    isFreePreview: true,
    status: 'published',
    sourceTag: 'template_v1'
  },
  {
    stage: 'secondary',
    grade: 'الصف الثالث الثانوي',
    term: 1,
    type: 'mrq',
    difficulty: 'medium',
    points: 2,
    stem: 'اختر الكميات الفيزيائية المتجهة:',
    choices: [
      { id: 'a', label: 'القوة', isCorrect: true },
      { id: 'b', label: 'السرعة المتجهة', isCorrect: true },
      { id: 'c', label: 'الكتلة', isCorrect: false },
      { id: 'd', label: 'الزمن', isCorrect: false }
    ],
    explanation: 'القوة والسرعة المتجهة لهما مقدار واتجاه.',
    tags: ['فيزياء', 'متجهات'],
    isFreePreview: false,
    status: 'draft',
    sourceTag: 'template_v1'
  },
  {
    stage: 'primary',
    grade: 'الصف الرابع الابتدائي',
    term: 1,
    type: 'string',
    difficulty: 'easy',
    points: 1,
    stem: 'ما هي عاصمة مصر؟',
    answer: 'القاهرة',
    explanation: 'القاهرة هي عاصمة جمهورية مصر العربية.',
    tags: ['دراسات', 'مصر'],
    isFreePreview: true,
    status: 'published',
    sourceTag: 'template_v1'
  }
];
