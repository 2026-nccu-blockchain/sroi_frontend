<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { usePendingEnrollmentCount } from "@/modules/admin/composables/usePendingEnrollmentCount";
import { useAuth } from "@/modules/auth/composables/useAuth";
import { ADMIN_ROLES, WORKSPACE_ROLES } from "@/modules/auth/constants";
import { ROLE_LABELS } from "@/modules/profile/constants";
import { confirmLeaveCurrentPage } from "@/shared/composables/useUnsavedChanges";

const route = useRoute();
const router = useRouter();
const { user, logout } = useAuth();
const mobileMenuOpen = ref(false);
const mobileMenuButton = ref<HTMLButtonElement | null>(null);
const sharedMenuOpen = ref(false);
const sharedMenuButton = ref<HTMLButtonElement | null>(null);
const adminMenu = ref<HTMLDetailsElement | null>(null);
const adminMenuButton = ref<HTMLElement | null>(null);

const isProjectPage = computed(() => route.path.startsWith("/workspace/projects/"));
const fromCatalog = computed(() => isProjectPage.value && (route.query.from === "database" || route.query.from === "review"));
const inSharedDatabases = computed(() =>
  fromCatalog.value || route.name === "project-catalog" || route.name === "proxy-variables"
);
const inAdministration = computed(() =>
  route.path.startsWith("/admin/") || (isProjectPage.value && (route.query.from === "admin" || route.query.from === "admin-group"))
);
const inPersonalProjects = computed(() =>
  route.path.startsWith("/workspace/projects") && !fromCatalog.value && !inAdministration.value
);

watch(() => route.fullPath, () => {
  if (!sharedMenuOpen.value) mobileMenuOpen.value = false;
  if (adminMenu.value) adminMenu.value.open = false;
});

const closeMenus = (event: FocusEvent): void => {
  const next = event.relatedTarget as Node | null;
  if (!sharedMenuOpen.value && !(event.currentTarget as HTMLElement).contains(next)) mobileMenuOpen.value = false;
  if (adminMenu.value && !adminMenu.value.contains(next)) adminMenu.value.open = false;
};

const setSharedMenuFromPointer = (event: PointerEvent, open: boolean): void => {
  if (event.pointerType === "mouse" && !window.matchMedia("(max-width: 1040px)").matches) {
    sharedMenuOpen.value = open;
  }
};

const handleMenuEscape = (): void => {
  if (adminMenu.value?.open) {
    adminMenu.value.open = false;
    adminMenuButton.value?.focus();
  } else if (sharedMenuOpen.value && sharedMenuButton.value?.getClientRects().length) {
    sharedMenuOpen.value = false;
    sharedMenuButton.value.focus();
  } else if (mobileMenuOpen.value) {
    mobileMenuOpen.value = false;
    mobileMenuButton.value?.focus();
  }
};

const canUseWorkspace = computed(() => WORKSPACE_ROLES.includes(user.value?.role ?? ""));
const isAdmin = computed(() => ADMIN_ROLES.includes(user.value?.role ?? ""));
const roleLabel = computed(() => ROLE_LABELS[user.value?.role ?? ""] ?? user.value?.role);

// 管理員才查在學驗證待審人數；登入身分改變時重新查
const { count: pendingEnrollmentCount, refresh: refreshPendingEnrollments } = usePendingEnrollmentCount();
watch(
  isAdmin,
  (admin) => {
    if (admin) void refreshPendingEnrollments();
  },
  { immediate: true }
);

const handleLogout = async (): Promise<void> => {
  // 先確認可以離開目前頁面，未儲存提醒按取消就不登出
  if (!(await confirmLeaveCurrentPage())) return;
  logout();
  await router.push({ name: "login" });
};
</script>

