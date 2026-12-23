import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { appendLearnerExportCsv } from '../lib/learnersCsv.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edunor-csv-'));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it('writes learners to the private folder and neutralises spreadsheet formulas', () => {
  appendLearnerExportCsv(dir, {
    id: 'u1',
    email: 'a@test.local',
    name: '=HYPERLINK("http://x")',
    phone: '+201000000000',
    createdAt: new Date(0)
  } as User);
  expect(fs.readdirSync(dir)).toEqual(['private']);
  const text = fs.readFileSync(path.join(dir, 'private', 'learners_export.csv'), 'utf8');
  expect(text).toContain(`"'=HYPERLINK(""http://x"")"`);
  expect(text).toContain(',+201000000000,');
});
