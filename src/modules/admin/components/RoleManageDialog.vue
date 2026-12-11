<script setup lang="ts">
import { ref } from "vue";

import { searchUsers } from "@/modules/admin/api/admin.api";
import { ADD_ALLOWED_ROLES, toAdminErrorMessage } from "@/modules/admin/constants";
import type { AdminUser, ManagedRole, RoleAction, UserRole } from "@/modules/admin/types/admin.types";
import { ROLE_LABELS } from "@/modules/profile/constants";
import MemberTable from "@/modules/workspace/components/MemberTable.vue";
import BaseModal from "@/shared/components/BaseModal.vue";

const props = defineProps<{
  // 新增 / 移除角色，或停權（停權沒有角色，只能停權一般使用者）
  mode: { kind: "role"; role: ManagedRole; action: RoleAction } | { kind: "suspend" };
  roleOf: Map<string, UserRole>;
  currentUserId?: string;
  feedback: { text: string; error: boolean } | null;
}>();

const emit = defineEmits<{ close: []; select: [user: AdminUser] }>();

const ACTION_LABELS: Record<RoleAction, string> = { add: "新增", remove: "移除" };

const title =
  props.mode.kind === "suspend" ? "停權使用者" : `${ACTION_LABELS[props.mode.action]}${ROLE_LABELS[props.mode.role]}`;
const buttonLabel = props.mode.kind === "suspend" ? "停權" : ACTION_LABELS[props.mode.action];
const danger = props.mode.kind === "suspend" || props.mode.action === "remove";

const keyword = ref("");
const results = ref<AdminUser[]>([]);
const searching = ref(false);
const searched = ref(false);
const searchError = ref("");

const handleSearch = async (): Promise<void> => {
  const search = keyword.value.trim();
  if (!search) return;

  searching.value = true;
  searchError.value = "";

  try {
    const { users } = await searchUsers(search);
    results.value = users;
    searched.value = true;
  } catch (err) {
    searchError.value = toAdminErrorMessage(err);
  } finally {
    searching.value = false;
  }
};

// 搜尋結果沒有角色，用所有使用者清單對照
const statusOf = (user: AdminUser): { actionable: boolean; note: string } => {
  const role = props.roleOf.get(user.user_id);
  const roleLabel = role ? ROLE_LABELS[role] : "";

  // 停權只限一般使用者；管理員、資料庫編輯者要先到各自的分頁移除權限
  if (props.mode.kind === "suspend") {
    if (user.user_id === props.currentUserId) return { actionable: false, note: "無法停權自己" };
    if (role && role !== "normal") return { actionable: false, note: `${roleLabel}・需先移除權限` };
    return { actionable: role === "normal", note: roleLabel };
  }

  const { role: target, action } = props.mode;
  const roleName = ROLE_LABELS[target];
  if (action === "add") {
    if (role === target) return { actionable: false, note: `已是${roleName}` };
    return { actionable: !!role && ADD_ALLOWED_ROLES[target].includes(role), note: roleLabel };
  }

  if (role !== target) return { actionable: false, note: `非${roleName}` };
  if (user.user_id === props.currentUserId) return { actionable: false, note: "無法移除自己" };
  return { actionable: true, note: roleLabel };
};
</script>

<template>
  <BaseModal :open="true">
    <div class="manage" role="dialog" aria-modal="true" :aria-label="title">
      <div class="manage__header">
        <h2>{{ title }}</h2>
        <button class="manage__close" type="button" aria-label="關閉" @click="emit('close')">✕</button>
      </div>

      <form class="search-form" @submit.prevent="handleSearch">
        <input v-model="keyword" type="search" placeholder="輸入姓名或人員編號" aria-label="搜尋使用者" />
        <button class="button button--primary" type="submit" :disabled="searching || !keyword.trim()">
          {{ searching ? "搜尋中..." : "搜尋" }}
        </button>
      </form>

      <p v-if="searchError" class="manage__message manage__message--error" role="alert">{{ searchError }}</p>
      <p
        v-if="feedback"
        class="manage__message"
        :class="{ 'manage__message--error': feedback.error }"
        role="status"
      >
        {{ feedback.text }}
      </p>

      <div v-if="searched" class="manage__results">
        <MemberTable :users="results" empty-text="找不到符合的使用者">
          <template #action="{ user }">
            <span class="muted">{{ statusOf(user).note }}</span>
            <button
              v-if="statusOf(user).actionable"
              class="button"
              :class="{ 'button--danger': danger }"
              type="button"
              @click="emit('select', user)"
            >
              {{ buttonLabel }}
            </button>
          </template>
        </MemberTable>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped>
.manage {
  display: grid;
  gap: 18px;
  width: min(560px, calc(100vw - 72px));
}

.manage__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
}

.manage__close {
  border: 0;
  background: transparent;
  font-size: 18px;
  cursor: pointer;
}

.search-form {
  display: flex;
  gap: 12px;
}

.search-form input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--ui-border);
  padding: 10px 14px;
  font: inherit;
  font-size: 15px;
  outline: none;
}

.search-form input:focus {
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.manage__results {
  max-height: 50vh;
  overflow-y: auto;
}

.manage__message {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.manage__message--error {
  color: var(--ui-danger);
  font-weight: 400;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 8px 16px;
  border: 1px solid var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.button--primary {
  background: var(--ui-action);
  color: #fff;
}

.button--primary:hover:not(:disabled) {
  background: var(--ui-panel);
  color: var(--ui-text);
}

.button--danger {
  border-color: var(--ui-danger);
  color: var(--ui-danger);
}

.button--danger:hover:not(:disabled) {
  background: var(--ui-danger);
  color: #fff;
}

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.muted {
  color: var(--ui-text-muted);
  font-size: 14px;
}
</style>
