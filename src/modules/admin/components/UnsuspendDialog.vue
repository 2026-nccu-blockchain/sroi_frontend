<script setup lang="ts">
import { computed, ref } from "vue";

import type { AdminUserRow } from "@/modules/admin/types/admin.types";
import BaseModal from "@/shared/components/BaseModal.vue";

const YEAR_OPTIONS = [1, 2, 3, 4];

const props = defineProps<{
  user: AdminUserRow;
  loading?: boolean;
}>();

const emit = defineEmits<{ confirm: [years: number | undefined]; cancel: [] }>();

// 校外帳號已過使用期限：解除停權時要一併延長，後端才會恢復
const needsExtension = computed(
  () =>
    props.user.account_type === "external" &&
    (!props.user.valid_until || new Date(props.user.valid_until).getTime() <= Date.now())
);
const enrollmentExpired = computed(() => props.user.suspend_reason === "enrollment_expired");
const years = ref(1);

const onConfirm = (): void => emit("confirm", needsExtension.value ? years.value : undefined);
</script>

<template>
  <BaseModal :open="true">
    <div class="unsuspend" role="alertdialog" aria-modal="true" aria-label="解除停權">
      <h2>解除停權</h2>
      <p>確定要解除 {{ user.name }} 的停權嗎？解除後可以再登入，但停權時退出的群組不會自動加回。</p>

      <template v-if="needsExtension">
        <p>此帳號已超過使用期限，解除停權時需要一併延長，從今天起算。</p>
        <select v-model.number="years" class="unsuspend__select" :disabled="loading" aria-label="延長年數">
          <option v-for="option in YEAR_OPTIONS" :key="option" :value="option">延長 {{ option }} 年</option>
        </select>
      </template>
      <p v-else-if="enrollmentExpired">此帳號因在學驗證逾期被停權，解除後改為明年 9 月再進行在學驗證。</p>

      <div class="unsuspend__actions">
        <button class="button" type="button" :disabled="loading" @click="emit('cancel')">取消</button>
        <button class="button button--primary" type="button" :disabled="loading" @click="onConfirm">
          {{ loading ? "處理中..." : "解除停權" }}
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped>
.unsuspend {
  display: grid;
  gap: 16px;
  max-width: 360px;
}

h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
}

p {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
}

.unsuspend__select {
  border: 1px solid var(--ui-border);
  padding: 8px 10px;
  background: var(--ui-panel);
  font: inherit;
  font-size: 14px;
}

.unsuspend__actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.button {
  min-height: 40px;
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

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
