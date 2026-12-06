<script setup lang="ts">
import { computed, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";

import { NCCU_ORGANIZATION, SUSPEND_REASON_LABELS, USER_STATUS_LABELS } from "@/modules/admin/constants";
import type { AdminUserRow, AdminUserStatus } from "@/modules/admin/types/admin.types";
import OrganizationCombobox from "@/shared/components/OrganizationCombobox.vue";
import { fullTextTitle, truncateText } from "@/shared/utils/format";
import { rankOrganizations } from "@/shared/utils/organization";

const props = defineProps<{
  users: AdminUserRow[];
  linkTo: (user: AdminUserRow) => RouteLocationRaw;
}>();

defineSlots<{ action(props: { user: AdminUserRow }): unknown }>();

const isExternal = (user: AdminUserRow): boolean => user.account_type === "external";
// 校外人士沒有編號；校內人員單位一律是政治大學
const idOf = (user: AdminUserRow): string => (isExternal(user) ? "校外" : user.campus_id || "—");
const organizationOf = (user: AdminUserRow): string =>
  isExternal(user) ? user.organization || "—" : NCCU_ORGANIZATION;

// 搜尋條件：輸入中的是 draft，按下搜尋才套用到 applied
type StatusFilter = "" | AdminUserStatus;
interface SearchFilters {
  name: string;
  id: string;
  organization: string;
  status: StatusFilter;
}

const emptyFilters = (): SearchFilters => ({ name: "", id: "", organization: "", status: "" });
const draft = ref<SearchFilters>(emptyFilters());
const applied = ref<SearchFilters>(emptyFilters());

const handleSearch = (): void => {
  applied.value = { ...draft.value };
};

// 目前清單中所有單位，人數多的排前面（人數只用來排序，不顯示）
const organizationOptions = computed(() =>
  rankOrganizations(props.users.map(organizationOf).filter((organization) => organization !== "—"))
);

const includes = (text: string, keyword: string): boolean =>
  !keyword || text.toLowerCase().includes(keyword.toLowerCase());

const filteredUsers = computed(() => {
  const name = applied.value.name.trim();
  const id = applied.value.id.trim();
  const organization = applied.value.organization.trim();
  const { status } = applied.value;
  return props.users.filter(
    (user) =>
      includes(user.name, name) &&
      includes(idOf(user), id) &&
      includes(organizationOf(user), organization) &&
      (!status || user.status === status)
  );
});
</script>

<template>
  <div class="user-table">
    <form class="search-bar" role="search" @submit.prevent="handleSearch">
      <input v-model="draft.name" type="text" placeholder="姓名" aria-label="姓名" />
      <input v-model="draft.id" type="text" placeholder="人員編號" aria-label="人員編號" />
      <!-- 點開列出前五大單位，打字從全部單位找，也可以輸入清單外的單位 -->
      <OrganizationCombobox v-model="draft.organization" :options="organizationOptions" placeholder="所屬單位" />
      <select v-model="draft.status" aria-label="狀態">
        <option value="">全部狀態</option>
        <option v-for="(label, value) in USER_STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
      </select>
      <button class="search-bar__submit" type="submit">搜尋</button>
    </form>

    <div class="user-table__scroll">
      <table>
        <thead>
          <tr>
            <th>姓名</th>
            <th>人員編號</th>
            <th>所屬單位</th>
            <th>Email</th>
            <th>狀態</th>
            <th class="user-table__action">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in filteredUsers" :key="user.user_id">
            <td :title="fullTextTitle(user.name)">
              <!-- 停權帳號已軟刪除，沒有詳細頁 -->
              <span v-if="user.status === 'suspended'" class="user-table__name">{{ truncateText(user.name) }}</span>
              <RouterLink v-else class="user-table__name user-table__name--link" :to="linkTo(user)">
                {{ truncateText(user.name) }}
              </RouterLink>
            </td>
            <td :title="fullTextTitle(idOf(user))">{{ truncateText(idOf(user)) }}</td>
            <td :title="fullTextTitle(organizationOf(user))">{{ truncateText(organizationOf(user)) }}</td>
            <td>{{ user.email }}</td>
            <td>
              <span class="status" :class="`status--${user.status}`">{{ USER_STATUS_LABELS[user.status] }}</span>
              <span v-if="user.suspend_reason" class="user-table__reason">{{ SUSPEND_REASON_LABELS[user.suspend_reason] }}</span>
            </td>
            <td class="user-table__action">
              <div class="user-table__buttons"><slot name="action" :user="user" /></div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="filteredUsers.length === 0" class="user-table__empty">沒有符合的使用者</p>
  </div>
</template>

<style scoped>
.user-table {
  display: grid;
  gap: 16px;
}

.search-bar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 1.4fr) minmax(0, 1fr) auto;
  gap: 8px;
}

.search-bar input,
.search-bar select {
  min-width: 0;
  min-height: 38px;
  border: 1px solid #000;
  padding: 0 10px;
  background: #fff;
  color: #000;
  font: inherit;
  font-size: 14px;
  outline: none;
}

/* 換掉瀏覽器預設箭頭，和所屬單位欄位的箭頭一致 */
.search-bar select {
  appearance: none;
  padding-right: 32px;
  background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' width='12' height='12'%3E%3Cpath d='M2 4l4 4 4-4' fill='none' stroke='%23000' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 12px center;
}

.search-bar input:focus,
.search-bar select:focus {
  box-shadow: inset 0 0 0 1px #000;
}

.search-bar__submit {
  min-height: 38px;
  border: 1px solid #000;
  padding: 0 20px;
  background: #000;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.search-bar__submit:hover {
  background: #fff;
  color: #000;
}

/* 窄螢幕改成兩欄，搜尋按鈕獨佔一列 */
@media (max-width: 720px) {
  .search-bar {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .search-bar__submit {
    grid-column: 1 / -1;
  }
}

.user-table__scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  border-top: 2px solid #000;
  font-size: 14px;
}

th,
td {
  padding: 14px 12px 14px 0;
  border-bottom: 1px solid #000;
  text-align: left;
  vertical-align: middle;
  white-space: nowrap;
}

th {
  font-weight: 700;
}

.user-table__name {
  font-size: 15px;
  font-weight: 700;
}

.user-table__name--link {
  color: #000;
  text-decoration: none;
}

.user-table__name--link:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

/* 每一列固定高度：14px 上下留白 + 30px 按鈕 */
tbody td {
  height: 58px;
  box-sizing: border-box;
}

.user-table__action {
  padding-right: 0;
  text-align: right;
}

.user-table__buttons {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.status {
  display: inline-block;
  padding: 2px 8px;
  border: 1px solid currentColor;
  font-weight: 700;
}

/* 停權原因接在狀態後面，不換行，列高才不會變 */
.user-table__reason {
  margin-left: 6px;
  color: #777;
  font-size: 13px;
}

.status--active {
  color: #286133;
}

.status--suspended {
  color: #c00;
}

.user-table__empty {
  margin: 0;
  color: #777;
  font-size: 14px;
}
</style>
