<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from "vue";

import ProjectPhaseBadge from "@/modules/workspace/components/ProjectPhaseBadge.vue";
import { PROJECT_PHASE_LABELS, PROJECT_PHASES } from "@/modules/workspace/constants";
import type { ProjectPhase } from "@/modules/workspace/types/workspace.types";

const model = defineModel<ProjectPhase[]>({ required: true });

const panelId = useId();
const root = ref<HTMLElement>();
const open = ref(false);

// 沒選是全部；選一兩個直接列出來，太多就只顯示數量
const summary = computed(() => {
  if (!model.value.length) return "全部狀態";
  if (model.value.length > 2) return `已選 ${model.value.length} 種狀態`;
  return PROJECT_PHASES.filter((phase) => model.value.includes(phase))
    .map((phase) => PROJECT_PHASE_LABELS[phase])
    .join("、");
});

// 勾選後照固定順序排，網址和顯示才會一致
const toggle = (phase: ProjectPhase): void => {
  model.value = model.value.includes(phase)
    ? model.value.filter((item) => item !== phase)
    : PROJECT_PHASES.filter((item) => item === phase || model.value.includes(item));
};

// 點到元件外面就關閉
const handlePointerDown = (event: PointerEvent): void => {
  if (open.value && !root.value?.contains(event.target as Node)) open.value = false;
};
// 用 Tab 離開時關閉；Safari 點擊核取方塊不會給焦點，relatedTarget 是 null 時不處理，交給上面的點擊判斷
const handleFocusOut = (event: FocusEvent): void => {
  const next = event.relatedTarget as Node | null;
  if (next && !root.value?.contains(next)) open.value = false;
};

onMounted(() => document.addEventListener("pointerdown", handlePointerDown));
onBeforeUnmount(() => document.removeEventListener("pointerdown", handlePointerDown));
</script>

<template>
  <div ref="root" class="phase-select" @focusout="handleFocusOut" @keydown.esc="open = false">
    <button
      class="phase-select__trigger"
      type="button"
      aria-label="專案狀態"
      aria-haspopup="true"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="open = !open"
    >
      <span class="phase-select__summary" :class="{ 'phase-select__summary--placeholder': !model.length }">
        {{ summary }}
      </span>
      <svg
        class="phase-select__arrow"
        :class="{ 'phase-select__arrow--open': open }"
        viewBox="0 0 12 12"
        width="12"
        height="12"
        aria-hidden="true"
      >
        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>

    <div v-if="open" :id="panelId" class="phase-select__panel">
      <label v-for="phase in PROJECT_PHASES" :key="phase" class="phase-select__option">
        <input type="checkbox" :checked="model.includes(phase)" @change="toggle(phase)" />
        <ProjectPhaseBadge :phase="phase" />
      </label>
      <button v-if="model.length" class="phase-select__clear" type="button" @click="model = []">清除選擇</button>
    </div>
  </div>
</template>

<style scoped>
.phase-select {
  position: relative;
  min-width: 0;
}

.phase-select__trigger {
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

.phase-select__trigger:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.phase-select__summary {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.phase-select__arrow {
  flex: 0 0 auto;
  margin-right: -4px;
  transition: transform 0.15s;
}

.phase-select__arrow--open {
  transform: rotate(180deg);
}

.phase-select__summary--placeholder {
  color: var(--ui-text-muted);
}

.phase-select__panel {
  position: absolute;
  top: calc(100% - 1px);
  left: 0;
  z-index: 10;
  min-width: 100%;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 4px 0;
  background: var(--ui-panel);
}

.phase-select__option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}

.phase-select__option:hover {
  background: var(--ui-subtle);
}

.phase-select__option input {
  margin: 0;
  accent-color: var(--ui-accent);
}

.phase-select__clear {
  display: block;
  width: 100%;
  margin-top: 4px;
  border: 0;
  border-top: 1px solid var(--ui-border);
  padding: 8px 12px;
  background: transparent;
  color: var(--ui-text-muted);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.phase-select__clear:hover {
  color: var(--ui-text);
}
</style>
