<script setup lang="ts">
import { PROJECT_PHASE_LABELS } from "@/modules/workspace/constants";
import type { ProjectPhase } from "@/modules/workspace/types/workspace.types";

defineProps<{ phase: ProjectPhase }>();
</script>

<template>
  <small :class="['phase-badge', `phase-badge--${phase}`]">{{ PROJECT_PHASE_LABELS[phase] }}</small>
</template>

<style scoped>
.phase-badge { display: inline-flex; padding: 4px 9px; border-radius: var(--ui-radius-pill); font-size: 14px; font-weight: 700; line-height: 1.35; letter-spacing: normal; white-space: nowrap; }
.phase-badge--not_started { background: #e8ecef; color: #495562; }
.phase-badge--in_progress { background: #d7ebdd; color: #24593a; }
.phase-badge--pending_close { background: #f7e8b9; color: #654a09; }
.phase-badge--closed { background: #46545c; color: #fff; }
.phase-badge--reviewing { background: #f6d8c7; color: #793c25; }
.phase-badge--published { background: #315d83; color: #fff; }
</style>
