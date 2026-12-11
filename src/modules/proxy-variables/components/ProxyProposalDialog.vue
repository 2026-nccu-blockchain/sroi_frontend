<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import DateInput from "@/shared/components/DateInput.vue";
import { toMonthValue } from "@/shared/utils/date";
import {
  createFinancialProxy,
  proxyCurrencies,
  updateFinancialProxy,
  type FinancialProxy,
  type FinancialProxyInput
} from "../api/financialProxy.api";
import { lastCompletedExchangeMonth } from "../exchangeRate";
import { formatProxyName } from "../format";

const props = defineProps<{ proposal?: FinancialProxy }>();
const emit = defineEmits<{
  close: [];
  submitted: [FinancialProxy];
}>();
const dialog = ref<HTMLDialogElement | null>(null);
const doneButton = ref<HTMLButtonElement | null>(null);
const form = ref<FinancialProxyInput>({
  name: props.proposal?.name ?? "",
  value: props.proposal?.value ?? "",
  currency: props.proposal?.currency ?? "TWD",
  note: props.proposal?.note ?? "",
  default_exchange_rate_month: props.proposal?.default_exchange_rate_month ?? null
});
const currentMonth = toMonthValue(new Date());
const maxExchangeMonth = lastCompletedExchangeMonth();
const submitted = ref<FinancialProxy | null>(null);
const saving = ref(false);
const error = ref("");

onMounted(() => dialog.value?.showModal());

const submit = async (): Promise<void> => {
  if (saving.value) return;
  const name = form.value.name.trim();
  const value = form.value.value.trim();
  const note = form.value.note.trim();
  if (!name) {
    error.value = "請輸入名稱。";
    return;
  }
  if (!/^[+-]?(?:\d{1,14}(?:\.\d{0,4})?|\.\d{1,4})$/.test(value)) {
    error.value = "請輸入有效金額，整數最多 14 位，小數最多 4 位。";
    return;
  }
  if (!form.value.default_exchange_rate_month) {
    error.value = "請填寫資料年月。";
    return;
  }
  if (!note) {
    error.value = "請填寫來源或備註。";
    return;
  }

  const data = {
    ...form.value,
    name,
    value,
    note
  };
  saving.value = true;
  error.value = "";
  try {
    const result = props.proposal
      ? await updateFinancialProxy(props.proposal.proxy_id, data)
      : await createFinancialProxy(data);
    submitted.value = result;
    emit("submitted", result);
    await nextTick();
    doneButton.value?.focus();
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "送審失敗，請稍後再試。";
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <dialog ref="dialog" class="proposal-dialog" aria-labelledby="proposal-dialog-title"
    @cancel="saving && $event.preventDefault()" @close="emit('close')">
    <header class="proposal-header">
      <h2 id="proposal-dialog-title">
        {{ submitted ? "已送出審核" : proposal ? "修改財務代理變數" : "新增財務代理變數" }}
      </h2>
      <button type="button" class="close-button" aria-label="關閉" :disabled="saving" @click="dialog?.close()">×</button>
    </header>

    <section v-if="submitted" class="confirmation">
      <p role="status"><strong>{{ formatProxyName(submitted) }}</strong> 正在等待審核。通過後就會出現在 SROI 的選項中。</p>
      <RouterLink :to="{ name: 'proxy-variables', query: { tab: 'mine' } }" @click="dialog?.close()">查看我的申請</RouterLink>
      <footer><button ref="doneButton" type="button" class="primary" @click="dialog?.close()">完成</button></footer>
    </section>

    <form v-else @submit.prevent="submit">
      <label>名稱
        <input v-model="form.name" maxlength="255" required autofocus placeholder="例：課後輔導鐘點費" />
      </label>
      <div class="amount-fields">
        <label>原幣金額
          <input v-model="form.value" inputmode="decimal" maxlength="20" required />
        </label>
        <label>幣別
          <select v-model="form.currency">
            <option v-for="(label, code) in proxyCurrencies" :key="code" :value="code">{{ label }}（{{ code }}）</option>
          </select>
        </label>
      </div>
      <label>資料年月
        <DateInput
          v-model="form.default_exchange_rate_month"
          type="month"
          :max="form.currency === 'TWD' ? currentMonth : maxExchangeMonth"
          :disabled="saving"
          required
        />
        <small v-if="form.currency !== 'TWD'" class="hint">請選擇資料所屬的已結束月份。核准後，SROI 預設使用該月的平均匯率，可再另選匯率年月。</small>
        <small v-else class="hint">請選擇資料所屬的年月。新臺幣直接以原金額計算。</small>
      </label>
      <label>來源或備註（必填）
        <textarea v-model="form.note" rows="3" placeholder="例如資料來源、估價依據" required></textarea>
      </label>
      <p class="hint">通過審核後即可用於 SROI 計算。</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" :disabled="saving" @click="dialog?.close()">取消</button>
        <button type="submit" class="primary" :disabled="saving">{{ saving ? "送審中…" : "送出審核" }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.proposal-dialog {
  width: min(580px, calc(100% - 32px));
  max-height: calc(100dvh - 32px);
  overflow: auto;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: clamp(16px, 4vw, 28px);
  background: var(--ui-canvas);
  color: var(--ui-text);
  box-shadow: var(--ui-shadow);
  font-size: 16px;
  line-height: 1.55;
}
.proposal-dialog::backdrop { background: var(--ui-overlay); }
.proposal-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid var(--ui-border); }
h2, p { margin: 0; }
h2 { font-size: clamp(22px, 4vw, 28px); line-height: 1.25; }
form, .confirmation { display: grid; gap: 16px; }
.confirmation p { line-height: 1.65; }
.confirmation a { justify-self: start; color: var(--ui-action-hover); font-weight: 700; text-underline-offset: 3px; }
.amount-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
label { display: grid; min-width: 0; gap: 6px; font-weight: 650; }
input, select, textarea, .date-input { width: 100%; min-width: 0; min-height: 46px; padding: 9px 11px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); color: var(--ui-text); background: var(--ui-panel); font: inherit; font-weight: 400; }
input::placeholder, textarea::placeholder, .date-input :deep(input::placeholder) { color: var(--ui-text-muted); }
.proposal-dialog :is(input, select, textarea, button, a):focus-visible, .date-input:focus-within { outline: 2px solid var(--ui-action); outline-offset: 2px; }
textarea { resize: vertical; }
.hint { color: var(--ui-text-muted); font-size: 15px; font-weight: 400; }
.error { color: var(--ui-danger); }
footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
button { min-height: 44px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 8px 14px; color: var(--ui-text); background: var(--ui-panel); font: inherit; font-weight: 700; }
button:hover:not(:disabled) { background: var(--ui-accent-soft); }
button:disabled { opacity: .55; cursor: wait; }
.close-button { min-width: 44px; flex: none; border: 0; padding: 4px 9px; background: transparent; font-size: 24px; line-height: 1; }
.primary { border-color: var(--ui-action); color: #fff; background: var(--ui-action); }
.primary:hover:not(:disabled) { background: var(--ui-action-hover); }
@media (max-width: 420px) { .amount-fields { grid-template-columns: 1fr; } }
</style>