<template>
  <div class="layout">
    <header class="site-header" @keydown.esc="handleMenuEscape" @focusout="closeMenus">
      <div class="site-header__inner">
        <RouterLink class="site-brand" to="/">
          <img class="brand-logo" src="/nccu-logo.png" width="28" height="28" alt="" />
          政大 SROI
        </RouterLink>

        <button
          ref="mobileMenuButton"
          class="site-menu-toggle"
          type="button"
          aria-controls="site-menu"
          :aria-expanded="mobileMenuOpen"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          <span aria-hidden="true">{{ mobileMenuOpen ? "×" : "☰" }}</span>
          {{ mobileMenuOpen ? "關閉選單" : "選單" }}
        </button>

        <div id="site-menu" class="site-menu" :class="{ 'site-menu--open': mobileMenuOpen }">
          <nav class="site-nav" aria-label="主選單">
            <RouterLink v-if="canUseWorkspace" class="site-nav__link" :class="{ 'site-nav__link--active': inPersonalProjects }" to="/workspace/projects">
              我的專案
            </RouterLink>
            <RouterLink v-if="canUseWorkspace" class="site-nav__link" to="/workspace/groups" active-class="site-nav__link--active">
              我的群組
            </RouterLink>
            <div
              class="site-shared"
              @pointerenter="setSharedMenuFromPointer($event, true)"
              @pointerleave="setSharedMenuFromPointer($event, false)"
            >
              <button
                id="shared-databases-toggle"
                ref="sharedMenuButton"
                type="button"
                class="site-nav__link site-shared__toggle"
                :class="{ 'site-nav__link--active': inSharedDatabases }"
                :aria-expanded="sharedMenuOpen"
                aria-controls="shared-databases-links"
                @click="sharedMenuOpen = !sharedMenuOpen"
              >
                共用資料庫 <span class="site-shared__arrow" aria-hidden="true"></span>
              </button>
              <Transition name="shared-reveal">
                <div v-show="sharedMenuOpen" id="shared-databases-links" class="site-shared__links" role="group" aria-labelledby="shared-databases-toggle">
                  <RouterLink class="site-shared__link" :class="{ 'site-shared__link--active': fromCatalog }" :to="{ name: 'project-catalog' }" active-class="site-shared__link--active">
                    專案資料庫
                  </RouterLink>
                  <RouterLink class="site-shared__link" :to="{ name: 'proxy-variables' }" active-class="site-shared__link--active">
                    財務代理變數
                  </RouterLink>
                </div>
              </Transition>
            </div>

            <details v-if="isAdmin" ref="adminMenu" class="site-admin">
              <summary ref="adminMenuButton" class="site-nav__link" :class="{ 'site-nav__link--active': inAdministration }">
                管理 <span aria-hidden="true">⌄</span>
              </summary>
              <div class="site-admin__links">
                <RouterLink to="/admin/users">所有使用者</RouterLink>
                <RouterLink to="/admin/enrollments">
                  在學驗證
                  <span v-if="pendingEnrollmentCount > 0" class="site-nav__badge" :aria-label="`${pendingEnrollmentCount} 位待審`">{{ pendingEnrollmentCount }}</span>
                </RouterLink>
                <RouterLink to="/admin/groups">所有群組</RouterLink>
                <RouterLink to="/admin/projects">所有專案</RouterLink>
              </div>
            </details>
          </nav>

          <div class="site-account">
            <RouterLink class="site-account__user" to="/profile" :title="[user?.name, user?.campus_id].filter(Boolean).join(' · ')">
              <span>{{ user?.name || "個人資料" }}</span>
              <small>{{ roleLabel }}</small>
            </RouterLink>
            <button class="site-account__logout" type="button" @click="handleLogout">登出</button>
          </div>
        </div>
      </div>
    </header>

    <main class="layout__content">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.layout { min-height: 100vh; background: var(--ui-canvas); }

