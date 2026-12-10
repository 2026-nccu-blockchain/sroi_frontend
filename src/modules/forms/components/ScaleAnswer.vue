<script setup lang="ts">
import { computed } from "vue";
import type { QuestionResponse } from "@/modules/forms/types/form.types";

const props = defineProps<{
  question: QuestionResponse;
  modelValue: number;
}>();
const emit = defineEmits<{ "update:modelValue": [score: number] }>();

const begin = computed(() => props.question.scale_begin ?? 1);
const end = computed(() => props.question.scale_end ?? 5);
const beginLabel = computed(() => props.question.scale_begin_label?.trim());
const endLabel = computed(() => props.question.scale_end_label?.trim());
const scores = computed(() => Array.from({ length: end.value - begin.value + 1 }, (_, index) => begin.value + index));

function scoreLabel(score: number): string {
  const description = score === begin.value ? beginLabel.value : score === end.value ? endLabel.value : undefined;
  return description ? `${score}：${description}` : String(score);
}
</script>

<template>
  <div class="scale-answer" role="group" :aria-label="question.title || '量表'">
    <div v-if="beginLabel || endLabel" class="scale-extremes">
      <span v-if="beginLabel"><b>{{ begin }}</b> {{ beginLabel }}</span>
      <span v-if="endLabel" class="scale-extremes__end"><b>{{ end }}</b> {{ endLabel }}</span>
    </div>
    <div class="scale-options">
      <label v-for="score in scores" :key="score">
        <span>{{ score }}</span>
        <input
          type="radio"
          :name="question.question_id"
          :value="score"
          :checked="modelValue === score"
          :aria-label="scoreLabel(score)"
          required
          @change="emit('update:modelValue', score)"
        />
      </label>
    </div>
  </div>
</template>

<style scoped>
.scale-answer { display: grid; gap: 14px; min-width: 0; }
.scale-extremes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.scale-extremes > span { display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.scale-extremes b { flex: none; min-width: 24px; padding: 1px 5px; border-radius: var(--ui-radius); background: var(--ui-accent-soft); color: var(--ui-accent); text-align: center; font-variant-numeric: tabular-nums; }
.scale-extremes__end { grid-column: 2; flex-direction: row-reverse; text-align: end; }
.scale-extremes > :only-child { grid-column: 1 / -1; }
.scale-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); gap: 8px; }
.scale-options label {
  display: grid; min-height: 56px; place-content: center; justify-items: center; gap: 5px;
  border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); color: var(--ui-text);
  font-size: 16px; font-weight: 650; font-variant-numeric: tabular-nums; cursor: pointer;
}
.scale-options label:has(input:checked) { border-color: var(--ui-accent); background: var(--ui-accent-soft); color: var(--ui-accent); box-shadow: inset 0 0 0 1px var(--ui-accent); }
.scale-options label:has(input:focus-visible) { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.scale-options input { margin: 0; accent-color: var(--ui-accent); }

@media (hover: hover) {
  .scale-options label:not(:has(input:checked)):hover { border-color: var(--ui-accent-border); background: var(--ui-canvas); }
}
</style>
