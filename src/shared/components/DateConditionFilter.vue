<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from "vue";

import DateInput from "@/shared/components/DateInput.vue";
import { toDateValue } from "@/shared/utils/date";
import { emptyDateFilters, type DateFilters } from "@/shared/utils/dateFilter";

// 開始時間、結束時間、執行期間三個條件的下拉面板；type 決定填月份還是日期
const props = withDefaults(defineProps<{ type?: "month" | "date" }>(), { type: "month" });
const model = defineModel<DateFilters>({ required: true });

const panelId = useId();
const root = ref<HTMLElement>();
const open = ref(false);
// 面板往右展開會超出畫面時，改成對齊欄位右邊往左展開
const PANEL_WIDTH = 440;
const VIEWPORT_GUTTER = 16;
const alignRight = ref(false);

const togglePanel = (): void => {
  if (!open.value && root.value) {
    const rect = root.value.getBoundingClientRect();
    alignRight.value = rect.left + PANEL_WIDTH > document.documentElement.clientWidth - VIEWPORT_GUTTER;
  }
  open.value = !open.value;
};

const update = (key: keyof DateFilters, value: string): void => {
  model.value = { ...model.value, [key]: value };
};

const show = (value: string): string => value.replace(/-/g, "/");

// 每個有填的條件一句話，摘要和滑鼠提示共用
const conditions = computed(() => {
  const { beginFrom, endTo, activeFrom, activeTo } = model.value;
  const list: string[] = [];
  if (beginFrom) list.push(`${show(beginFrom)} 後開始`);
  if (endTo) list.push(`${show(endTo)} 前結束`);
  if (activeFrom && activeTo) {
    list.push(
      activeFrom === activeTo ? `${show(activeFrom)} 有進行` : `${show(activeFrom)}–${show(activeTo)} 有進行`
    );
  } else if (activeFrom) {
    list.push(`${show(activeFrom)} 後仍在進行`);
  } else if (activeTo) {
    list.push(`${show(activeTo)} 前已開始`);
  }
  return list;
});

// 沒設是全部；一個條件直接顯示，多個只顯示數量
const summary = computed(() => {
  if (!conditions.value.length) return "全部時間";
  if (conditions.value.length === 1) return conditions.value[0];
  return `已設 ${conditions.value.length} 個時間條件`;
});

// 快速選擇只填執行期間（台灣時間）；日期模式要換成當月第一天、最後一天
const presets = computed(() => {
  const today = toDateValue(new Date());
  const thisMonth = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const monthRange = (from: string, to: string): { from: string; to: string } => {
    if (props.type === "month") return { from, to };
    const [toYear, toMonth] = to.split("-").map(Number);
    const lastDay = new Date(Date.UTC(toYear, toMonth, 0)).getUTCDate();
    return { from: `${from}-01`, to: `${to}-${String(lastDay).padStart(2, "0")}` };
  };
  return [
    { label: "本月", ...monthRange(thisMonth, thisMonth) },
    { label: "今年", ...monthRange(`${year}-01`, `${year}-12`) },
    { label: "去年", ...monthRange(`${year - 1}-01`, `${year - 1}-12`) }
  ];
});

const isActivePreset = (from: string, to: string): boolean =>
  model.value.activeFrom === from && model.value.activeTo === to;

const applyPreset = (from: string, to: string): void => {
  model.value = { ...model.value, activeFrom: from, activeTo: to };
};

const clear = (): void => {
  model.value = emptyDateFilters();
};

// 點到元件外面就關閉。窄版的面板在版面裡，若在按下滑鼠時就關閉，下面的搜尋按鈕會先往上移、這次點擊落空，
// 所以等 click 才判斷；用 composedPath 是因為點「清除」後按鈕會從畫面移除，事後用 contains 會誤判成點到外面
const handleOutsideClick = (event: MouseEvent): void => {
  if (open.value && root.value && !event.composedPath().includes(root.value)) open.value = false;
};

// 滑鼠／觸控按著的期間，焦點離開交給上面的 click 判斷
let pointerDown = false;
const handlePointerDown = (): void => {
  pointerDown = true;
};
const handlePointerUp = (): void => {
  pointerDown = false;
};

// 用 Tab 離開時關閉；relatedTarget 是 null（例如開啟月曆）時不處理
const handleFocusOut = (event: FocusEvent): void => {
  if (pointerDown) return;
  const next = event.relatedTarget as Node | null;
  if (next && !root.value?.contains(next)) open.value = false;
};

onMounted(() => {
  document.addEventListener("click", handleOutsideClick);
  document.addEventListener("pointerdown", handlePointerDown, true);
  document.addEventListener("pointerup", handlePointerUp, true);
  document.addEventListener("pointercancel", handlePointerUp, true);
});
onBeforeUnmount(() => {
  document.removeEventListener("click", handleOutsideClick);
  document.removeEventListener("pointerdown", handlePointerDown, true);
  document.removeEventListener("pointerup", handlePointerUp, true);
  document.removeEventListener("pointercancel", handlePointerUp, true);
});
</script>

