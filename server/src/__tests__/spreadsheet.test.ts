import { describe, expect, it } from 'vitest';
import {
  buildCsvText,
  buildXlsxBuffer,
  parseCsvText,
  parseXlsxBuffer
} from '../lib/spreadsheet.js';

describe('spreadsheet engine (CSV & XLSX)', () => {
  it('parses RFC-4180 CSV with BOM, Arabic text, quotes, commas, and newlines', () => {
    const csv =
      '\uFEFFstem,choiceA,choiceB,correct,explanation\r\n' +
      '"ما قيمة ""x"" إذا كان 2x = 6, و x > 0؟",2,3,B,"الحل:\nاقسم على 2"\r\n' +
      'سؤال بسيط,صح,خطأ,A,شرح عربي\r\n';

    const rows = parseCsvText(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      stem: 'ما قيمة "x" إذا كان 2x = 6, و x > 0؟',
      choiceA: '2',
      choiceB: '3',
      correct: 'B',
      explanation: 'الحل:\nاقسم على 2'
    });
    expect(rows[1]?.stem).toBe('سؤال بسيط');
  });

  it('auto-detects semicolon delimiter in CSV', () => {
    const csv = 'stem;type;answer\nما عاصمة مصر؟;string;القاهرة\n';
    const rows = parseCsvText(csv);
    expect(rows).toEqual([{ stem: 'ما عاصمة مصر؟', type: 'string', answer: 'القاهرة' }]);
  });

  it('builds CSV with UTF-8 BOM and proper escaping', () => {
    const out = buildCsvText(['stem', 'note'], [['سؤال, مهم', 'قال "أ"']]);
    expect(out.startsWith('\uFEFF')).toBe(true);
    const parsed = parseCsvText(out);
    expect(parsed).toEqual([{ stem: 'سؤال, مهم', note: 'قال "أ"' }]);
  });

  it('round-trips XLSX with Arabic text and XML special characters', () => {
    const headers = ['stage', 'grade', 'stem', 'explanation'];
    const data = [
      ['secondary', 'الصف الثالث الثانوي', 'إذا كان x < 5 & y > 2 فما معنى "A"?', "أحمد's شرح"],
      ['primary', 'الصف الرابع الابتدائي', 'ما هي عاصمة مصر؟', 'القاهرة']
    ];

    const buf = buildXlsxBuffer('الأسئلة', headers, data);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.readUInt32LE(0)).toBe(0x04034b50); // ZIP signature

    const rows = parseXlsxBuffer(buf);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      stage: 'secondary',
      grade: 'الصف الثالث الثانوي',
      stem: 'إذا كان x < 5 & y > 2 فما معنى "A"?',
      explanation: "أحمد's شرح"
    });
    expect(rows[1]).toEqual({
      stage: 'primary',
      grade: 'الصف الرابع الابتدائي',
      stem: 'ما هي عاصمة مصر؟',
      explanation: 'القاهرة'
    });
  });

  it('throws a clear Arabic error on invalid XLSX buffers', () => {
    expect(() => parseXlsxBuffer(Buffer.from('not a zip'))).toThrow();
  });
});
