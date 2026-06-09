# Question Projection Data — المواد والبيانات اليدوية

> **مرافق لـ** [`question-projection.md`](question-projection.md)  
> مرجع لبناء واجهة **رفع الكتب → توليد أسئلة → تحويل لـ Nagwa JSON / EduNor bank**.

---

## المحتويات

1. [إيه اللي هتدخله بإيدك في التول؟](#1-إيه-اللي-هتدخله-بإيدك-في-التول)
2. [تدفق العمل المقترح](#2-تدفق-العمل-المقترح)
3. [الصفوف ومعرفاتها (grade_id)](#3-الصفوف-ومعرفاتها-grade_id)
4. [المواد حسب الصف (EduNor)](#4-المواد-حسب-الصف-edunor)
5. [subject_id لكل مادة × صف (Nagwa)](#5-subject_id-لكل-مادة--صف-nagwa)
6. [AI Templates حسب المادة](#6-ai-templates-حسب-المادة)
7. [قواعد خاصة بكل مادة / نوع سؤال](#7-قواعد-خاصة-بكل-مادة--نوع-سؤال)
8. [English FRQ Templates حسب المرحلة](#8-english-frq-templates-حسب-المرحلة)
9. [تنسيق الأرقام (Input) حسب المادة والصف](#9-تنسيق-الأرقام-input-حسب-المادة-والصف)
10. [ربط EduNor slugs بالأسماء](#10-ربط-edunor-slugs-بالأسماء)
11. [Checklist قبل التصدير](#11-checklist-قبل-التصدير)

---

## 1. إيه اللي هتدخله بإيدك في التول؟

### 1.1 بيانات الكتاب / الوحدة (مرة واحدة لكل رفع)

| الحقل | مطلوب؟ | مثال | ملاحظات |
|-------|--------|------|---------|
| **المرحلة** | ✅ | ابتدائي / إعدادي / ثانوي | يحدد الصفوف المتاحة |
| **الصف** | ✅ | `5` | من 1 إلى 12 |
| **المادة** | ✅ | `Mathematics` أو `الرياضيات` | حسب جدول الصف (§4) |
| **المسار** (ثانوي) | ⚠️ | علمي / أدبي / لغات | للصف 11 رياضيات فقط |
| **اللغة** | ✅ | `ar` / `en` | لغة **عرض** الأسئلة |
| **البلد** | ✅ | `eg` | افتراضي مصر |
| **section_id** | ✅ Nagwa | `123456789012` | 12 رقم — معرف الدرس/القسم |
| **translated_section_id** | ⚠️ | 12 رقم | لو السؤال عربي ومرتبط بقسم إنجليزي |
| **اسم الكتاب / الوحدة** | ✅ EduNor | «الوحدة 3: الكسور» | للتنظيم الداخلي |
| **ملف الكتاب** | ✅ | PDF / DOCX | المصدر للـ AI |

### 1.2 بيانات لكل سؤال (يمكن أتمتتها جزئياً)

| الحقل | يدوي؟ | AI؟ | ملاحظات |
|-------|-------|-----|---------|
| `question_id` | ⚠️ | ✅ | 12 رقم — Nagwa يولّده من API |
| `type` | ⚠️ | ✅ | mcq, mrq, gap… |
| `stem` | ❌ | ✅ | من محتوى الكتاب |
| `choices` / `answer` | ❌ | ✅ | حسب النوع |
| `explanation` | ⚠️ | ✅ | اختياري لكن مُستحسن |
| `points` | ✅ | — | EduNor: افتراضي `1` |
| `ai_template_id` | ⚠️ | — | **string/frq** — يُشتق من المادة (§6) |
| `@GUIDELINES` | ⚠️ | ✅ | string/frq — للتصحيح الذكي |
| صور / صوت | ⚠️ | — | رفع يدوي أو استخراج من PDF |

### 1.3 اللي **مش** محتاج تدخله يدوي (يُشتق تلقائياً)

| الحقل | منين |
|-------|------|
| `grade_id` | جدول §3 |
| `subject_id` | جدول §5 (صف + مادة) |
| `language_code` / `language` | من `lang` |
| `country_code` / `country` | من `country` |
| `number_of_parts` | عدد `@PART` |
| `content.statement` | `@STATEMENT` في multipart |
| HTML في stem | التحويل من نص/LaTeX |
| `constraints` في input | من قيمة الإجابة + المادة + الصف |

### 1.4 Nagwa vs EduNor — إيه اللي محتاجه فعلاً؟

| | Nagwa JSON كامل | EduNor bank |
|---|----------------|-------------|
| section_id | ✅ | ❌ |
| grade_id / subject_id | ✅ | ❌ |
| ai_template_id | string/frq | ❌ (حالياً) |
| id | 12 رقم | string قصير |
| type + stem + choices | ✅ | ✅ |
| HTML | ✅ | اختياري |

---

## 2. تدفق العمل المقترح

```
┌─────────────────────────────────────────────────────────────┐
│  المستخدم يدخل يدوياً:                                       │
│  • الصف + المادة + اللغة + section_id + ملف الكتاب           │
└──────────────────────────┬──────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  AI يقرأ الكتاب ويولّد:                                      │
│  • tagged text أو JSON مبدئي لكل سؤال                        │
│  • نوع السؤال + stem + إجابات + شرح                          │
└──────────────────────────┬──────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  التول يكمّل تلقائياً:                                       │
│  • question_id (12 رقم)                                      │
│  • grade_id + subject_id                                     │
│  • ai_template_id (string/frq)                               │
│  • HTML + constraints                                        │
└──────────────────────────┬──────────────────────────────────┘
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  المخرجات:                                                   │
│  A) Nagwa JSON / ZIP  →  QMS / Nagwa                         │
│  B) EduNor bank JSON  →  data/question-bank/{id}/{id}.json  │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. الصفوف ومعرفاتها (grade_id)

| الصف | grade_id (Nagwa) | المرحلة |
|------|------------------|---------|
| 1 | `653130720580` | ابتدائي |
| 2 | `206134038329` | ابتدائي |
| 3 | `923158968214` | ابتدائي |
| 4 | `415124760217` | ابتدائي |
| 5 | `675125694625` | ابتدائي |
| 6 | `920193465614` | ابتدائي |
| 7 | `464173946403` | إعدادي |
| 8 | `195136132631` | إعدادي |
| 9 | `424170340194` | إعدادي |
| 10 | `934185068749` | ثانوي |
| 11 | `898134813215` | ثانوي |
| 12 | `979180725863` | ثانوي |

---

## 4. المواد حسب الصف (EduNor)

> المرجع: `skill/edunor_subjects_grades.md`

### ابتدائي (1–6)

| الصف | المواد |
|------|--------|
| **1** | اللغة العربية · English · Connect Plus · Mathematics · Discover |
| **2** | اللغة العربية · English · Connect Plus · Mathematics · Discover |
| **3** | اللغة العربية · English · Connect Plus · Mathematics · Discover |
| **4** | اللغة العربية · English · Connect Plus · Mathematics · Science · ICT · الدراسات الاجتماعية |
| **5** | اللغة العربية · English · Connect Plus · Mathematics · Science · ICT · الدراسات الاجتماعية |
| **6** | اللغة العربية · English · Connect Plus · Mathematics · Science · ICT · الدراسات الاجتماعية |

### إعدادي (7–9)

| الصف | المواد |
|------|--------|
| **7** | اللغة العربية · English · Français · Mathematics · Science · الدراسات الاجتماعية |
| **8** | اللغة العربية · English · Mathematics · Science · الدراسات الاجتماعية |
| **9** | اللغة العربية · English · Mathematics · Science · الدراسات الاجتماعية |

### ثانوي (10–12)

| الصف | المواد |
|------|--------|
| **10** | اللغة العربية · English · Français · Deutsch · Italiano · Español · Mathematics · Integrated Science · التاريخ · الفلسفة والمنطق |
| **11** | اللغة العربية · English · Français · Deutsch · Italiano · Español · Mathematics • Arts · Mathematics • Scientific · Physics · Chemistry · Biology · التاريخ · علم النفس والاجتماع · الجغرافيا |
| **12** | اللغة العربية · English · Français · Deutsch · Italiano · Español · Mathematics · Statistics · Physics · Chemistry · Biology · التاريخ · الجغرافيا |

**إجمالي:** 23 مادة عبر 12 صف.

---

## 5. subject_id لكل مادة × صف (Nagwa)

> المصدر: `nagwa-questions-authoring-tool/data/subject_ids.json`  
> **ملاحظة:** `subject_id` يختلف حسب **الصف** — نفس المادة لها IDs مختلفة.

### الصف 1
| المادة | subject_id |
|--------|------------|
| English | `539123859275` |
| Mathematics | `564173215410` |
| Discover | `593179584374` |
| Connect Plus | `893158641575` |
| اللغة العربية | `930197465843` |

### الصف 2
| المادة | subject_id |
|--------|------------|
| Discover | `187140340698` |
| English | `396160694513` |
| Science | `730193592854` |
| Mathematics | `925163981935` |
| Connect Plus | `930134356386` |
| اللغة العربية | `360169763862` |

### الصف 3
| المادة | subject_id |
|--------|------------|
| Discover | `412126067593` |
| English | `306131319872` |
| Connect Plus | `894142051512` |
| Mathematics | `972191941014` |
| اللغة العربية | `703192192569` |

### الصف 4
| المادة | subject_id |
|--------|------------|
| ICT | `380184305784` |
| Connect Plus | `529163416345` |
| Science | `627125121927` |
| English | `256107870475` |
| Mathematics | `975147138958` |
| اللغة العربية | `258189794941` |
| الدراسات الاجتماعية | `412130387120` |

### الصف 5
| المادة | subject_id |
|--------|------------|
| ICT | `659167252305` |
| Connect Plus | `724127607284` |
| Science | `780142526214` |
| Mathematics | `872198392582` |
| English | `894154846071` |
| اللغة العربية | `506150247803` |
| الدراسات الاجتماعية | `890162730315` |

### الصف 6
| المادة | subject_id |
|--------|------------|
| Connect Plus | `348152686748` |
| English | `653149078940` |
| ICT | `584121671563` |
| Mathematics | `673181575120` |
| Science | `713127278734` |
| الدراسات الاجتماعية | `276140198959` |
| اللغة العربية | `725127852813` |

### الصف 7
| المادة | subject_id |
|--------|------------|
| English | `302174605839` |
| Science | `468101098572` |
| Mathematics | `753147123653` |
| ICT | `845153898378` |
| الدراسات الاجتماعية | `384162782854` |
| اللغة العربية | `565139169016` |

### الصف 8
| المادة | subject_id |
|--------|------------|
| Science | `325198354748` |
| English | `603128185835` |
| ICT | `708151485254` |
| Mathematics | `793174170262` |
| الدراسات الاجتماعية | `642153910768` |
| اللغة العربية | `820164219813` |

### الصف 9
| المادة | subject_id |
|--------|------------|
| ICT | `145193972838` |
| Mathematics | `727152838590` |
| English | `825137459141` |
| Science | `876134249108` |
| اللغة العربية | `342135402914` |
| الدراسات الاجتماعية | `583134015278` |

### الصف 10
| المادة | subject_id |
|--------|------------|
| Physics | `185109607059` |
| Mathematics | `192171598570` |
| English | `195154365174` |
| Integrated Science | `326198093527` |
| Chemistry | `414127051393` |
| ICT | `610160720802` |
| Biology | `708105312475` |
| اللغة العربية | `163192360298` |
| التاريخ | `504165103572` |
| الفلسفة والمنطق | `679104980970` |
| الجغرافيا | `687123780604` |

### الصف 11
| المادة | subject_id |
|--------|------------|
| General Mathematics | `136139456804` |
| Chemistry | `142167874237` |
| ICT | `232138082042` |
| English | `364128042486` |
| Mathematics Applications | `374168476208` |
| Pure Mathematics | `393160250210` |
| Mathematics | `453157847105` |
| Physics | `767157153518` |
| Biology | `976141230194` |
| اللغة العربية | `315137641218` |
| الفلسفة والمنطق | `352108421045` |
| الجغرافيا | `370124863247` |
| علم النفس والاجتماع | `695181614070` |
| التاريخ | `836156456560` |

### الصف 12
| المادة | subject_id |
|--------|------------|
| English | `109170870184` |
| Français | `274158579512` |
| Mathematics | `284165165462` |
| Chemistry | `709159438508` |
| ICT | `753181749374` |
| Physics | `816170836074` |
| Biology | `849148325328` |
| Statistics | `982180812829` |
| اللغة العربية | `468191903012` |
| علم النفس والاجتماع | `708128621602` |
| التاريخ | `723106132450` |
| الجغرافيا | `843109254614` |
| الفلسفة والمنطق | `857192943130` |

---

## 6. AI Templates حسب المادة

> للأسئلة من نوع **string** و **frq** — يُستخدم في Nagwa للتصحيح الذكي.  
> المصدر: `assets/data/templates.json` + `AppConfig.js`

| المادة | ai_template_id |
|--------|----------------|
| الأحياء / Biology / Biologie | `352108393701` |
| الرياضيات / Mathematics | `357135867402` |
| العلوم / Science / Sciences / Discover / Integrated Science / العلوم المتكاملة | `352108393701` |
| الفيزياء / Physics | `352108393701` |
| الكيمياء / Chemistry | `352108393701` |
| اللغة العربية / اكتشف | `248170436092` |
| التاريخ | `750162567617` |
| الجغرافيا | `257121690289` |
| الدراسات الاجتماعية | `738178680941` |
| الفلسفة والمنطق | `186183541809` |
| علم النفس والاجتماع | `457197047804` |
| Connect Plus | `892167914601` |
| German / Deutsch | `302173902420` |
| Español | `705191491837` |
| Italiano | `483102623591` |
| Français | `157146025321` |

### قوالب افتراضية (ثابتة)

| النوع | Template ID | متى |
|-------|-------------|-----|
| **String** (كل المواد) | `810101820742` | يُفرض عند التصدير |
| **FRQ** (افتراضي) | `290179474371` | غير English/Connect Plus |
| **FRQ** (English / Connect Plus) | `360195767417` | **يُفرض** بغض النظر عن metadata |

---

## 7. قواعد خاصة بكل مادة / نوع سؤال

### 7.1 أنواع الأسئلة المناسبة حسب المادة (إرشادي)

| فئة المادة | أنواع شائعة | أنواع أقل شيوعاً |
|-----------|-------------|-----------------|
| **رياضيات / فيزياء / كيمياء** | mcq, mrq, input, ordering, gap | frq, string |
| **علوم / أحياء** | mcq, mrq, matching, gap, input | counting, puzzle |
| **لغات (EN/FR/DE…)** | mcq, gap, ordering, matching, gmrq, frq | input |
| **عربي / تاريخ / جغرافيا** | mcq, mrq, string, frq, matching, gap | opinion |
| **Connect Plus / Discover** | mcq, matching, ordering, counting, puzzle | input |
| **دراسات اجتماعية** | mcq, matching, string, frq | opinion |

### 7.2 قواعد حسب نوع السؤال

| النوع | بيانات إضافية مطلوبة |
|-------|----------------------|
| **mcq** | 3–4 choices، إجابة واحدة |
| **mrq** | 2+ إجابات صحيحة |
| **string** | `@ANSWER` + `@GUIDELINES` (مُستحسن) |
| **frq** | `@ANSWER` + `@GUIDELINES` + ai_template_id |
| **input** | قيمة + وحدة اختيارية `\|` |
| **gap** | `@BLANK` في stem + `@GAPS` |
| **matching** | أزواج `\|` |
| **ordering** | ترتيب صحيح في `@CHOICES` |
| **counting** | عدد + وحدة |
| **puzzle** | قطع + `@SOLUTION` + صورة كاملة |
| **gmrq** | مجموعتان + إجابة من كل مجموعة |
| **opinion** | choices بدون صح/خطأ |
| **multipart** | `@STATEMENT` + `@PART` لكل جزء |

### 7.3 لغة السؤال

| المادة | language_code افتراضي |
|--------|----------------------|
| اللغة العربية، التاريخ، الجغرافيا، الدراسات، الفلسفة، علم النفس | `ar` |
| English, Connect Plus, Discover, Math (EN), Science (EN)… | `en` |
| Français | `fr` |
| Deutsch | `de` |

---

## 8. English FRQ Templates حسب المرحلة

> لأسئلة **English** و **Connect Plus** من نوع FRQ — قوالب writing tasks.

| المرحلة | الصفوف | أمثلة templates |
|---------|--------|-----------------|
| **Lower_Primary** | 1–3 | Full Writing Task `892167914601` · Simple Sentences `650142506209` · Reading Comprehension `232168416827` · Broken Task `107194547831` |
| **Upper_Primary** | 4–6 | Simple Sentences `973160802168` · Reading Comprehension `458121578659` · Full Writing Task `585170852819` · Broken Task `179150486393` |
| **Middle_School** | 7–9 | Full Writing Task `467136580630` · Simple Sentences `547160780494` · Dialogue Completion `152105705184` · Reading Comprehension `189103419047` · Broken Task `707183083536` |
| **High_School** | 10–12 | Literature (Monte Cristo, Old Man, 80 Days) · Full Writing Task · Simple Sentences · Broken Task · Literature |

> في واجهة EduNor: لو المادة English والنوع frq → اعرض dropdown لاختيار template (اختياري).

---

## 9. تنسيق الأرقام (Input) حسب المادة والصف

> لأسئلة **input** — حقل `constraints.answer_format.number_format`

| القيمة | المعنى | متى |
|--------|--------|-----|
| `arabic` | 1, 2, 3 | معظم المواد الإنجليزية |
| `hindi` | ١, ٢, ٣ | معظم المواد العربية |

**أمثلة (من Nagwa numeralsMapping):**

| المادة | الصف | number_format |
|--------|------|---------------|
| اللغة العربية | 1–12 | `hindi` |
| الرياضيات (عربي) | 1–8 | `hindi` |
| الرياضيات (عربي) | 9–12 | `hindi` |
| Mathematics (EN) | 1–12 | `arabic` |
| Physics / Chemistry | 11–12 | `arabic` |
| التاريخ / الجغرافيا | 10–12 | `hindi` |
| Integrated Science | 10 | `arabic` |

---

## 10. ربط EduNor slugs بالأسماء

> للربط بين واجهة EduNor وNagwa subject names.

| EduNor slug | اسم Nagwa / EduNor |
|-------------|-------------------|
| `arabic` | اللغة العربية |
| `english` | English |
| `connect-plus` | Connect Plus |
| `math` | Mathematics / الرياضيات |
| `discover` | Discover / اكتشف |
| `science` | Science / العلوم |
| `social-studies` | الدراسات الاجتماعية |
| `ict` | ICT / تكنولوجيا المعلومات |
| `french` | Français |
| `german` | Deutsch |
| `italian` | Italiano |
| `spanish` | Español |
| `history` | التاريخ |
| `philosophy` | الفلسفة والمنطق |
| `integrated-science` | Integrated Science / العلوم المتكاملة |
| `physics` | Physics / الفيزياء |
| `chemistry` | Chemistry / الكيمياء |
| `biology` | Biology / الأحياء |
| `geography` | الجغرافيا |
| `psychology-social` | علم النفس والاجتماع |
| `statistics` | Statistics / الإحصاء |

### مسار ثانوي (track) — EduNor

| track | digit | استخدام |
|-------|-------|---------|
| عام | `0` | كل المسارات |
| علمي (عربي) | `1` | رياضيات/علوم ثانوي |
| علمي (لغات) | `2` | |
| أدبي | `3` | Mathematics • Arts Section |

---

## 11. Checklist قبل التصدير

### Nagwa JSON / ZIP

- [ ] `question_id` = 12 رقم
- [ ] `section_id` = 12 رقم
- [ ] `grade_id` + `subject_id` مطابقين للصف والمادة
- [ ] `language_code` صحيح
- [ ] string/frq → `ai_template_id` موجود
- [ ] stem/choices = HTML صالح
- [ ] mcq → إجابة صحيحة واحدة
- [ ] mrq → `correct_answer` array
- [ ] opinion → بدون `correct_answer`
- [ ] gap → `gap_keys` + `@BLANK` في stem
- [ ] input → `constraints` كاملة
- [ ] multipart → `statement` + `number_of_parts > 1`
- [ ] الصور: `{id}.01.png` …

### EduNor bank

- [ ] `id` فريد (string)
- [ ] `type` من الأنواع المدعومة
- [ ] `stem` + `choices` / `answer` حسب النوع
- [ ] `points` (افتراضي 1)
- [ ] `explanation` (اختياري)
- [ ] تشغيل `npm run generate:questions-index` في `app/`

---

## ملحق: حقول customization في Nagwa Tool

> ما يحفظه المحرّر في `localStorage` (`MetadataState`)

```json
{
  "country": "eg",
  "category": "lesson",
  "dialect": "Modern_standard",
  "lang": "ar",
  "grade": "1",
  "subject": "General",
  "section_id": "",
  "source": "human"
}
```

| الحقل | القيم الممكنة |
|-------|---------------|
| `country` | `eg`, `sa`, `ae`, `kw`, `us`, `uk` |
| `lang` | `ar`, `en`, `fr`, `de` |
| `source` | `human`, `ai`, `nagwa` |
| `category` | `lesson` (ثابت غالباً) |

> **`source` في Nagwa:** قائمة authors داخلية (`assets/data/sources.json`) — **مش مطلوب** في EduNor؛ استخدم `human` أو `ai`.

---

*مرافق لـ question-projection.md — آخر تحديث: مايو 2026*
