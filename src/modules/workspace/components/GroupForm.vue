<script setup lang="ts">
import { reactive } from "vue";
import type { RouteLocationRaw } from "vue-router";

import type { GroupPayload } from "@/modules/workspace/types/workspace.types";
import DateInput from "@/shared/components/DateInput.vue";
import { dayEndIso, dayStartIso, toDateValue } from "@/shared/utils/date";

const props = withDefaults(
  defineProps<{
    submitting: boolean;
    serverError: string;
    initial?: GroupPayload;
    submitText?: string;
    submittingText?: string;
    // 不給就不顯示取消按鈕
    cancelTo?: RouteLocationRaw;
  }>(),
  { submitText: "建立群組", submittingText: "建立中..." }
);
const emit = defineEmits<{ submit: [payload: GroupPayload] }>();

type Field = "title" | "desc" | "begin" | "end";

// 後端回傳帶時區的 ISO 字串，轉成台灣時間的 "YYYY-MM-DD"
const toDate = (iso?: string): string => (iso ? toDateValue(iso) : "");

const form = reactive<Record<Field, string>>({
  title: props.initial?.title ?? "",
  desc: props.initial?.desc ?? "",
  begin: toDate(props.initial?.begin),
  end: toDate(props.initial?.end)
});
const errors = reactive<Record<Field, string>>({ title: "", desc: "", begin: "", end: "" });

const validate = (): boolean => {
  errors.title = form.title.trim() ? "" : "請輸入群組名稱";
  errors.desc = form.desc.trim() ? "" : "請輸入群組描述";
  errors.begin = form.begin ? "" : "請輸入或選擇開始日期（YYYY/MM/DD）";

  if (!form.end) errors.end = "請輸入或選擇結束日期（YYYY/MM/DD）";
  else if (form.begin && form.end < form.begin) errors.end = "結束日期不可早於開始日期";
  else errors.end = "";

  return Object.values(errors).every((message) => !message);
};

const handleSubmit = (): void => {
  if (!validate()) return;
  emit("submit", {
    title: form.title.trim(),
    desc: form.desc.trim(),
    begin: dayStartIso(form.begin),
    end: dayEndIso(form.end)
  });
};
</script>

<template>
  <form class="form" novalidate @submit.prevent="handleSubmit">
    <label class="field">
      <span class="field__label">群組名稱 <em>*</em></span>
      <input
        v-model="form.title"
        type="text"
        required
        placeholder="輸入群組名稱"
        :class="{ 'field__input--error': errors.title }"
        @input="errors.title = ''"
      />
      <span v-if="errors.title" class="field__error">{{ errors.title }}</span>
    </label>

    <label class="field">
      <span class="field__label">群組描述 <em>*</em></span>
      <textarea
        v-model="form.desc"
        rows="5"
        required
        placeholder="簡述群組的目的與內容"
        :class="{ 'field__input--error': errors.desc }"
        @input="errors.desc = ''"
      />
      <span v-if="errors.desc" class="field__error">{{ errors.desc }}</span>
    </label>

    <div class="form__row">
      <label class="field">
        <span class="field__label">開始日期 <em>*</em></span>
        <DateInput
          v-model="form.begin"
          required
          :max="form.end || undefined"
          :class="{ 'field__input--error': errors.begin }"
          @change="errors.begin = ''"
        />
        <span v-if="errors.begin" class="field__error">{{ errors.begin }}</span>
      </label>

      <label class="field">
        <span class="field__label">結束日期 <em>*</em></span>
        <DateInput
          v-model="form.end"
          required
          :min="form.begin || undefined"
          :class="{ 'field__input--error': errors.end }"
          @change="errors.end = ''"
        />
        <span v-if="errors.end" class="field__error">{{ errors.end }}</span>
      </label>
    </div>

    <p v-if="serverError" class="form__server-error" role="alert">{{ serverError }}</p>

    <div class="form__actions">
      <RouterLink v-if="cancelTo" class="button" :to="cancelTo">取消</RouterLink>
      <button class="button button--primary" type="submit" :disabled="submitting">
        {{ submitting ? submittingText : submitText }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.form {
  display: grid;
  gap: 24px;
  padding-top: 24px;
  border-top: 2px solid var(--ui-border);
}

.form__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.field {
  display: grid;
  gap: 8px;
}

.field__label {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.12em;
}

.field__label em {
  color: var(--ui-danger);
  font-style: normal;
}

.field input,
.field textarea,
.field .date-input {
  width: 100%;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 12px 14px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 15px;
  outline: none;
}

.field textarea {
  resize: vertical;
}

.field input:focus,
.field textarea:focus,
.field .date-input:focus-within {
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.field .field__input--error {
  border-color: var(--ui-danger);
}

.field__error,
.form__server-error {
  margin: 0;
  color: var(--ui-danger);
  font-size: 14px;
}

.form__actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.button {
  border-radius: var(--ui-radius);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 46px;
  padding: 10px 18px;
  border: 1px solid var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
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

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 560px) {
  .form__row {
    grid-template-columns: 1fr;
  }

  .form__actions {
    flex-direction: column-reverse;
  }
}
</style>
