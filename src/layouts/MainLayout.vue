<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";

import { usePendingEnrollmentCount } from "@/modules/admin/composables/usePendingEnrollmentCount";
import { useAuth } from "@/modules/auth/composables/useAuth";
import { ADMIN_ROLES, WORKSPACE_ROLES } from "@/modules/auth/constants";
import { ROLE_LABELS } from "@/modules/profile/constants";
import { confirmLeaveCurrentPage } from "@/shared/composables/useUnsavedChanges";

const router = useRouter();
const { user, logout } = useAuth();
const mobileMenuOpen = ref(false);
const mobileMenuButton = ref<HTMLButtonElement | null>(null);

watch(() => router.currentRoute.value.fullPath, () => { mobileMenuOpen.value = false; });

const closeMobileMenu = (returnFocus = false): void => {
  if (!mobileMenuOpen.value) return;
  mobileMenuOpen.value = false;
  if (returnFocus) mobileMenuButton.value?.focus();
};

const closeMenuWhenFocusLeaves = (event: FocusEvent): void => {
  const sidebar = event.currentTarget as HTMLElement;
  if (!sidebar.contains(event.relatedTarget as Node | null)) closeMobileMenu();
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

// 側邊欄收合狀態記在瀏覽器，重新整理後維持；讀寫失敗（無痕、封鎖儲存）就用預設展開
const SIDEBAR_COLLAPSED_KEY = "sroi_sidebar_collapsed";
const readCollapsed = (): boolean => {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};
const sidebarCollapsed = ref(readCollapsed());
watch(sidebarCollapsed, (collapsed) => {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // 存不了就只在這次瀏覽有效
  }
});
const toggleSidebar = (): void => {
  sidebarCollapsed.value = !sidebarCollapsed.value;
};

const handleLogout = async (): Promise<void> => {
  // 先確認可以離開目前頁面，未儲存提醒按取消就不登出
  if (!(await confirmLeaveCurrentPage())) return;
  logout();
  await router.push({ name: "login" });
};
</script>

<template>
  <div class="layout" :class="{ 'layout--collapsed': sidebarCollapsed }">
    <aside
      class="sidebar"
      :class="{ 'sidebar--menu-open': mobileMenuOpen }"
      @keydown.esc="closeMobileMenu(true)"
      @focusout="closeMenuWhenFocusLeaves"
    >
      <div class="mobile-header">
        <RouterLink class="sidebar__brand" to="/">SROI</RouterLink>
        <button
          ref="mobileMenuButton"
          class="mobile-header__toggle"
          type="button"
          aria-controls="main-sidebar-panel"
          :aria-expanded="mobileMenuOpen"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          <span aria-hidden="true">{{ mobileMenuOpen ? "×" : "☰" }}</span>
          {{ mobileMenuOpen ? "關閉選單" : "選單" }}
        </button>
      </div>
      <button
        class="sidebar__toggle"
        type="button"
        aria-controls="main-sidebar-panel"
        :aria-expanded="!sidebarCollapsed"
        :aria-label="sidebarCollapsed ? '展開選單' : '收起選單'"
        :title="sidebarCollapsed ? '展開選單' : '收起選單'"
        @click="toggleSidebar"
      >
        <span aria-hidden="true">{{ sidebarCollapsed ? "»" : "«" }}</span>
      </button>

      <!-- 內容固定寬度，收合時只是被裁切隱藏，文字與間隔不會跟著寬度變動 -->
      <div id="main-sidebar-panel" class="sidebar__panel">
        <div>
          <RouterLink class="sidebar__brand" to="/">SROI</RouterLink>

          <nav class="sidebar__nav" aria-label="主選單">
            <div v-if="canUseWorkspace" class="sidebar__group">
              <p class="sidebar__label">工作區</p>
              <RouterLink class="sidebar__link" to="/workspace/projects" active-class="sidebar__link--active">
                <span>我的專案</span>
              </RouterLink>
              <RouterLink class="sidebar__link" to="/workspace/groups" active-class="sidebar__link--active">
                <span>我的群組</span>
              </RouterLink>
            </div>

            <div class="sidebar__group">
              <p class="sidebar__label">共用資料庫</p>
              <!-- "/" 是所有路徑的前綴，要用 exact，否則每一頁都會亮 -->
              <RouterLink class="sidebar__link" to="/" exact-active-class="sidebar__link--active">
                <span>專案</span>
              </RouterLink>
              <RouterLink class="sidebar__link" to="/proxy-variables" active-class="sidebar__link--active">
                <span>財務代理變數</span>
              </RouterLink>
            </div>

            <div v-if="isAdmin" class="sidebar__group">
              <p class="sidebar__label">管理</p>
              <RouterLink class="sidebar__link" to="/admin/users" active-class="sidebar__link--active">
                <span>所有使用者</span>
              </RouterLink>
              <RouterLink class="sidebar__link" to="/admin/enrollments" active-class="sidebar__link--active">
                <span>在學驗證</span>
                <span
                  v-if="pendingEnrollmentCount > 0"
                  class="sidebar__badge"
                  :aria-label="`${pendingEnrollmentCount} 位待審`"
                >
                  {{ pendingEnrollmentCount }}
                </span>
              </RouterLink>
              <RouterLink class="sidebar__link" to="/admin/groups" active-class="sidebar__link--active">
                <span>所有群組</span>
              </RouterLink>
              <RouterLink class="sidebar__link" to="/admin/projects" active-class="sidebar__link--active">
                <span>所有專案</span>
              </RouterLink>
            </div>
          </nav>
        </div>

        <div class="sidebar__account">
          <p class="sidebar__label">角色權限：{{ roleLabel }}</p>
          <RouterLink class="sidebar__user" to="/profile">{{ user?.campus_id }} {{ user?.name }}</RouterLink>
          <button class="sidebar__auth-action" type="button" @click="handleLogout">登出</button>
        </div>
      </div>
    </aside>

    <main class="layout__content">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.layout {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  transition: grid-template-columns 0.2s ease;
}

