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
.scale-answer { display: grid; gap: 12px; min-width: 0; }
.scale-extremes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; color: #665672; font-size: 14px; overflow-wrap: anywhere; }
.scale-extremes b { color: #684884; }
.scale-extremes__end { grid-column: 2; text-align: end; }
.scale-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); gap: 8px; }
.scale-options label { display: grid; min-height: 52px; place-content: center; justify-items: center; gap: 4px; border: 1px solid #e3dce8; border-radius: 8px; color: #665672; font-size: 14px; cursor: pointer; }
.scale-options label:has(input:checked) { border-color: #765292; background: #faf7fc; }
.scale-options label:focus-within { outline: 2px solid #765292; outline-offset: 2px; }
.scale-options input { margin: 0; accent-color: #765292; }
</style>
