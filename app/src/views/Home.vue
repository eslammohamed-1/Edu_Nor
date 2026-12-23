<script setup lang="ts">
import { computed } from 'vue';
import AppButton from '@/components/common/AppButton.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import AppCard from '@/components/common/AppCard.vue';
import AppBadge from '@/components/common/AppBadge.vue';
import { useAuth } from '@/composables/useAuth';
import { useCurriculumStore } from '@/stores/curriculum';
import {
  landingFeatures as features,
  landingStages as rawStages
} from '@/fixtures/demo/landingPage.seed';

const { isAuthenticated } = useAuth();
const curriculumStore = useCurriculumStore();

const primaryCtaTo = computed(() => (isAuthenticated.value ? '/practice' : '/register'));
const primaryCtaLabel = computed(() =>
  isAuthenticated.value ? 'كوّن اختباراً الآن' : 'ابدأ التدريب مجاناً'
);

const STAGE_SLUG_BY_NAME: Record<string, string> = {
  الابتدائي: 'primary',
  الإعدادي: 'prep',
  الثانوي: 'secondary'
};

const stages = computed(() => {
  const active = curriculumStore.activeGradesConfig?.activeGrades ?? [];
  return rawStages.map((s) => {
    const slug = STAGE_SLUG_BY_NAME[s.name] ?? '';
    const isRestricted = active.length > 0;
    const isActive = curriculumStore.visibleStages.some((st) => st.slug === slug);
    const activeGradesText = isRestricted && isActive
      ? active.filter((e) => e.stage === slug).map((e) => e.grade).join(' • ')
      : s.count;
    return {
      ...s,
      isActive,
      subtitle: activeGradesText
    };
  });
});
</script>

<template>
  <div class="landing-page">
    <!-- Hero Section -->
    <header class="hero-section">
      <div class="container hero-container">
        <div class="hero-content animate-slide-up">
          <AppBadge variant="primary" class="mb-sm">بنك الأسئلة الذكي — افهم مش تحفظ 💡</AppBadge>
          <h1 class="text-brand mb-md">
            تدرّب <span class="text-link">بذكاء</span><br />
            واكتشف نقاط قوّتك
          </h1>
          <p class="text-body-lg text-secondary mb-xl max-w-sm">
            بنك أسئلة تفاعلي بـ 13 نوع سؤال، وضع تدريب بشرح فوري، امتحانات بوقت حقيقي، وتقارير توضّح نقاط الضعف لتعالجها قبل الامتحان.
          </p>
          <div class="flex gap-md hero-ctas">
            <RouterLink :to="primaryCtaTo" class="link-like-btn">
              <AppButton size="lg">{{ primaryCtaLabel }}</AppButton>
            </RouterLink>
            <RouterLink to="/subjects" class="link-like-btn">
              <AppButton variant="secondary" size="lg">تصفح بنك الأسئلة</AppButton>
            </RouterLink>
          </div>
        </div>
        <div class="hero-image animate-fade-in">
          <img src="/images/hero_illustration.png" alt="EduNor Student" />
          <div class="floating-card c1 shadow-lg">
            <AppIcon name="TrendingUp" color="var(--color-success)" />
            <span>تقارير نقاط ضعف</span>
          </div>
          <div class="floating-card c2 shadow-lg">
            <AppIcon name="Zap" color="var(--text-link)" />
            <span>13 نوع سؤال تفاعلي</span>
          </div>
        </div>
      </div>
    </header>

    <!-- Features Section -->
    <section class="features-section bg-section">
      <div class="container text-center">
        <h2 class="text-brand mb-sm">لماذا تختار إديو نور؟</h2>
        <p class="text-secondary mb-2xl max-w-sm mx-auto">
          نحن نقدم تجربة تدريب واختبار ذكية تركّز على الفهم الحقيقي ومعالجة الأخطاء.
        </p>
        <div class="features-grid">
          <AppCard v-for="f in features" :key="f.title" hoverable class="feature-card">
            <div class="feature-icon">
              <AppIcon :name="f.icon" :size="32" />
            </div>
            <h3 class="mb-sm text-brand">{{ f.title }}</h3>
            <p class="text-secondary text-body-sm">{{ f.desc }}</p>
          </AppCard>
        </div>
      </div>
    </section>

    <!-- Stages Section -->
    <section class="stages-section">
      <div class="container text-center">
        <h2 class="text-brand mb-sm">المراحل الدراسية</h2>
        <p class="text-secondary mb-2xl max-w-sm mx-auto">نبدأ بتغطية مركّزة لبنك الأسئلة ونتوسع تدريجياً في باقي الصفوف.</p>
        <div class="stages-grid">
          <div
            v-for="s in stages"
            :key="s.name"
            class="stage-item transition-all"
            :class="{ 'stage-item--muted': !s.isActive }"
          >
            <AppBadge v-if="s.isActive" variant="teal" class="mb-sm">متاح الآن</AppBadge>
            <AppBadge v-else variant="primary" class="mb-sm">قريباً</AppBadge>
            <div class="stage-icon">
              <AppIcon :name="s.icon" :size="32" />
            </div>
            <h3 class="text-brand">{{ s.name }}</h3>
            <p class="text-muted">{{ s.subtitle }}</p>
            <RouterLink v-if="s.isActive" to="/subjects" class="link-like-btn">
              <AppButton variant="ghost" size="sm" class="mt-md">استعرض الأسئلة</AppButton>
            </RouterLink>
            <span v-else class="stage-soon-text font-ar">يُفعَّل قريباً</span>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA Section -->
    <section class="cta-section">
      <div class="container">
        <div class="cta-card shadow-xl">
          <div class="cta-content">
            <h2 class="text-white mb-md">جاهز لاختبار مستواك الحقيقي؟</h2>
            <p class="cta-text mb-lg">ابدأ جلسة تدريب مخصصة الآن واكتشف أخطاءك وتدرّب عليها فوراً.</p>
            <RouterLink :to="primaryCtaTo" class="link-like-btn">
              <AppButton size="lg" class="cta-btn">{{ primaryCtaLabel }}</AppButton>
            </RouterLink>
          </div>
          <div class="cta-decoration">
            <AppIcon name="Sparkles" :size="120" color="color-mix(in srgb, var(--on-surface-brand-accent) 20%, transparent)" />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.landing-page {
  overflow-x: hidden;
}

