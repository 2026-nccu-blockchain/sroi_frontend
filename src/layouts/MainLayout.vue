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
const adminMenuOpen = ref(false);
const adminMenuButton = ref<HTMLButtonElement | null>(null);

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

const anyDropdownOpen = computed(() => sharedMenuOpen.value || adminMenuOpen.value);

watch(() => route.fullPath, () => {
  if (!anyDropdownOpen.value) mobileMenuOpen.value = false;
});

const closeMenus = (event: FocusEvent): void => {
  const next = event.relatedTarget as Node | null;
  if (!anyDropdownOpen.value && !(event.currentTarget as HTMLElement).contains(next)) mobileMenuOpen.value = false;
};

// 桌機用滑鼠時，指標移到選單上就展開、移開就收合；手機與觸控仍用點擊切換
const dropdownMenus = { shared: sharedMenuOpen, admin: adminMenuOpen };

const setMenuFromPointer = (menu: keyof typeof dropdownMenus, event: PointerEvent, open: boolean): void => {
  if (event.pointerType === "mouse" && !window.matchMedia("(max-width: 1040px)").matches) {
    dropdownMenus[menu].value = open;
  }
};

const handleMenuEscape = (): void => {
  if (adminMenuOpen.value && adminMenuButton.value?.getClientRects().length) {
    adminMenuOpen.value = false;
    adminMenuButton.value.focus();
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
              class="site-dropdown"
              @pointerenter="setMenuFromPointer('shared', $event, true)"
              @pointerleave="setMenuFromPointer('shared', $event, false)"
            >
              <button
                id="shared-databases-toggle"
                ref="sharedMenuButton"
                type="button"
                class="site-nav__link site-dropdown__toggle"
                :class="{ 'site-nav__link--active': inSharedDatabases }"
                :aria-expanded="sharedMenuOpen"
                aria-controls="shared-databases-links"
                @click="sharedMenuOpen = !sharedMenuOpen"
              >
                共用資料庫 <span class="site-dropdown__arrow" aria-hidden="true"></span>
              </button>
              <Transition name="dropdown-reveal">
                <div v-show="sharedMenuOpen" id="shared-databases-links" class="site-dropdown__links" role="group" aria-labelledby="shared-databases-toggle">
                  <RouterLink class="site-dropdown__link" :class="{ 'site-dropdown__link--active': fromCatalog }" :to="{ name: 'project-catalog' }" active-class="site-dropdown__link--active">
                    專案資料庫
                  </RouterLink>
                  <RouterLink class="site-dropdown__link" :to="{ name: 'proxy-variables' }" active-class="site-dropdown__link--active">
                    財務代理變數
                  </RouterLink>
                </div>
              </Transition>
            </div>

            <div
              v-if="isAdmin"
              class="site-dropdown"
              @pointerenter="setMenuFromPointer('admin', $event, true)"
              @pointerleave="setMenuFromPointer('admin', $event, false)"
            >
              <button
                id="admin-menu-toggle"
                ref="adminMenuButton"
                type="button"
                class="site-nav__link site-dropdown__toggle"
                :class="{ 'site-nav__link--active': inAdministration }"
                :aria-expanded="adminMenuOpen"
                aria-controls="admin-menu-links"
                @click="adminMenuOpen = !adminMenuOpen"
              >
                管理 <span class="site-dropdown__arrow" aria-hidden="true"></span>
              </button>
              <Transition name="dropdown-reveal">
                <div v-show="adminMenuOpen" id="admin-menu-links" class="site-dropdown__links" role="group" aria-labelledby="admin-menu-toggle">
                  <RouterLink class="site-dropdown__link" to="/admin/users" active-class="site-dropdown__link--active">所有使用者</RouterLink>
                  <RouterLink class="site-dropdown__link site-dropdown__link--spread" to="/admin/enrollments" active-class="site-dropdown__link--active">
                    在學驗證
                    <span v-if="pendingEnrollmentCount > 0" class="site-nav__badge" :aria-label="`${pendingEnrollmentCount} 位待審`">{{ pendingEnrollmentCount }}</span>
                  </RouterLink>
                  <RouterLink class="site-dropdown__link" to="/admin/groups" active-class="site-dropdown__link--active">所有群組</RouterLink>
                  <RouterLink class="site-dropdown__link" to="/admin/projects" active-class="site-dropdown__link--active">所有專案</RouterLink>
                </div>
              </Transition>
            </div>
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
.site-dropdown { position: relative; display: flex; align-items: stretch; }
.site-dropdown__toggle { border-inline: 0; border-top: 0; border-radius: 0; padding-inline: 0; background: transparent; }
.site-dropdown__arrow { width: 7px; height: 7px; margin-inline: 2px; border-top: 2px solid currentColor; border-right: 2px solid currentColor; transform: translateY(-2px) rotate(135deg); }
.site-dropdown__toggle[aria-expanded="true"] .site-dropdown__arrow { transform: translateY(2px) rotate(-45deg); }
.site-dropdown__links { position: absolute; inset-block-start: 100%; inset-inline-start: 0; display: grid; min-width: max(100%, 176px); gap: 2px; padding: 6px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); box-shadow: var(--ui-shadow); }
.site-dropdown__link { display: flex; align-items: center; min-height: 44px; padding: 5px 12px; border-radius: var(--ui-radius); color: var(--ui-text); font-size: 14px; font-weight: 650; text-decoration: none; white-space: nowrap; }
.site-dropdown__link:hover { background: var(--ui-subtle); }
.site-dropdown__link--active, .site-dropdown__link--active:hover { background: var(--ui-accent-soft); color: var(--ui-accent); }
.site-dropdown__links .site-dropdown__link:focus-visible { outline-color: var(--ui-accent); }

@media (prefers-reduced-motion: no-preference) {
  .dropdown-reveal-enter-active { transition: opacity 150ms ease, transform 150ms ease; }
  .dropdown-reveal-enter-from { opacity: 0; transform: translateY(-4px); }
}

.site-dropdown__link--spread { justify-content: space-between; gap: 8px; }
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
  .site-dropdown { display: grid; }
  .site-dropdown__toggle { justify-content: space-between; }
  .site-dropdown__links { position: static; min-width: 0; margin: 4px 0 0 12px; box-shadow: none; }
  .site-account { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px 8px 0; border-top: 1px solid #ffffff40; }
  .site-account__user { max-width: none; }
  .site-account__logout { min-height: 44px; }
}

@media (max-width: 720px) {
  .layout__content { padding: 22px 16px 48px; }
}
</style>
