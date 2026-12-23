/**
 * Deterministic sanitization of questions and quizzes before sending them to students.
 * Removes answer keys (`isCorrect`, `answer`, `solution`, `explanation`, `pairs[].right`)
 * and deterministically shuffles `ordering` choices and `matching` rightOptions.
 */

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string): () => number {
  let state = hashSeed(seedStr) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = createRng(seedStr);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function shuffleDifferentOrder<T>(items: T[], seedStr: string, sameFn: (a: T, b: T) => boolean): T[] {
  if (items.length <= 1) return [...items];
  const shuffled = deterministicShuffle(items, seedStr);
  const unchanged = shuffled.every((item, idx) => sameFn(item, items[idx]!));
  if (!unchanged) return shuffled;
  // Guarantee order differs from canonical order when length > 1
  const allEqual = items.every((item) => sameFn(item, items[0]!));
  if (allEqual) return shuffled;
  const rotated = [...shuffled.slice(1), shuffled[0]!];
  if (rotated.every((item, idx) => sameFn(item, items[idx]!))) {
    return [...items].reverse();
  }
  return rotated;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function stripChoiceCorrect(choice: unknown): unknown {
  if (!isPlainObject(choice)) return choice;
  const copy = { ...choice };
  delete copy.isCorrect;
  return copy;
}

export function sanitizeQuestionForStudent(
  q: Record<string, unknown>,
  opts?: { seed?: string }
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...q };
  delete copy.explanation;
  delete copy.correctOptionId;

  const qid = typeof copy.id === 'string' ? copy.id : '';
  const seedBase = opts?.seed ? `${opts.seed}:${qid}` : qid || 'edunor';
  const type = typeof copy.type === 'string' ? copy.type : '';

  switch (type) {
    case 'mcq':
    case 'mrq':
    case 'gap':
    case 'opinion': {
      if (Array.isArray(copy.choices)) {
        copy.choices = copy.choices.map(stripChoiceCorrect);
      }
      break;
    }

    case 'ordering': {
      if (Array.isArray(copy.choices)) {
        const cleaned = copy.choices.map(stripChoiceCorrect);
        copy.choices = shuffleDifferentOrder(
          cleaned,
          `${seedBase}:ordering`,
          (a, b) => {
            const aid = isPlainObject(a) ? a.id : a;
            const bid = isPlainObject(b) ? b.id : b;
            return aid === bid;
          }
        );
      }
      break;
    }

    case 'matching': {
      if (Array.isArray(copy.pairs)) {
        const rights: string[] = [];
        const seen = new Set<string>();
        const cleanedPairs: Record<string, unknown>[] = [];

        for (const rawPair of copy.pairs) {
          if (!isPlainObject(rawPair)) continue;
          const right = typeof rawPair.right === 'string' ? rawPair.right : '';
          if (right && !seen.has(right)) {
            seen.add(right);
            rights.push(right);
          }
          const pairCopy: Record<string, unknown> = { ...rawPair };
          delete pairCopy.right;
          cleanedPairs.push(pairCopy);
        }

        copy.pairs = cleanedPairs;
        copy.rightOptions = shuffleDifferentOrder(
          rights,
          `${seedBase}:matching`,
          (a, b) => a === b
        );
      }
      break;
    }

    case 'gmrq': {
      if (Array.isArray(copy.groups)) {
        copy.groups = copy.groups.map((rawGroup) => {
          if (!isPlainObject(rawGroup)) return rawGroup;
          const gCopy: Record<string, unknown> = { ...rawGroup };
          if (Array.isArray(gCopy.choices)) {
            gCopy.choices = gCopy.choices.map(stripChoiceCorrect);
          }
          return gCopy;
        });
      }
      break;
    }

    case 'string':
    case 'frq':
    case 'input':
    case 'counting': {
      delete copy.answer;
      break;
    }

    case 'puzzle': {
      delete copy.solution;
      break;
    }

    case 'multipart': {
      if (Array.isArray(copy.parts)) {
        copy.parts = copy.parts.map((rawPart) =>
          isPlainObject(rawPart) ? sanitizeQuestionForStudent(rawPart, opts) : rawPart
        );
      }
      break;
    }

    default:
      delete copy.answer;
      delete copy.solution;
      break;
  }

  return copy;
}

export function sanitizeQuizForStudent(
  quiz: Record<string, unknown>,
  opts?: { seed?: string }
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...quiz };
  if (Array.isArray(copy.questions)) {
    const qSeed = opts?.seed ?? (typeof copy.id === 'string' ? copy.id : undefined);
    copy.questions = copy.questions.map((rawQ) =>
      isPlainObject(rawQ) ? sanitizeQuestionForStudent(rawQ, { seed: qSeed }) : rawQ
    );
  }
  return copy;
}
