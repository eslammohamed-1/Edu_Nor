<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import TheNavbar from '@/components/layout/TheNavbar.vue';
import TheFooter from '@/components/layout/TheFooter.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { useAuth } from '@/composables/useAuth';

const route = useRoute();
const { user } = useAuth();
const showBanner = ref(true);

/** لوحة الإدارة لها شريطها الجانبي والعلوي؛ لا نكرر شريط الموقع العام */
const isAdminShell = computed(() => route.path.startsWith('/admin'));
const needsVerification = computed(() => user.value && !user.value.emailVerifiedAt);
</script>

<template>
  <div class="the-layout">
    <TheNavbar v-if="!isAdminShell" />
    
    <div v-if="needsVerification && showBanner && !isAdminShell" class="verification-banner font-ar">
      <div class="container banner-inner">
        <AppIcon name="MailWarning" :size="20" class="banner-icon" />
        <p>يرجى تأكيد بريدك الإلكتروني للوصول إلى كافة مميزات المنصة. تم إرسال رابط التأكيد إلى بريدك.</p>
        <button @click="showBanner = false" class="close-banner" aria-label="إغلاق">
          <AppIcon name="X" :size="16" />
        </button>
      </div>
    </div>
    <main class="layout-main" :class="{ 'layout-main--admin': isAdminShell }">
      <RouterView v-slot="{ Component }">
        <Transition name="fade" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>
    <TheFooter v-if="!isAdminShell" />
  </div>
</template>

<style scoped>
.the-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.layout-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.layout-main--admin {
  /* يملأ الشاشة بدون فراغ من غياب النافبار */
  min-height: 100vh;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.verification-banner {
  background-color: var(--color-gold);
  color: var(--color-navy);
  padding: var(--space-sm) 0;
}

.banner-inner {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  font-size: 0.9rem;
  font-weight: 500;
}

.banner-inner p {
  margin: 0;
  flex: 1;
}

.banner-icon {
  flex-shrink: 0;
}

.close-banner {
  background: transparent;
  border: none;
  color: var(--color-navy);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  opacity: 0.7;
}

.close-banner:hover {
  opacity: 1;
  background-color: rgba(0, 0, 0, 0.05);
}
</style>
