# Question Projection — مرجع أشكال وأنماط JSON

> مرجع موحّد لأنماط الأسئلة في **Nagwa Questions Authoring Tool**  
> (`/Users/user/Downloads/nagwa-questions-authoring-tool`)  
> ومقارنتها مع **EduNor** (`data/question-bank/`).

> **مرافق:** [`question-projection-data.md`](question-projection-data.md) — المواد، الصفوف، `subject_id`، AI templates، والبيانات اللي هتدخلها بإيدك في التول.

---

## المحتويات

1. [نظرة عامة](#1-نظرة-عامة)
2. [أنواع الأسئلة المدعومة (13 نوع)](#2-أنواع-الأسئلة-المدعومة-13-نوع)
3. [نمط الإدخال — Tagged Text](#3-نمط-الإدخال--tagged-text)
4. [JSON المُصدَّر — الهيكل العام (Nagwa Schema)](#4-json-المصدّر--الهيكل-العام-nagwa-schema)
5. [أشكال JSON لكل نوع سؤال](#5-أشكال-json-لكل-نوع-سؤال)
6. [Multipart — سؤال متعدد الأجزاء](#6-multipart--سؤال-متعدد-الأجزاء)
7. [هيكل ZIP عند التصدير](#7-هيكل-zip-عند-التصدير)
8. [ملفات JSON أخرى في المشروع](#8-ملفات-json-أخرى-في-المشروع)
9. [مقارنة Nagwa ↔ EduNor](#9-مقارنة-nagwa--edunor)
10. [مراجع وعينات](#10-مراجع-وعينات)

---

## 1. نظرة عامة

المشروع يعمل بطبقتين:

| الطبقة | الوصف | الاستخدام |
|--------|--------|-----------|
| **Tagged Text** | نص بوسوم (`@STEM`, `@CHOICES`…) | الإدخال في المحرّر |
| **Nagwa JSON** | JSON كامل بـ metadata + HTML | التصدير، QMS، الرفع |

**مسار التحويل:**

```
Tagged Text  →  Parser  →  QuestionTransformer  →  Nagwa JSON  →  ZIP
```

**الكود المرجعي:**

- أنواع الأسئلة: `src/core/config/AppConfig.js`
- التحويل إلى JSON: `src/core/transformers/QuestionTransformer.js`
- التصدير: `src/core/io/JSONExporter.js`
- هياكل الإدخال: `question_structures.md`, `data/sample-all-types.md`

---

## 2. أنواع الأسئلة المدعومة (13 نوع)

| # | `type` | الاسم | إجابة صحيحة؟ |
|---|--------|-------|--------------|
| 1 | `mcq` | اختيار من متعدد | واحدة |
| 2 | `mrq` | إجابات متعددة | أكثر من واحدة |
| 3 | `string` | إجابة نصية قصيرة | نعم + AI grading |
| 4 | `frq` | إجابة حرة / مقال | نعم + AI grading |
| 5 | `matching` | توصيل | نعم |
| 6 | `gap` | ملء فراغات | نعم |
| 7 | `ordering` | ترتيب | نعم |
| 8 | `input` | إدخال رقمي | نعم |
| 9 | `counting` | عدّ | نعم |
| 10 | `puzzle` | أحجية صور | نعم |
| 11 | `opinion` | استطلاع رأي | لا |
| 12 | `gmrq` | مجموعات اختيار | نعم (واحد من كل مجموعة) |
| 13 | `multipart` | متعدد الأجزاء | يعتمد على الأجزاء الفرعية |

---

## 3. نمط الإدخال — Tagged Text

### 3.1 التاجات الأساسية

| Tag | الوصف |
|-----|--------|
| `type: xxx` | نوع السؤال |
| `@STEM` | نص السؤال |
| `@CHOICES` | الخيارات (mcq, mrq, ordering, opinion) |
| `@ANSWER` | الإجابة (string, frq, input, counting) |
| `@GUIDELINES` | إرشادات التصحيح (string, frq) |
| `@MATCHING_PAIRS` | أزواج التوصيل (`يسار \| يمين`) |
| `@GAPS` | كلمات الفراغات (gap) |
| `@BLANK` | موضع الفراغ داخل `@STEM` |
| `@GROUP 1:` / `@GROUP 2:` | مجموعات GMRQ |
| `@PIECES` | قطع الأحجية |
| `@SOLUTION` | ترتيب حل الأحجية |
| `@COMPLETE_IMAGE` | الصورة الكاملة للأحجية |
| `@STATEMENT` | النص المشترك (multipart) |
| `@PART` | جزء فرعي (multipart) |
| `@EXPLANATION` | شرح الإجابة |
| `@HINT` | تلميح |
| `@ALTTEXT` | نص بديل لصورة |
| `@GRAPHIC_NOTE` | ملاحظة رسومية + رابط صورة |
| `---` | فاصل بين أسئلة |

### 3.2 رموز الإجابات

| الرمز | المعنى |
|-------|--------|
| `*` أو `✓` | إجابة صحيحة واحدة (MCQ) |
| `✓✓` | إجابات صحيحة متعددة (MRQ) |
| `-` | خيار خاطئ / بدون تصحيح (opinion) |
| `\|` | فاصل بين القيمة والوحدة (input, counting) |

### 3.3 ميتاداتا اختيارية (بداية السؤال)

```text
id: 123456789012
language: ar
```

> `question_id` في JSON لازم **12 رقم بالضبط**.

---

### 3.4 أمثلة الإدخال لكل نوع

#### MCQ
```text
type: mcq
@STEM
ما هي عاصمة مصر؟
@CHOICES
* القاهرة
- الإسكندرية
- الجيزة
- أسوان
```

#### MRQ
```text
type: mrq
@STEM
اختر المدن الساحلية:
@CHOICES
* الإسكندرية
- القاهرة
* مطروح
- الأقصر
```

#### String
```text
type: string
@STEM
ما اسم أطول نهر في العالم؟
@ANSWER
نهر النيل
@GUIDELINES
نهر النيل - 1 - إجابة صحيحة كاملة
النيل - 1 - إجابة مقبولة
```

#### FRQ
```text
type: frq
@STEM
اكتب مقالاً قصيراً عن أهمية القراءة.
@ANSWER
تعتبر القراءة غذاء العقل...
@GUIDELINES
ذكر الفائدة والأمثلة - 1 - إجابة مثالية
```

#### Matching
```text
type: matching
@STEM
صل كل دولة بعاصمتها:
@MATCHING_PAIRS
مصر | القاهرة
فرنسا | باريس
اليابان | طوكيو
```

#### Gap
```text
type: gap
@STEM
تعتبر @BLANK عاصمة مصر، بينما @BLANK عاصمة فرنسا.
@GAPS
* القاهرة
- الجيزة
* باريس
- لندن
```

#### Ordering
```text
type: ordering
@STEM
رتّب العناصر حسب الترتيب الزمني:
@CHOICES
- العنصر الأول
- العنصر الثاني
- العنصر الثالث
```

#### Input
```text
type: input
@STEM
احسب: 5 + 10
@ANSWER
15 | سم
```

#### Counting
```text
type: counting
@STEM
كم عدد المربعات في الشكل؟
@ANSWER
9 | مربع
```

#### Puzzle
```text
type: puzzle
@STEM
رتب القطع لتكوين الصورة:
@PIECES
قطعة 1: image_url_1.png
قطعة 2: image_url_2.png
@SOLUTION
2, 4, 1, 3
@COMPLETE_IMAGE
complete_image_url.png
```

#### Opinion
```text
type: opinion
@STEM
ما رأيك في صعوبة الدرس؟
@CHOICES
- سهل
- متوسط
- صعب
```

#### GMRQ
```text
type: gmrq
@STEM
في كل مجموعة، اختر الإجابة الصحيحة:
@GROUP 1: ما لون السماء؟
* أزرق
- أحمر
@GROUP 2: ما لون العشب؟
- أزرق
* أخضر
```

#### Multipart
```text
type: multipart
@STATEMENT
اقرأ النص التالي ثم أجب:
(النص الطويل...)

@PART
type: mcq
@STEM
السؤال الأول؟
@CHOICES
* صح
- خطأ

@PART
type: string
@STEM
السؤال الثاني؟
@ANSWER
الإجابة النموذجية
```

---

## 4. JSON المُصدَّر — الهيكل العام (Nagwa Schema)

### 4.1 الجذر (Root)

```json
{
  "question_id": "102103856456",
  "parent_id": "102103856456",
  "language_code": "en",
  "language": "English",
  "country_code": "eg",
  "country": "Egypt",
  "grade": "12",
  "grade_id": "616145068630",
  "subject": "Mathematics",
  "subject_id": "105108757595",
  "section_id": "123456789012",
  "source": "human",
  "number_of_parts": 1,
  "content": {
    "statement": "... HTML (فقط multipart)",
    "parts": []
  }
}
```

### 4.2 حقول الجذر

| الحقل | النوع | ملاحظات |
|-------|-------|---------|
| `question_id` | string | 12 رقم |
| `parent_id` | string | غالباً = question_id |
| `language_code` | string | `ar`, `en`, `fr`, `de` |
| `language` | string | `Arabic`, `English`… |
| `country_code` | string | `eg`, `sa`, `ae`… |
| `country` | string | `Egypt`, `Saudi Arabia`… |
| `grade` | string | `"1"` … `"12"` |
| `grade_id` | string | من API القسم |
| `subject` | string | اسم المادة |
| `subject_id` | string | من API القسم |
| `section_id` | string | معرف القسم |
| `source` | string | `human`, `ai`, `nagwa` |
| `number_of_parts` | number | عدد الأجزاء |
| `content.parts` | array | أجزاء السؤال |
| `content.statement` | string | HTML — فقط لو `number_of_parts > 1` |

### 4.3 حقول مشتركة في كل Part

| الحقل | النوع | ملاحظات |
|-------|-------|---------|
| `n` | number | رقم الجزء (1-based) |
| `type` | string | نوع السؤال |
| `stem` | string | HTML |
| `explanation` | string \| null | HTML — اختياري |

> **مهم:** `stem`, `choices[].value`, `explanation` = HTML وليس نصاً خاماً.

---

## 5. أشكال JSON لكل نوع سؤال

### 5.1 MCQ

```json
{
  "n": 1,
  "type": "mcq",
  "stem": "<p>...</p>",
  "choices": [
    {
      "label": "A",
      "value": "<p>...</p>",
      "is_correct": false
    },
    {
      "label": "B",
      "value": "<p>...</p>",
      "is_correct": true
    }
  ],
  "correct_answer": {
    "label": "B",
    "value": "<p>...</p>"
  },
  "explanation": "<p>...</p>"
}
```

**قواعد:**
- `label`: `A,B,C,D` (إنجليزي) أو `أ,ب,ج,د` (عربي)
- إجابة صحيحة **واحدة** فقط
- `correct_answer` = object (مش array)

---

### 5.2 MRQ

```json
{
  "n": 1,
  "type": "mrq",
  "stem": "<p>...</p>",
  "choices": [
    { "label": "A", "value": "<p>...</p>", "is_correct": true },
    { "label": "B", "value": "<p>...</p>", "is_correct": true },
    { "label": "C", "value": "<p>...</p>", "is_correct": false }
  ],
  "correct_answer": [
    { "label": "A", "value": "<p>...</p>" },
    { "label": "B", "value": "<p>...</p>" }
  ]
}
```

**قواعد:**
- `correct_answer` = **array** من objects
- أكثر من `is_correct: true` مسموح

---

### 5.3 Opinion

```json
{
  "n": 1,
  "type": "opinion",
  "stem": "<p>...</p>",
  "choices": [
    { "label": "A", "value": "<p>...</p>" },
    { "label": "B", "value": "<p>...</p>" }
  ]
}
```

**قواعد:**
- **بدون** `is_correct`
- **بدون** `correct_answer`

---

### 5.4 Ordering

```json
{
  "n": 1,
  "type": "ordering",
  "stem": "<p>...</p>",
  "direction": "vertical",
  "items": [
    {
      "value": "<p>العنصر</p>",
      "display_order": 1,
      "correct_order": 4
    }
  ],
  "correct_answer": [
    "<p>العنصر الأول</p>",
    "<p>العنصر الثاني</p>"
  ],
  "explanation": null
}
```

**قواعد:**
- `direction`: `"vertical"` | `"horizontal"`
- `display_order` ≠ `correct_order` (يُ shuffle عند التصدير)
- `correct_answer` = array of strings (HTML)

---

### 5.5 Input

```json
{
  "n": 1,
  "type": "input",
  "stem": "<p>...</p>",
  "correct_answer": {
    "value": 12,
    "unit": "cm²",
    "constraints": {
      "type": "decimal",
      "answer_format": {
        "number_format": "arabic",
        "contains_thousand_separator": true
      },
      "allow_leading_zeros": false,
      "allow_trailing_zeros": false,
      "sign": "canBeExplicitOrImplicit",
      "remove_leading_zeros_from_normalized_form": true,
      "remove_trailing_zeros_from_normalized_form": true,
      "add_single_leading_zero_to_normalized_form": false,
      "remove_trailing_decimal_point_from_normalized_form": true,
      "normalize_sign": "makeImplicit",
      "must_have_no_more_than_nsf": null,
      "must_have_at_least_nsf": null,
      "must_have_exactly_nsf": null,
      "must_have_at_least_ndp": null,
      "must_have_no_more_than_ndp": null,
      "must_have_exactly_ndp": null
    }
  }
}
```

**قواعد:**
- `constraints.type`: `"integer"` | `"decimal"`
- `number_format`: `"arabic"` (إنجليزي) | `"hindi"` (عربي)
- `unit` اختياري — `null` لو مفيش وحدة

---

### 5.6 Counting

```json
{
  "n": 1,
  "type": "counting",
  "stem": "<p>...</p>",
  "grid": {
    "rows": 2,
    "columns": 5
  },
  "correct_answer": 4,
  "explanation": "<p>...</p>"
}
```

**قواعد:**
- `grid` فيه `rows` و `columns` فقط (بدون `items`)
- `correct_answer` = **integer** مباشرة (مش object)

---

### 5.7 FRQ

```json
{
  "n": 1,
  "type": "frq",
  "stem": "<p>...</p>",
  "ai_template_id": "750162567617",
  "acceptable_answers": [
    "<p>الإجابة النموذجية</p>"
  ],
  "explanation": "<p>...</p>"
}
```

**قواعد:**
- `ai_template_id` حسب المادة (مثلاً التاريخ: `750162567617`)
- English / Connect Plus → template ثابت: `360195767417`
- Default: `290179474371`

---

### 5.8 String

```json
{
  "n": 1,
  "type": "string",
  "stem": "<p>...</p>",
  "ai_template_id": "593158513739",
  "acceptable_answers": ["Estuary"],
  "guidelines": [
    {
      "student_answer": "Estuary",
      "mark": 1,
      "comment": "إجابة صحيحة!"
    }
  ],
  "explanation": null
}
```

**قواعد:**
- Default `ai_template_id` في التصدير: `810101820742`
- `guidelines[].mark` = number

---

### 5.9 Gap

```json
{
  "n": 1,
  "type": "gap",
  "stem": "<p>...<span data-node-type=\"blank-line\" data-node-variation=\"gap\"> </span>...</p>",
  "gap_keys": [
    {
      "value": "cousins",
      "correct_order": 1,
      "display_order": 1
    },
    {
      "value": "aunts",
      "display_order": 5
    }
  ],
  "correct_answer": "<p>... النص بعد ملء الفراغات ...</p>",
  "explanation": null
}
```

**قواعد:**
- الفراغ في `stem`: `<span data-node-variation="gap">`
- `correct_order` موجود **فقط** للإجابات الصحيحة
- `correct_answer` = string (HTML) — النص كامل بعد ملء الفراغات

---

### 5.10 Matching

```json
{
  "n": 1,
  "type": "matching",
  "stem": "<p>...</p>",
  "items": {
    "A": [
      {
        "value": "<p>العمود A</p>",
        "label": "A1"
      }
    ],
    "B": [
      {
        "value": "<p>العمود B</p>",
        "label": "B1",
        "matches": "A1"
      }
    ]
  },
  "correct_answer": [
    {
      "A": "<p>العمود A</p>",
      "B": "<p>العمود B</p>"
    }
  ],
  "explanation": "<p>...</p>"
}
```

**قواعد:**
- `items.A` و `items.B` = arrays
- `items.B[].matches` = label العنصر المقابل في A
- `correct_answer` = array of `{A, B}` pairs

---

### 5.11 GMRQ

```json
{
  "n": 1,
  "type": "gmrq",
  "stem": "<p>...</p>",
  "items": {
    "A": [
      {
        "label": "A",
        "value": "<p>her</p>",
        "is_correct": true
      },
      {
        "label": "B",
        "value": "<p>be</p>",
        "is_correct": false
      }
    ],
    "B": [
      {
        "label": "X",
        "value": "<p>live</p>",
        "is_correct": false
      },
      {
        "label": "Z",
        "value": "<p>self</p>",
        "is_correct": true
      }
    ]
  },
  "correct_answer": {
    "A": "<p>her</p>",
    "B": "<p>self</p>"
  }
}
```

**قواعد:**
- Group A labels: `A,B,C,D` (en) أو `أ,ب,ج,د` (ar)
- Group B labels: `X,Y,Z,AA` (en) أو `س,ص,ض,ط` (ar)
- إجابة صحيحة **واحدة** من كل مجموعة
- `correct_answer` = object `{A, B}`

---

### 5.12 Puzzle

```json
{
  "n": 1,
  "type": "puzzle",
  "stem": "<p>...</p>",
  "rows": 3,
  "columns": 3,
  "pieces": [
    {
      "display_order": 1,
      "correct_order": 1,
      "src": "https://.../piece1.png",
      "alt": "Puzzle piece 1"
    }
  ],
  "correct_answer": {
    "src": "https://.../complete.svg",
    "alt": "Completed puzzle"
  }
}
```

**قواعد:**
- `pieces` = array with `display_order`, `correct_order`, `src`, `alt`
- `correct_answer` = الصورة الكاملة `{src, alt}`

---

## 6. Multipart — سؤال متعدد الأجزاء

```json
{
  "question_id": "123456789012",
  "parent_id": "123456789012",
  "number_of_parts": 2,
  "content": {
    "statement": "<p>القطعة المشتركة / النص الطويل...</p>",
    "parts": [
      {
        "n": 1,
        "type": "mcq",
        "stem": "<p>السؤال الأول</p>",
        "choices": [],
        "correct_answer": {}
      },
      {
        "n": 2,
        "type": "string",
        "stem": "<p>السؤال الثاني</p>",
        "acceptable_answers": ["..."],
        "ai_template_id": "593158513739"
      }
    ]
  }
}
```

**قواعد:**
- `content.statement` يظهر **فقط** لو `number_of_parts > 1`
- كل `@PART` يتبع نفس schema نوعه (mcq, string, frq…)
- `n` = 1, 2, 3… لكل جزء

---

## 7. هيكل ZIP عند التصدير

```
export.zip
└── {questionId}/
    ├── {questionId}.json
    ├── {questionId}.01.png
    ├── {questionId}.02.png
    ├── {questionId}.01.mp3
    └── ...
```

**قواعد:**
- كل سؤال في مجلد باسم `question_id`
- JSON: `{questionId}/{questionId}.json`
- الوسائط: `{questionId}.{##}.{ext}` — ترقيم منفصل لكل نوع (png, mp3)
- الصور الافتراضية (virtual): `@ALTTEXT` + `@GRAPHIC_NOTE` → `{questionId}.01.png`

---

## 8. ملفات JSON أخرى في المشروع

### 8.1 بيانات مرجعية

| الملف | الشكل | الغرض |
|-------|-------|--------|
| `data/grades.json` | `{ "grades": [{ "grade", "grade_id" }] }` | ربط الصفوف |
| `data/subject_ids.json` | object | معرفات المواد |
| `assets/data/templates.json` | `{ "المادة": "template_id" }` | AI templates حسب المادة |
| `assets/data/subjects.json` | array | قائمة المواد |
| `assets/data/sources.json` | array | مصادر الأسئلة |
| `assets/data/tags.json` | `{ tags[], templates[] }` | شرح التاجات |

### 8.2 AI / Prompts

| الملف | الغرض |
|-------|--------|
| `data/auto-tagging-prompts.json` | prompts للوسم التلقائي |
| `data/prompts/question_templates.json` | قوالب توليد الأسئلة |
| `data/prompts/generation_prompt.txt` | prompt نصي |

### 8.3 واجهة المستخدم

| الملف | الغرض |
|-------|--------|
| `src/locales/ar.json` | ترجمة عربي |
| `src/locales/en.json` | ترجمة إنجليزي |
| `src/locales/fr.json` | ترجمة فرنسي |

### 8.4 اختبارات

| الملف | الغرض |
|-------|--------|
| `cypress/fixtures/test-questions.json` | أسئلة tagged text للـ E2E |
| `tests/output/bug_repro_output.json` | مخرجات HTML processing |

---

## 9. مقارنة Nagwa ↔ EduNor

### 9.1 أين تُخزَّن الأسئلة

| | Nagwa Tool | EduNor |
|---|-----------|--------|
| **المصدر** | تصدير ZIP / JSON | `data/question-bank/{id}/{id}.json` |
| **معرف السؤال** | 12 رقم | string عشوائي (مثل `h6BUdTq8mlZF`) |
| **Metadata** | كامل (grade, subject, section…) | minimal (`id`, `type`, `stem`…) |
| **HTML** | نعم — stem/choices HTML | نعم جزئياً — نص + choices بسيطة |
| **API** | QMS / S3 | `GET /api/v1/questions-bank` |

### 9.2 شكل EduNor (مبسّط)

```json
{
  "id": "h6BUdTq8mlZF",
  "type": "mcq",
  "stem": "ما هي عاصمة مصر؟",
  "explanation": "القاهرة هي عاصمة مصر.",
  "points": 1,
  "choices": [
    { "id": "bbVTr0O4wLMc", "label": "القاهرة", "isCorrect": true },
    { "id": "MIg9JdOhq3Ws", "label": "الإسكندرية", "isCorrect": false }
  ]
}
```

### 9.3 Mapping سريع

| Nagwa | EduNor |
|-------|--------|
| `question_id` | `id` |
| `content.parts[0].type` | `type` |
| `content.parts[0].stem` (HTML) | `stem` (plain/HTML) |
| `choices[].is_correct` | `choices[].isCorrect` |
| `choices[].value` (HTML) | `choices[].label` (text) |
| `correct_answer` | مش موجود — يُستنتج من `isCorrect` |
| `explanation` | `explanation` |
| Root metadata | غير موجود في bank |

### 9.4 تدفق EduNor

```
data/question-bank/*.json
    → generate-questions-index
    → app/src/fixtures/demo-catalog/questions/index.ts
    → mergeQuizQuestionBank (API)
    → واجهة الطالب
```

---

## 10. مراجع وعينات

### Nagwa Tool

- `question_structures.md` — هياكل الإدخال
- `data/sample-all-types.md` — أمثلة tagged text لكل الأنواع
- `data/sample-bilingual-questions.md` — أمثلة ثنائية اللغة
- `src/core/transformers/QuestionTransformer.js` — منطق التحويل
- `tests/integration/json-structure-validation.test.js` — اختبارات الهيكل

### EduNor — عينات JSON كاملة (Nagwa schema)

```
skill/question_samples/
  1-mcq.json
  2-mrq.json
  3-opinion.json
  4-ordering.json
  5-input.json
  6-counting.json
  7-frq.json
  8-gap.json
  9-string.json
  10-puzzle.json
  11-matching.json
  12-gmrq.json
```

### EduNor — بنك الأسئلة الفعلي

```
data/question-bank/
  h6BUdTq8mlZF/h6BUdTq8mlZF.json
  ...
data/question-bank/README.md
```

---

*آخر تحديث: مايو 2026*