<template>
  <div ref="root" class="date-filter" @focusout="handleFocusOut" @keydown.esc="open = false">
    <button
      class="date-filter__trigger"
      type="button"
      aria-label="時間條件"
      aria-haspopup="true"
      :aria-expanded="open"
      :aria-controls="panelId"
      :title="conditions.join('，或 ') || undefined"
      @click="togglePanel"
    >
      <span class="date-filter__summary" :class="{ 'date-filter__summary--placeholder': !conditions.length }">
        {{ summary }}
      </span>
      <svg
        class="date-filter__arrow"
        :class="{ 'date-filter__arrow--open': open }"
        viewBox="0 0 12 12"
        width="12"
        height="12"
        aria-hidden="true"
      >
        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>

    <div
      v-if="open"
      :id="panelId"
      class="date-filter__panel"
      :class="{ 'date-filter__panel--right': alignRight }"
      role="group"
      aria-label="時間條件"
    >
      <label class="date-filter__row">
        <span class="date-filter__label">開始時間</span>
        <DateInput
          :model-value="model.beginFrom"
          :type="type"
          class="date-filter__input"
          :class="{ 'date-filter__input--date': type === 'date' }"
          @update:model-value="update('beginFrom', $event)"
        />
        <span class="date-filter__text">之後開始</span>
      </label>

      <label class="date-filter__row">
        <span class="date-filter__label">結束時間</span>
        <DateInput
          :model-value="model.endTo"
          :type="type"
          class="date-filter__input"
          :class="{ 'date-filter__input--date': type === 'date' }"
          @update:model-value="update('endTo', $event)"
        />
        <span class="date-filter__text">之前結束</span>
      </label>

      <div class="date-filter__row">
        <span class="date-filter__label">執行期間</span>
        <DateInput
          :model-value="model.activeFrom"
          :type="type"
          class="date-filter__input"
          :class="{ 'date-filter__input--date': type === 'date' }"
          @update:model-value="update('activeFrom', $event)"
        />
        <span class="date-filter__text">到</span>
        <DateInput
          :model-value="model.activeTo"
          :type="type"
          class="date-filter__input"
          :class="{ 'date-filter__input--date': type === 'date' }"
          :min="model.activeFrom || undefined"
          @update:model-value="update('activeTo', $event)"
        />
        <span class="date-filter__text">有進行</span>
      </div>

      <div class="date-filter__presets">
        <span>快速選擇：</span>
        <button
          v-for="preset in presets"
          :key="preset.label"
          type="button"
          class="date-filter__preset"
          :class="{ 'date-filter__preset--active': isActivePreset(preset.from, preset.to) }"
          @click="applyPreset(preset.from, preset.to)"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="date-filter__footer">
        <span class="date-filter__note">符合任一條件就會顯示，按搜尋後套用</span>
        <div class="date-filter__actions">
          <button v-if="conditions.length" type="button" class="date-filter__clear" @click="clear">清除</button>
          <button type="button" class="date-filter__done" @click="open = false">完成</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.date-filter {
  position: relative;
  min-width: 0;
}

.date-filter__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 38px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 0 10px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.date-filter__trigger:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.date-filter__summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.date-filter__summary--placeholder {
  color: var(--ui-text-muted);
}

.date-filter__arrow {
  flex: 0 0 auto;
  margin-right: -4px;
  transition: transform 0.15s;
}

.date-filter__arrow--open {
  transform: rotate(180deg);
}

/* 面板比欄位寬；在較窄的列表裡最多和整個列表一樣寬（.projects 是 container） */
.date-filter__panel {
  position: absolute;
  top: calc(100% - 1px);
  left: 0;
  z-index: 10;
  display: grid;
  gap: 12px;
  box-sizing: border-box;
  width: 440px;
  min-width: 100%;
  max-width: 100cqw;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 14px;
  background: var(--ui-panel);
}

.date-filter__panel--right {
  right: 0;
  left: auto;
}

.date-filter__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: 14px;
}

.date-filter__label {
  flex: 0 0 64px;
  font-weight: 700;
}

.date-filter__text {
  color: var(--ui-text-muted);
  white-space: nowrap;
}

/* DateInput 的框線畫在外層 */
.date-filter__input {
  border-radius: var(--ui-radius);
  box-sizing: border-box;
  width: 116px;
  min-height: 36px;
  border: 1px solid var(--ui-border);
  padding: 0 8px;
  background: var(--ui-panel);
  font-size: 14px;
}

.date-filter__input--date {
  width: 140px;
}

.date-filter__input:focus-within {
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.date-filter__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--ui-text-muted);
  font-size: 14px;
}

.date-filter__preset {
  border: 1px solid var(--ui-border);
  padding: 4px 10px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.date-filter__preset:hover,
.date-filter__preset--active {
  background: var(--ui-action);
  color: #fff;
}

.date-filter__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-top: 1px solid var(--ui-border);
  padding-top: 12px;
}

.date-filter__note {
  color: var(--ui-text-muted);
  font-size: 14px;
}

.date-filter__actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.date-filter__clear,
.date-filter__done {
  border: 1px solid var(--ui-border);
  padding: 6px 14px;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.date-filter__clear {
  background: var(--ui-panel);
  color: var(--ui-text);
}

.date-filter__done {
  background: var(--ui-action);
  color: #fff;
}

.date-filter__clear:hover {
  background: var(--ui-subtle);
}

.date-filter__done:hover {
  background: var(--ui-panel);
  color: var(--ui-text);
}
</style>
