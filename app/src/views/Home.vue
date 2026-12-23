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
  landingStages as rawStages,
  landingMarketingStats as stats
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
    const isActive = !isRestricted || active.some((e) => e.stage === slug);
    const activeGradesText = isRestricted && isActive
      ? active.filter((e) => e.stage === slug).map((e) => e.grade).join(' • ')
      : s.count;
    return {
      ...s,
      isRestricted,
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
          <AppBadge variant="teal" class="mb-sm">بنك الأسئلة الذكي — افهم مش تحفظ 💡</AppBadge>
          <h1 class="text-navy mb-md">
            تدرّب <span class="text-gold">بذكاء</span><br />
            واكتشف نقاط <span class="text-teal">قوّتك</span>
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
            <AppIcon name="Zap" color="var(--color-gold)" />
            <span>13 نوع سؤال تفاعلي</span>
          </div>
        </div>
      </div>
      <div class="hero-wave">
        <svg viewBox="0 0 1440 320" xmlns="http://www.w3.org/2000/svg"><path fill="var(--bg-section)" fill-opacity="1" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,122.7C672,117,768,139,864,154.7C960,171,1056,181,1152,165.3C1248,149,1344,107,1392,85.3L1440,64L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"></path></svg>
      </div>
    </header>

    <!-- Stats Section -->
    <section class="stats-section">
      <div class="container">
        <div class="stats-grid">
          <div v-for="stat in stats" :key="stat.label" class="stat-item">
            <div class="stat-icon-bg">
              <AppIcon :name="stat.icon" :size="32" color="var(--color-gold)" />
            </div>
            <div class="stat-info">
              <h3 class="stat-value font-en">{{ stat.value }}</h3>
              <p class="stat-label text-muted">{{ stat.label }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Features Section -->
    <section class="features-section bg-section">
      <div class="container text-center">
        <h2 class="text-navy mb-sm">لماذا تختار إديو نور؟</h2>
        <p class="text-secondary mb-2xl max-w-sm mx-auto">
          نحن نقدم تجربة تدريب واختبار ذكية تركّز على الفهم الحقيقي ومعالجة الأخطاء.
        </p>
        <div class="features-grid">
          <AppCard v-for="f in features" :key="f.title" hoverable class="feature-card">
            <div class="feature-icon" :style="{ backgroundColor: f.color + '15' }">
              <AppIcon :name="f.icon" :size="40" :color="f.color" />
            </div>
            <h3 class="mb-sm text-navy">{{ f.title }}</h3>
            <p class="text-secondary text-body-sm">{{ f.desc }}</p>
          </AppCard>
        </div>
      </div>
    </section>

    <!-- Stages Section -->
    <section class="stages-section">
      <div class="container text-center">
        <h2 class="text-navy mb-sm">المراحل الدراسية</h2>
        <p class="text-secondary mb-2xl max-w-sm mx-auto">نبدأ بتغطية مركّزة لبنك الأسئلة ونتوسع تدريجياً في باقي الصفوف.</p>
        <div class="stages-grid">
          <div
            v-for="s in stages"
            :key="s.name"
            class="stage-item transition-all"
            :class="{ 'stage-item--muted': !s.isActive }"
            :style="{ '--stage-color': s.color }"
          >
            <AppBadge v-if="s.isRestricted && s.isActive" variant="teal" class="mb-sm">متاح الآن</AppBadge>
            <AppBadge v-else-if="!s.isActive" variant="primary" class="mb-sm">قريباً</AppBadge>
            <div class="stage-icon">
              <AppIcon :name="s.icon" :size="48" color="var(--stage-color)" />
            </div>
            <h3 class="text-navy">{{ s.name }}</h3>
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
            <p class="text-gray-300 mb-lg">ابدأ جلسة تدريب مخصصة الآن واكتشف أخطاءك وتدرّب عليها فوراً.</p>
            <RouterLink :to="primaryCtaTo" class="link-like-btn">
              <AppButton size="lg" class="cta-btn">{{ primaryCtaLabel }}</AppButton>
            </RouterLink>
          </div>
          <div class="cta-decoration">
            <AppIcon name="Sparkles" :size="120" color="rgba(244, 168, 37, 0.2)" />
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
  padding-top: var(--space-3xl);
  background: linear-gradient(180deg, var(--bg-page) 0%, var(--bg-section) 100%);
  position: relative;
  overflow: hidden;
}

.hero-container {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  align-items: center;
  gap: var(--space-2xl);
  padding-bottom: var(--space-4xl);
}

.hero-content h1 {
  font-size: 3.5rem;
  line-height: 1.1;
}

.hero-image {
  position: relative;
}

.hero-image img {
  width: 100%;
  border-radius: var(--radius-xl);
  filter: drop-shadow(0 20px 50px rgba(30, 58, 95, 0.15));
}

.floating-card {
  position: absolute;
  background-color: var(--bg-card);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  font-weight: var(--weight-semibold);
  font-size: var(--text-body-sm);
  animation: float 4s ease-in-out infinite;
}

.c1 { top: 20%; left: -10%; animation-delay: 0s; }
.c2 { bottom: 20%; right: -5%; animation-delay: 2s; }

@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-15px); }
}

.hero-wave {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  line-height: 0;
}

/* Stats Section */
.stats-section {
  padding: var(--space-2xl) 0;
  background-color: var(--bg-section);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--space-xl);
}

.stat-item {
  display: flex;
  align-items: center;
  gap: var(--space-md);
}

.stat-icon-bg {
  width: 60px;
  height: 60px;
  background-color: var(--bg-card);
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-sm);
}

.stat-value {
  font-size: var(--text-h2);
  color: var(--color-navy);
}

/* Features Section */
.features-section {
  padding: var(--space-4xl) 0;
}

.features-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: var(--space-xl);
}

.feature-card {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.feature-icon {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-xl);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--space-lg);
}

/* Stages Section */
.stages-section {
  padding: var(--space-4xl) 0;
}

.stages-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: var(--space-2xl);
}

.stage-item {
  padding: var(--space-2xl);
  background-color: var(--bg-card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-md);
  border-bottom: 5px solid var(--stage-color);
}

.stage-item:hover {
  transform: translateY(-10px);
  box-shadow: var(--shadow-lg);
}

.stage-icon {
  margin-bottom: var(--space-md);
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
.cta-section {
  padding: var(--space-4xl) 0;
}

.cta-card {
  background: linear-gradient(135deg, var(--color-navy) 0%, var(--color-navy-dark) 100%);
  border-radius: var(--radius-2xl);
  padding: var(--space-3xl);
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

.cta-decoration {
  position: absolute;
  right: -20px;
  top: -20px;
  z-index: 1;
}

.cta-btn {
  background-color: var(--color-gold);
  color: var(--color-navy);
}

/* Responsive */
@media (max-width: 992px) {
  .hero-container {
    grid-template-columns: 1fr;
    text-align: center;
  }
  .hero-content h1 { font-size: 2.5rem; }
  .hero-content { display: flex; flex-direction: column; align-items: center; }
  .hero-image { order: -1; max-width: 500px; margin: 0 auto; }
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
