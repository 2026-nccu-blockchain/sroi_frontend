<script setup lang="ts">
import { onMounted, ref } from "vue";

import { getPendingEnrollments } from "@/modules/admin/api/admin.api";
import { usePendingEnrollmentCount } from "@/modules/admin/composables/usePendingEnrollmentCount";
import { toAdminErrorMessage } from "@/modules/admin/constants";
import type { PendingEnrollmentsResponse } from "@/modules/admin/types/admin.types";
import { formatTaipeiDate } from "@/shared/utils/date";
import { fullTextTitle, truncateText } from "@/shared/utils/format";

type PendingUser = PendingEnrollmentsResponse["users"][number];

const users = ref<PendingUser[]>([]);
const loading = ref(false);
const pageError = ref("");
// 載入清單時順便更新側邊欄的待審人數
const { setCount } = usePendingEnrollmentCount();

// 審核在使用者詳細頁進行；帶 from 讓詳細頁的返回連結回到這裡
const reviewLink = (user: PendingUser) => ({
  name: "admin-user-detail",
  params: { userId: user.user_id },
  query: { from: "enrollments" }
});

onMounted(async () => {
  loading.value = true;
  pageError.value = "";
  try {
    users.value = (await getPendingEnrollments()).users;
    setCount(users.value.length);
  } catch (err) {
    pageError.value = toAdminErrorMessage(err);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="admin-enrollments">
    <div>
      <p class="admin-enrollments__eyebrow">管理</p>
      <h1>在學驗證</h1>
    </div>

    <p v-if="loading">載入中...</p>
    <p v-else-if="pageError" class="admin-enrollments__error">{{ pageError }}</p>

    <template v-else>
      <p class="muted">共 {{ users.length }} 份在學證明等待審核，最早上傳的排在前面。</p>

      <div v-if="users.length" class="admin-enrollments__scroll">
        <table>
          <thead>
            <tr>
              <th>姓名</th>
              <th>人員編號</th>
              <th>Email</th>
              <th>上傳時間</th>
              <th class="admin-enrollments__action">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.user_id">
              <td :title="fullTextTitle(user.name)">
                <RouterLink class="admin-enrollments__name" :to="reviewLink(user)">{{ truncateText(user.name) }}</RouterLink>
              </td>
              <td :title="fullTextTitle(user.campus_id)">{{ user.campus_id ? truncateText(user.campus_id) : "—" }}</td>
              <td>{{ user.email }}</td>
              <td>{{ formatTaipeiDate(user.submitted_at) }}</td>
              <td class="admin-enrollments__action">
                <RouterLink class="button button--primary" :to="reviewLink(user)">審核</RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="muted">目前沒有待審核的在學證明。</p>
    </template>
  </section>
</template>

<style scoped>
.admin-enrollments {
  display: grid;
  gap: 22px;
}

.admin-enrollments__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.04em;
}

.admin-enrollments__error {
  margin: 0;
  color: #c00;
}

.muted {
  margin: 0;
  color: #777;
  font-size: 14px;
}

.admin-enrollments__scroll {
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

.admin-enrollments__name {
  color: #000;
  font-size: 15px;
  font-weight: 700;
  text-decoration: none;
}

.admin-enrollments__name:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

/* 每一列固定高度：14px 上下留白 + 30px 按鈕 */
tbody td {
  height: 58px;
  box-sizing: border-box;
}

.admin-enrollments__action {
  padding-right: 0;
  text-align: right;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  padding: 4px 12px;
  border: 1px solid #000;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.button--primary {
  background: #000;
  color: #fff;
}

.button--primary:hover {
  background: #fff;
  color: #000;
}
</style>
