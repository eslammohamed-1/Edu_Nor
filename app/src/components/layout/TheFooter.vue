<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';

const year = new Date().getFullYear();
</script>

<template>
  <footer class="the-footer">
    <div class="container footer-grid">
      <div class="footer-brand">
        <div class="navbar-logo mb-md">
          <AppIcon name="GraduationCap" :size="32" color="var(--logo-accent)" />
          <span class="logo-text font-en">Edu<span class="logo-accent">Nor</span></span>
        </div>
        <p class="footer-about font-ar">
          إديو نور هي منصة تعليمية تهدف إلى تبسيط المناهج الدراسية وتقديمها بشكل تفاعلي وذكي للطلاب في جميع المراحل.
        </p>
      </div>

      <div class="footer-links">
        <h4 class="text-white mb-md font-ar">روابط سريعة</h4>
        <ul class="footer-list">
          <li><RouterLink to="/" class="f-link">الرئيسية</RouterLink></li>
          <li><RouterLink to="/subjects" class="f-link">المواد الدراسية</RouterLink></li>
          <li><RouterLink to="/subjects" class="f-link">الكورسات</RouterLink></li>
        </ul>
      </div>

      <div class="footer-social">
        <h4 class="text-white mb-md font-ar">تابعنا على</h4>
        <div class="flex gap-md">
          <a
            href="https://www.facebook.com/profile.php?id=61565278753073"
            class="social-icon"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="EduNor على فيسبوك"
          ><AppIcon name="Facebook" :size="24" /></a>
        </div>
      </div>
    </div>
    
    <div class="footer-bottom text-center">
      <div class="container">
        <p class="copyright font-en" dir="ltr">© {{ year }} EduNor. All rights reserved.</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.the-footer {
  --logo-main: var(--on-surface-brand);
  --logo-accent: var(--on-surface-brand-accent);
  background-color: var(--surface-brand);
  padding-top: var(--space-2xl);
  color: var(--on-surface-brand-muted);
  margin-top: auto;
}

.footer-grid {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: var(--space-2xl);
  padding-bottom: var(--space-2xl);
}

.navbar-logo {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.logo-text {
  font-size: var(--text-h2);
  font-weight: var(--weight-bold);
  color: var(--logo-main);
}

.text-white { color: var(--on-surface-brand); }

.footer-list {
  display: flex;
  flex-direction: column;
}

.f-link {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  color: var(--on-surface-brand-muted);
  transition: color 0.2s;
}

.f-link:hover {
  color: var(--on-surface-brand-accent);
}

.social-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  color: var(--on-surface-brand-muted);
  transition: color 0.2s;
}

.social-icon:hover {
  color: var(--on-surface-brand-accent);
}

.footer-bottom {
  padding-block: var(--space-lg);
  border-top: 1px solid color-mix(in srgb, var(--on-surface-brand) 8%, transparent);
  font-size: var(--text-body-sm);
}

.mb-md { margin-bottom: var(--space-md); }

@media (max-width: 768px) {
  .footer-grid {
    grid-template-columns: 1fr;
    gap: var(--space-lg);
    padding-bottom: var(--space-lg);
    text-align: center;
  }
  .navbar-logo, .flex { justify-content: center; }
  .footer-list { align-items: center; }
}
</style>