/* 收合後側邊欄只留展開按鈕，工作區跟著變寬 */
.layout--collapsed {
  grid-template-columns: 56px minmax(0, 1fr);
}

.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow: hidden;
  border-right: 1px solid #000;
  background: #fff;
  color: #000;
}

.sidebar__toggle {
  position: absolute;
  top: 31px;
  right: 14px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid #000;
  padding: 0;
  background: #fff;
  color: #000;
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.sidebar__toggle:hover {
  background: #000;
  color: #fff;
}

/* 固定 240px 寬，收合時被 .sidebar 裁切並隱藏，不會重新排版 */
.sidebar__panel {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 240px;
  height: 100%;
  padding: 30px 24px;
  overflow-y: auto;
  transition: opacity 0.15s ease, visibility 0.15s ease;
}

.layout--collapsed .sidebar__panel {
  opacity: 0;
  visibility: hidden;
}

.sidebar__brand {
  display: inline-block;
  margin-bottom: 24px;
  color: inherit;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-decoration: none;
}

.sidebar__nav {
  display: grid;
  gap: 20px;
}

.sidebar__group,
.sidebar__account {
  display: grid;
  gap: 2px;
}

/* 帳號區和選單用一條線分開 */
.sidebar__account {
  margin-top: 24px;
  border-top: 1px solid #000;
  padding-top: 16px;
}

.sidebar__label {
  margin: 0 0 6px;
  white-space: nowrap;
  color: #777;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

/* 不畫框線，左右多出的 padding 用負 margin 抵銷，文字仍和標題對齊 */
.sidebar__link {
  display: flex;
  align-items: center;
  min-height: 36px;
  margin: 0 -10px;
  padding: 0 10px;
  color: #000;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
  transition: background 0.12s ease;
}

.sidebar__link:hover {
  background: #f2f2f2;
}

.sidebar__link--active,
.sidebar__link--active:hover {
  background: #000;
  color: #fff;
  font-weight: 700;
}

/* 待審人數；紅底在目前所在頁的黑底連結上也看得清楚 */
.sidebar__badge {
  margin-left: auto;
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 10px;
  background: #c00;
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
}

.sidebar__user {
  margin: 0 0 12px;
  overflow-wrap: anywhere;
  color: #000;
  font-size: 15px;
  line-height: 1.5;
  letter-spacing: 0.06em;
  text-decoration: none;
}

.sidebar__user:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.sidebar__auth-action {
  justify-self: start;
  margin: 0 40px 0 0;
  border: 0;
  border-bottom: 1px solid #000;
  padding: 3px 0;
  background: transparent;
  color: #000;
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}

.layout__content {
  min-width: 0;
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  /* 上方固定 30px，跟側邊欄的 SROI 對齊；下方留白不變（GroupDetail 成員欄高度有用到） */
  padding: 30px clamp(20px, 5vw, 72px) clamp(40px, 7vw, 88px);
}

.mobile-header { display: none; }

@media (max-width: 720px) {
  .layout { display: block; }
  .layout__content { padding: 22px 16px 48px; }

  .sidebar {
    position: sticky;
    z-index: 30;
    height: auto;
    overflow: visible;
    border-right: 0;
    border-bottom: 1px solid #ddd;
  }

  .mobile-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 60px;
    padding: 8px 16px;
  }

  .mobile-header .sidebar__brand { margin: 0; }

  .mobile-header__toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 12px;
    border: 1px solid #ccc;
    border-radius: 8px;
    background: #fff;
    color: #111;
    font-weight: 650;
  }

  .mobile-header__toggle span { font-size: 18px; line-height: 1; }
  .sidebar__toggle, .sidebar__panel, .sidebar__panel .sidebar__brand { display: none; }

  .sidebar--menu-open .sidebar__panel {
    position: absolute;
    inset: 100% 0 auto auto;
    display: flex;
    width: min(100%, 360px);
    height: auto;
    max-height: calc(100dvh - 68px);
    padding: 18px 16px;
    border: 1px solid #ddd;
    border-radius: 0 0 12px 12px;
    background: #fff;
    box-shadow: 0 12px 28px #0002;
    opacity: 1;
    visibility: visible;
  }

  .sidebar__nav { gap: 14px; }
  .sidebar__account { margin-top: 16px; border-top-color: #ddd; }
  .sidebar__link, .sidebar__user, .sidebar__auth-action {
    display: flex;
    align-items: center;
    min-height: 44px;
    margin: 0;
    border-radius: 6px;
  }

  .sidebar__auth-action { padding: 0 12px; border: 1px solid #ddd; }
}
</style>
