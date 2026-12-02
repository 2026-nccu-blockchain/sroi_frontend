<script setup lang="ts">
import { computed, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";

import { NCCU_ORGANIZATION, SUSPEND_REASON_LABELS, USER_STATUS_LABELS } from "@/modules/admin/constants";
import type { AdminUserRow } from "@/modules/admin/types/admin.types";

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

const search = ref("");
const filteredUsers = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return props.users;
  return props.users.filter((user) =>
    [user.name, idOf(user), organizationOf(user), user.email].some((text) => text.toLowerCase().includes(keyword))
  );
});
</script>

<template>
  <div class="user-table">
    <div class="search-bar">
      <input v-model="search" type="search" placeholder="搜尋姓名、編號、單位或 email..." aria-label="搜尋使用者" />
    </div>

    <div class="user-table__scroll">
      <table>
        <thead>
          <tr>
            <th>姓名</th>
            <th>編號</th>
            <th>所屬單位</th>
            <th>Email</th>
            <th>狀態</th>
            <th class="user-table__action">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in filteredUsers" :key="user.user_id">
            <td>
              <!-- 停權帳號已軟刪除，沒有詳細頁 -->
              <span v-if="user.status === 'suspended'" class="user-table__name">{{ user.name }}</span>
              <RouterLink v-else class="user-table__name user-table__name--link" :to="linkTo(user)">
                {{ user.name }}
              </RouterLink>
            </td>
            <td>{{ idOf(user) }}</td>
            <td>{{ organizationOf(user) }}</td>
            <td class="user-table__email">{{ user.email }}</td>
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
  border-bottom: 1px solid #000;
  padding-bottom: 10px;
}

.search-bar input {
  width: 100%;
  border: 0;
  padding: 8px 0;
  font: inherit;
  font-size: 15px;
  outline: none;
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

.user-table__email {
  white-space: normal;
  overflow-wrap: anywhere;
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

.user-table__reason {
  display: block;
  margin-top: 4px;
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
