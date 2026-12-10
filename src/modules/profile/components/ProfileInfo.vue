<script setup lang="ts">
import { computed } from "vue";

import type { AuthUser } from "@/modules/auth/types/auth.types";
import { toFullEmail } from "@/modules/auth/utils/email";
import { ROLE_LABELS } from "@/modules/profile/constants";
import { formatTaipeiDate } from "@/shared/utils/date";

const props = defineProps<{ user: AuthUser }>();

const roleLabel = computed(() => ROLE_LABELS[props.user.role ?? ""] ?? props.user.role ?? "—");
// 只有學生有學號與在學驗證；下次驗證日是該民國年的 9/1
const enrollment = computed(() => (props.user.enrollment?.is_student ? props.user.enrollment : null));
// 校外帳號：所屬單位與使用期限
const isExternal = computed(() => props.user.account_type === "external");
const nextVerifyText = computed(() =>
  enrollment.value?.window_start ? formatTaipeiDate(enrollment.value.window_start) : ""
);
</script>

<template>
  <div class="profile">
    <RouterLink class="back-link" to="/workspace/projects" aria-label="返回首頁">
      <span aria-hidden="true">←</span> 返回
    </RouterLink>
    <div class="profile__header">
      <div>
        <p class="profile__eyebrow">帳號</p>
        <h1>個人資料</h1>
      </div>

      <div class="profile__actions">
        <RouterLink v-if="enrollment && enrollment.state !== 'active'" class="button" :to="{ name: 'enrollment-verify' }">
          在學驗證
        </RouterLink>
        <RouterLink class="button button--primary" :to="{ name: 'profile-edit' }">修改密碼</RouterLink>
      </div>
    </div>

    <dl class="profile__list">
      <div class="profile__row">
        <dt>姓名</dt>
        <dd>{{ user.name }}</dd>
      </div>
      <div class="profile__row">
        <dt>電子郵件</dt>
        <dd>{{ toFullEmail(user.email) || "—" }}</dd>
      </div>
      <template v-if="isExternal">
        <div class="profile__row">
          <dt>所屬單位</dt>
          <dd>{{ user.organization || "—" }}</dd>
        </div>
        <div class="profile__row">
          <dt>使用期限</dt>
          <dd>{{ user.valid_until ? `${formatTaipeiDate(user.valid_until)} 到期（需延長請聯絡管理員）` : "—" }}</dd>
        </div>
      </template>
      <template v-if="enrollment">
        <div class="profile__row">
          <dt>學號</dt>
          <dd>{{ enrollment.campus_id }}</dd>
        </div>
        <div class="profile__row">
          <dt>下次在學驗證</dt>
          <dd>{{ nextVerifyText }} 起（需上傳在學證明）</dd>
        </div>
      </template>
      <div class="profile__row">
        <dt>角色</dt>
        <dd>
          <span class="profile__role" :class="`profile__role--${user.role}`">{{ roleLabel }}</span>
        </dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.profile {
  display: grid;
  gap: 24px;
  max-width: 640px;
}

.profile__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
}

.profile__actions {
  display: flex;
  gap: 8px;
}

.button {
  border-radius: var(--ui-radius);
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: 8px 16px;
  border: 1px solid var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.button--primary {
  background: var(--ui-action);
  color: #fff;
}

.button:hover {
  background: var(--ui-action);
  color: #fff;
}

.button--primary:hover {
  background: var(--ui-panel);
  color: var(--ui-text);
}

.profile__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

.back-link {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ui-text);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.back-link span {
  font-size: 18px;
  line-height: 1;
}

.back-link:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

h1 {
  margin: 0;
}

.profile__list {
  margin: 8px 0 0;
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
}

.profile__row {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  align-items: stretch;
  min-height: 50px;
  border-bottom: 1px solid var(--ui-divider);
}

.profile__row:last-child { border-bottom: 0; }
.profile__row :is(dt, dd) { align-content: center; padding: 12px 16px; }

.profile__row dt {
  background: var(--ui-accent-soft);
  color: var(--ui-text);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.12em;
}

.profile__row dd {
  margin: 0;
  font-size: 16px;
  overflow-wrap: anywhere;
}

.profile__role {
  border-radius: var(--ui-radius-pill);
  display: inline-block;
  padding: 4px 10px;
  border: 1px solid var(--ui-border);
  font-size: 14px;
  font-weight: 700;
}

.profile__role--admin,
.profile__role--db_editor {
  background: var(--ui-action);
  color: #fff;
}

@media (max-width: 560px) {
  .profile__row {
    grid-template-columns: 1fr;
  }
}
</style>
