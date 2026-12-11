<script setup lang="ts">
import { computed, ref, useId } from "vue";

import type { OrganizationOption } from "@/shared/utils/organization";

// options 已依數量由多到少排序
const props = defineProps<{ options: OrganizationOption[]; placeholder?: string }>();
const model = defineModel<string>({ required: true });

// 沒輸入時列出人數最多的前五個；有輸入時從全部單位找，最多列八個
const DEFAULT_COUNT = 5;
const MATCH_LIMIT = 8;

const listId = useId();
const inputRef = ref<HTMLInputElement | null>(null);
const open = ref(false);
const highlighted = ref(-1);

const keyword = computed(() => model.value.trim().toLowerCase());
const visibleOptions = computed(() =>
  keyword.value
    ? props.options.filter((option) => option.value.toLowerCase().includes(keyword.value)).slice(0, MATCH_LIMIT)
    : props.options.slice(0, DEFAULT_COUNT)
);

const openPanel = (): void => {
  open.value = true;
  highlighted.value = -1;
};

const closePanel = (): void => {
  open.value = false;
  highlighted.value = -1;
};

const select = (value: string): void => {
  model.value = value;
  closePanel();
};

const move = (step: number): void => {
  if (!open.value) return openPanel();
  const total = visibleOptions.value.length;
  if (!total) return;
  highlighted.value =
    highlighted.value < 0 ? (step > 0 ? 0 : total - 1) : (highlighted.value + step + total) % total;
};

// 點右邊的箭頭：開著就收起，關著就聚焦輸入框並展開
const togglePanel = (): void => {
  if (open.value) return closePanel();
  inputRef.value?.focus();
  openPanel();
};

// 有反白的選項就選它；沒有就不攔截，讓外層表單送出搜尋
const handleEnter = (event: KeyboardEvent): void => {
  const option = visibleOptions.value[highlighted.value];
  if (open.value && option) {
    event.preventDefault();
    select(option.value);
    return;
  }
  closePanel();
};
</script>

<template>
  <div class="combobox">
    <input
      ref="inputRef"
      v-model="model"
      class="combobox__input"
      :class="{ 'combobox__input--clearable': model }"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-label="所屬單位"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="highlighted >= 0 ? `${listId}-${highlighted}` : undefined"
      :placeholder="placeholder"
      @focus="openPanel"
      @click="openPanel"
      @input="openPanel"
      @blur="closePanel"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter="handleEnter"
      @keydown.esc="closePanel"
    />
    <!-- mousedown.prevent：點按鈕和選項時不讓輸入框失焦，否則選單會先關掉 -->
    <button
      v-if="model"
      class="combobox__clear"
      type="button"
      aria-label="清除所屬單位"
      @mousedown.prevent
      @click="model = ''"
    >
      ×
    </button>
    <button
      class="combobox__toggle"
      :class="{ 'combobox__toggle--open': open }"
      type="button"
      tabindex="-1"
      :aria-label="open ? '收起單位清單' : '展開單位清單'"
      @mousedown.prevent
      @click="togglePanel"
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>

    <div v-if="open" class="combobox__panel">
      <p v-if="!keyword && visibleOptions.length" class="combobox__hint">常用單位</p>
      <ul :id="listId" role="listbox" class="combobox__list">
        <li
          v-for="(option, index) in visibleOptions"
          :id="`${listId}-${index}`"
          :key="option.value"
          role="option"
          class="combobox__option"
          :class="{ 'combobox__option--active': index === highlighted }"
          :aria-selected="index === highlighted"
          @mousedown.prevent="select(option.value)"
          @mouseenter="highlighted = index"
        >
          {{ option.value }}
        </li>
      </ul>
      <p v-if="keyword && !visibleOptions.length" class="combobox__hint">
        沒有符合的單位，按搜尋會用「{{ model.trim() }}」查詢
      </p>
    </div>
  </div>
</template>

<style scoped>
.combobox {
  position: relative;
  min-width: 0;
}

.combobox__input {
  width: 100%;
  min-height: 38px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 0 32px 0 10px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  outline: none;
}

.combobox__input--clearable {
  padding-right: 56px;
}

.combobox__input:focus {
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.combobox__clear {
  position: absolute;
  top: 50%;
  right: 30px;
  width: 24px;
  height: 24px;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ui-text-muted);
  font-size: 18px;
  line-height: 1;
  transform: translateY(-50%);
  cursor: pointer;
}

.combobox__clear:hover {
  color: var(--ui-text);
}

.combobox__toggle {
  position: absolute;
  top: 50%;
  right: 6px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ui-text);
  transform: translateY(-50%);
  cursor: pointer;
}

.combobox__toggle svg {
  transition: transform 0.15s;
}

.combobox__toggle--open svg {
  transform: rotate(180deg);
}

.combobox__panel {
  position: absolute;
  top: calc(100% - 1px);
  left: 0;
  right: 0;
  z-index: 10;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
}

.combobox__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.combobox__hint {
  margin: 0;
  padding: 8px 10px;
  color: var(--ui-text-muted);
  font-size: 14px;
}

.combobox__option {
  overflow: hidden;
  padding: 8px 10px;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.combobox__option--active {
  background: var(--ui-action);
  color: #fff;
}
</style>