.site-header { position: sticky; top: 0; z-index: 30; border-bottom: 1px solid var(--ui-action-hover); background: var(--ui-action); color: #fff; }
.site-header__inner {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: clamp(20px, 3vw, 42px);
  max-width: 1440px;
  min-height: var(--ui-topbar-height);
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 56px);
}
.site-brand { display: inline-flex; align-items: center; gap: 10px; flex: none; color: #fff; font-size: 18px; font-weight: 800; letter-spacing: .04em; text-decoration: none; white-space: nowrap; }
.site-menu { display: flex; flex: 1; justify-content: space-between; align-items: stretch; gap: 20px; min-width: 0; }
.site-nav { display: flex; align-items: stretch; gap: clamp(12px, 2vw, 28px); }
.site-nav__link { display: flex; align-items: center; gap: 6px; height: 100%; padding-top: 3px; border-bottom: 3px solid transparent; color: var(--ui-on-dark-muted); font-size: 15px; font-weight: 650; text-decoration: none; white-space: nowrap; cursor: pointer; }
.site-nav__link:hover, .site-nav__link--active { color: #fff; }
.site-nav__link--active { border-bottom-color: var(--ui-emphasis-on-dark); font-weight: 750; }
.site-header :is(a, button, summary):focus-visible { outline: 2px solid var(--ui-on-dark-focus); outline-offset: -3px; }
.site-shared { position: relative; display: flex; align-items: stretch; }
.site-shared__toggle { border-inline: 0; border-top: 0; border-radius: 0; padding-inline: 0; background: transparent; }
.site-shared__arrow { width: 7px; height: 7px; margin-inline: 2px; border-top: 2px solid currentColor; border-right: 2px solid currentColor; transform: translateY(-2px) rotate(135deg); }
.site-shared__toggle[aria-expanded="true"] .site-shared__arrow { transform: translateY(2px) rotate(-45deg); }
.site-shared__links { position: absolute; inset-block-start: 100%; inset-inline-start: 0; display: grid; min-width: max(100%, 176px); gap: 2px; padding: 6px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); box-shadow: var(--ui-shadow); }
.site-shared__link { display: flex; align-items: center; min-height: 44px; padding: 5px 12px; border-radius: var(--ui-radius); color: var(--ui-text); font-size: 14px; font-weight: 650; text-decoration: none; white-space: nowrap; }
.site-shared__link:hover { background: var(--ui-subtle); }
.site-shared__link--active, .site-shared__link--active:hover { background: var(--ui-accent-soft); color: var(--ui-accent); }
.site-shared__links .site-shared__link:focus-visible { outline-color: var(--ui-accent); }

@media (prefers-reduced-motion: no-preference) {
  .shared-reveal-enter-active { transition: opacity 150ms ease, transform 150ms ease; }
  .shared-reveal-enter-from { opacity: 0; transform: translateY(-4px); }
}

.site-admin { position: relative; }
.site-admin summary { list-style: none; }
.site-admin summary::-webkit-details-marker { display: none; }
.site-admin__links { position: absolute; top: calc(100% + 6px); right: 0; display: grid; min-width: 176px; padding: 6px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); box-shadow: var(--ui-shadow); }
.site-admin__links a { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 11px 12px; border-radius: var(--ui-radius); color: var(--ui-text); font-size: 14px; text-decoration: none; white-space: nowrap; }
.site-admin__links a:hover, .site-admin__links a.router-link-active { background: var(--ui-accent-soft); color: var(--ui-accent); }
.site-admin__links a:focus-visible { outline-color: var(--ui-accent); }
.site-nav__badge { padding: 1px 6px; border-radius: var(--ui-radius-pill); background: var(--ui-emphasis); color: #fff; font-size: 14px; font-weight: 700; }

.site-account { display: flex; align-items: center; gap: 14px; min-width: 0; }
.site-account__user { display: grid; gap: 2px; min-width: 0; max-width: 13em; color: #fff; font-size: 14px; font-weight: 700; text-decoration: none; }
.site-account__user :is(span, small) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.site-account__user small { color: var(--ui-on-dark-muted); font-weight: 400; }
.site-account__logout, .site-menu-toggle { min-height: 36px; padding: 0 11px; border: 1px solid #ffffff55; border-radius: var(--ui-radius); background: transparent; color: #fff; font-size: 14px; font-weight: 650; white-space: nowrap; }
.site-account__logout:hover, .site-menu-toggle:hover { background: #ffffff17; }
.site-menu-toggle { display: none; }

.layout__content { width: 100%; max-width: 1440px; min-width: 0; margin: 0 auto; padding: 32px clamp(24px, 4vw, 56px) clamp(40px, 7vw, 88px); }

@media (max-width: 1040px) {
  .site-header__inner { align-items: center; justify-content: space-between; gap: 12px; padding-inline: 16px; }
  .site-menu-toggle { display: inline-flex; min-height: 44px; align-items: center; gap: 8px; }
  .site-menu-toggle span { font-size: 18px; }
  .site-menu { display: none; }
  .site-menu--open {
    position: absolute;
    inset: 100% 0 auto auto;
    display: grid;
    width: min(360px, 100%);
    max-height: calc(100dvh - var(--ui-topbar-height) - 8px);
    gap: 14px;
    padding: 12px 16px 16px;
    overflow-y: auto;
    border: 1px solid #ffffff33;
    border-radius: 0 0 var(--ui-radius) var(--ui-radius);
    background: var(--ui-action);
    box-shadow: var(--ui-shadow);
  }
  .site-nav, .site-account { display: grid; gap: 4px; }
  .site-nav__link { min-height: 44px; height: auto; padding: 8px 10px; border-bottom: 0; border-left: 3px solid transparent; border-radius: var(--ui-radius); }
  .site-nav__link--active { border-left-color: var(--ui-emphasis-on-dark); background: #ffffff16; }
  .site-shared { display: grid; }
  .site-shared__toggle { justify-content: space-between; }
  .site-shared__links { position: static; min-width: 0; margin: 4px 0 0 12px; box-shadow: none; }
  .site-admin__links { position: static; margin-top: 4px; }
  .site-account { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px 8px 0; border-top: 1px solid #ffffff40; }
  .site-account__user { max-width: none; }
  .site-account__logout { min-height: 44px; }
}

@media (max-width: 720px) {
  .layout__content { padding: 22px 16px 48px; }
}
</style>
