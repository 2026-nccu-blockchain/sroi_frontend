<script setup lang="ts">
import { reactive, watch } from "vue";

import BaseModal from "@/shared/components/BaseModal.vue";
import DateInput from "@/shared/components/DateInput.vue";
import { proxyCurrencies } from "@/modules/proxy-variables/api/financialProxy.api";
import { lastCompletedExchangeMonth } from "@/modules/proxy-variables/exchangeRate";
import type { ProjectCostPayload } from "@/modules/workspace/types/workspace.types";

const props = defineProps<{
  open: boolean;
  // 沒帶就是新增
  cost?: ProjectCostPayload | null;
  loading?: boolean;
  error?: string;
}>();

const emit = defineEmits<{ submit: [payload: ProjectCostPayload]; cancel: [] }>();

const form = reactive<ProjectCostPayload>({
  name: "", price: 0, quantity: 1, funding_source: "", currency: "TWD", exchange_rate_month: null
});
const maxMonth = lastCompletedExchangeMonth();

// 每次打開都重設成目前要編輯的成本
watch(() => props.open, (open) => {
  if (!open) return;
  form.name = props.cost?.name ?? "";
  form.price = Number(props.cost?.price ?? 0);
  form.quantity = Number(props.cost?.quantity ?? 1);
  form.funding_source = props.cost?.funding_source ?? "";
  form.currency = props.cost?.currency ?? "TWD";
  form.exchange_rate_month = form.currency === "TWD" ? null : props.cost?.exchange_rate_month ?? null;
}, { immediate: true });

const submit = (): void => {
  const name = form.name.trim();
  if (!name || (form.currency !== "TWD" && !form.exchange_rate_month)) return;
  const month = form.currency === "TWD"
    ? props.cost?.currency === "TWD" ? props.cost.exchange_rate_month : null
    : form.exchange_rate_month;
  emit("submit", {
    name,
    price: Math.max(0, Number(form.price) || 0),
    currency: form.currency,
    exchange_rate_month: month,
    quantity: Math.max(1, Math.round(Number(form.quantity) || 1)),
    funding_source: form.funding_source.trim()
  });
};
</script>

<template>
  <BaseModal :open="open">
    <form class="cost-dialog" role="dialog" aria-modal="true" :aria-label="cost ? '修改成本' : '新增成本'" @submit.prevent="submit">
      <h2>{{ cost ? "修改成本" : "新增成本" }}</h2>
      <label class="field">項目（年／月）
        <input v-model="form.name" maxlength="255" placeholder="例：場地租借 2026/12" required />
      </label>
      <div class="field-row">
        <label class="field">原幣單價<input v-model.number="form.price" type="number" min="0" step="0.01" required /></label>
        <label class="field">幣別
          <select v-model="form.currency">
            <option v-for="(label, code) in proxyCurrencies" :key="code" :value="code">{{ label }}（{{ code }}）</option>
          </select>
        </label>
      </div>
      <div class="field-row">
        <label class="field">個數<input v-model.number="form.quantity" type="number" min="1" step="1" required /></label>
        <label v-if="form.currency !== 'TWD'" class="field">匯率年月
          <DateInput
            v-model="form.exchange_rate_month"
            type="month"
            :max="maxMonth"
            required
          />
        </label>
      </div>
      <small v-if="form.currency !== 'TWD'">儲存專案時以所選月份的平均匯率換算成新臺幣。</small>
      <small v-else>新臺幣直接以原金額計入成本。</small>
      <label class="field">經費來源<input v-model="form.funding_source" maxlength="255" placeholder="例：教育部補助（選填）" /></label>
      <p v-if="error" class="cost-dialog__error">{{ error }}</p>
      <div class="cost-dialog__actions">
        <button class="button" type="button" :disabled="loading" @click="emit('cancel')">取消</button>
        <button class="button button--primary" type="submit" :disabled="loading || !form.name.trim()">
          {{ loading ? "儲存中..." : cost ? "確定修改" : "新增" }}
        </button>
      </div>
    </form>
  </BaseModal>
</template>

<style scoped>
.cost-dialog { display: grid; gap: 16px; width: min(420px, calc(100vw - 72px)); }
h2 { margin: 0; font-size: 17px; font-weight: 700; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.field { display: grid; gap: 7px; color: var(--ui-text-muted); font-size: 14px; font-weight: 700; }
.field > input, .field > select, .field > .date-input { width: 100%; min-width: 0; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 11px 12px; background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; }
.field > input:focus, .field > select:focus, .field > .date-input:focus-within { border-color: var(--ui-accent); }
.cost-dialog__error { margin: 0; color: var(--ui-danger); font-size: 14px; }
.cost-dialog__actions { display: flex; justify-content: flex-end; gap: 12px; }
.button { min-height: 40px; padding: 8px 16px; border: 1px solid var(--ui-border); background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
.button--primary { background: var(--ui-action); color: #fff; }
.button:disabled { opacity: .5; cursor: not-allowed; }

@media (max-width: 420px) {
  .field-row { grid-template-columns: minmax(0, 1fr); }
  .field > input, .field > select, .field > .date-input { min-height: 44px; font-size: 16px; }
  .cost-dialog__actions .button { min-height: 44px; }
}
</style>