/* RouterLink يلتف AppButton: يبقي الزر يظهر في الـ flex كما هو */
.link-like-btn {
  display: contents;
  text-decoration: none;
  color: inherit;
}

/* Hero Section */
.hero-section {
  padding-block: var(--space-3xl);
  background: linear-gradient(180deg, var(--bg-page) 0%, var(--bg-section) 100%);
}

.hero-container {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  align-items: center;
  gap: var(--space-2xl);
}

.hero-content h1 {
  font-size: var(--text-display);
  line-height: var(--leading-tight);
}

.hero-image {
  position: relative;
  min-width: 0;
}

.hero-image img {
  width: 100%;
  border-radius: var(--radius-lg);
  filter: drop-shadow(0 0 20px color-mix(in srgb, var(--blue-800) 16%, transparent));
}

.floating-card {
  position: absolute;
  background-color: var(--bg-card);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-weight: var(--weight-semibold);
  font-size: var(--text-body-sm);
  animation: float 4s ease-in-out infinite;
}

.c1 { top: 16px; inset-inline-end: 16px; }
.c2 { bottom: 16px; inset-inline-start: 16px; animation-delay: 2s; }

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}

.features-section,
.stages-section,
.cta-section {
  padding-block: var(--space-3xl);
}

.features-grid,
.stages-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-md);
}

.feature-card {
  text-align: start;
}

.feature-icon,
.stage-icon {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  background: var(--tint-brand);
  color: var(--text-link);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--space-md);
}

.stage-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-lg);
  background-color: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
}

.stage-item:hover {
  border-color: var(--color-selected-border);
  box-shadow: var(--shadow-sm);
}

.stage-item--muted {
  opacity: 0.72;
}

.stage-soon-text {
  display: inline-block;
  margin-top: var(--space-md);
  font-size: var(--text-body-sm);
  color: var(--text-muted);
}

/* CTA Section */
.cta-card {
  background: var(--gradient-brand);
  border-radius: var(--radius-xl);
  padding: var(--space-2xl);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.cta-content {
  position: relative;
  z-index: 2;
  max-width: 600px;
}

.cta-content h2 { color: var(--on-surface-brand); }
.cta-text { color: var(--on-surface-brand-muted); }

.cta-decoration {
  position: absolute;
  inset-inline-end: 16px;
  top: 16px;
  z-index: 1;
}

.cta-btn {
  background-color: var(--on-surface-brand);
  color: var(--blue-800);
}

.cta-btn:hover:not(:disabled) {
  background-color: var(--blue-100);
}

/* Responsive */
@media (max-width: 992px) {
  .hero-container {
    grid-template-columns: minmax(0, 1fr);
    text-align: center;
  }
  .hero-content { display: flex; flex-direction: column; align-items: center; }
  .hero-image { width: 100%; max-width: 500px; margin-inline: auto; }
  .hero-ctas { flex-direction: column; align-self: stretch; max-width: 420px; width: 100%; margin-inline: auto; }
  .hero-ctas :deep(.app-btn) { width: 100%; }
}

@media (max-width: 768px) {
  .hero-section,
  .features-section,
  .stages-section,
  .cta-section { padding-block: var(--space-2xl); }
  .features-grid,
  .stages-grid { grid-template-columns: minmax(0, 1fr); }
  .cta-card { padding: var(--space-lg); }
  .cta-decoration { opacity: 0.6; }
}

.mb-sm { margin-bottom: var(--space-sm); }
.mb-md { margin-bottom: var(--space-md); }
.mb-lg { margin-bottom: var(--space-lg); }
.mb-xl { margin-bottom: var(--space-xl); }
.mb-2xl { margin-bottom: var(--space-2xl); }
.max-w-sm { max-width: 450px; }
.mx-auto { margin-inline: auto; }
.mt-md { margin-top: var(--space-md); }
</style>
