<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";

import { approveGroup, getOneGroup, rejectGroup } from "@/modules/admin/api/admin.api";
import { toAdminErrorMessage } from "@/modules/admin/constants";
import type { ReviewDecision } from "@/modules/admin/types/admin.types";
import { getGroupProjects } from "@/modules/workspace/api/workspace.api";
import GroupDetail from "@/modules/workspace/components/GroupDetail.vue";
import ProjectList from "@/modules/workspace/components/ProjectList.vue";
import { useProjectFilters } from "@/modules/workspace/composables/useProjectFilters";
import { GROUP_BUCKET_LABELS, STATUS_TO_BUCKET, toProjectErrorMessage } from "@/modules/workspace/constants";
import type { GroupInfo, WorkspaceProject } from "@/modules/workspace/types/workspace.types";

const props = defineProps<{ groupId: string }>();

const group = ref<GroupInfo | null>(null);
const loading = ref(false);
const pageError = ref("");

const bucket = computed(() => (group.value ? STATUS_TO_BUCKET[group.value.status] : "inProgress"));
const backTo = computed(() => ({ name: "admin-groups", query: { tab: bucket.value } }));

// 群組專案：管理員只能檢視，不能新增或刪除
const projects = ref<WorkspaceProject[]>([]);
const projectsLoading = ref(false);
const projectsError = ref("");
const filters = useProjectFilters();

const loadProjects = async (): Promise<void> => {
  projectsLoading.value = true;
  projectsError.value = "";
  try {
    projects.value = await getGroupProjects(props.groupId);
  } catch (err) {
    projectsError.value = toProjectErrorMessage(err, "專案載入失敗");
  } finally {
    projectsLoading.value = false;
  }
};

const loadGroup = async (): Promise<void> => {
  group.value = await getOneGroup(props.groupId);
  // 審核通過後才有群組專案；剛審核同意時也會走到這裡
  if (group.value.status === "verified") void loadProjects();
};

onMounted(async () => {
  loading.value = true;
  pageError.value = "";

  try {
    await loadGroup();
  } catch (err) {
    pageError.value = toAdminErrorMessage(err);
  } finally {
    loading.value = false;
  }
});

// 審核：先選同意 / 不同意，再按送出；不同意一定要填原因
const decision = ref<ReviewDecision | null>(null);
const reason = ref("");
const reasonInput = ref<HTMLTextAreaElement | null>(null);
const submitting = ref(false);
const actionError = ref("");
const result = ref("");

const reasonMissing = computed(() => decision.value === "reject" && !reason.value.trim());
const canSubmit = computed(() => decision.value !== null && !reasonMissing.value && !submitting.value);

const choose = async (value: ReviewDecision): Promise<void> => {
  decision.value = value;
  actionError.value = "";
  if (value === "reject") {
    await nextTick();
    reasonInput.value?.focus();
  }
};

const handleSubmit = async (): Promise<void> => {
  if (!group.value || !canSubmit.value) return;

  const chosen = decision.value;
  const { title } = group.value;
  submitting.value = true;
  actionError.value = "";
  result.value = "";

  try {
    if (chosen === "approve") {
      await approveGroup(props.groupId);
      result.value = `已同意，「${title}」已移到實作中`;
    } else {
      await rejectGroup(props.groupId, reason.value.trim());
      result.value = `已不同意「${title}」的申請`;
    }
    decision.value = null;
    reason.value = "";
  } catch (err) {
    actionError.value = toAdminErrorMessage(err);
    return;
  } finally {
    submitting.value = false;
  }

  // 審核後重新讀取，審核區塊會消失，並顯示最新狀態與原因
  try {
    await loadGroup();
  } catch (err) {
    pageError.value = toAdminErrorMessage(err);
  }
};
</script>

<template>
  <section class="group-page">
    <div class="group-page__bar">
      <RouterLink class="back-link" :to="backTo" aria-label="返回所有群組">
        <span aria-hidden="true">←</span> 返回
      </RouterLink>

      <RouterLink
        v-if="group?.status === 'verified'"
        class="settings-link"
        :to="{ name: 'admin-group-settings', params: { groupId } }"
      >
        <span aria-hidden="true">⚙</span> 設定
      </RouterLink>
    </div>

    <p v-if="loading">載入中...</p>
    <p v-else-if="pageError" class="error">{{ pageError }}</p>

    <template v-else-if="group">
      <p v-if="result" class="result" role="status">{{ result }}</p>

      <GroupDetail :group="group" :eyebrow="`所有群組 · ${GROUP_BUCKET_LABELS[bucket]}`">
        <form v-if="group.status === 'in_progress'" class="review" @submit.prevent="handleSubmit">
          <h2>審核申請</h2>

          <div class="review__choices" role="radiogroup" aria-label="審核結果">
            <button
              type="button"
              class="choice"
              :class="{ 'choice--selected': decision === 'approve' }"
              role="radio"
              :aria-checked="decision === 'approve'"
              :disabled="submitting"
              @click="choose('approve')"
            >
              同意
            </button>
            <button
              type="button"
              class="choice choice--danger"
              :class="{ 'choice--selected': decision === 'reject' }"
              role="radio"
              :aria-checked="decision === 'reject'"
              :disabled="submitting"
              @click="choose('reject')"
            >
              不同意
            </button>
          </div>

          <label v-if="decision === 'reject'" class="review__reason">
            <span>不同意原因<strong>（必填）</strong></span>
            <textarea
              ref="reasonInput"
              v-model="reason"
              rows="4"
              required
              placeholder="請說明不同意的原因，申請人會看到這段文字"
              :disabled="submitting"
            />
            <small v-if="reasonMissing" class="error">請輸入不同意的原因</small>
          </label>

          <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>

          <div class="review__actions">
            <button class="submit" type="submit" :disabled="!canSubmit">
              {{ submitting ? "送出中..." : "送出" }}
            </button>
          </div>
        </form>

        <ProjectList
          v-if="group.status === 'verified'"
          v-model:filters="filters"
          :projects="projects"
          :loading="projectsLoading"
          :error="projectsError"
          title="群組專案"
          :eyebrow="null"
          heading-tag="h2"
          :link-query="{ from: 'admin-group' }"
          :can-delete="() => false"
          empty-text="這個群組還沒有專案。"
        />
      </GroupDetail>
    </template>
  </section>
</template>

<style scoped>
.group-page {
  display: grid;
  gap: 22px;
}

.group-page__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ui-text);
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.back-link span {
  font-size: 18px;
  line-height: 1;
}

.back-link:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.settings-link {
  border-radius: var(--ui-radius);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 8px 14px;
  border: 1px solid var(--ui-action);
  background: var(--ui-action);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
}

.settings-link:hover {
  background: var(--ui-panel);
  color: var(--ui-text);
}

.error {
  margin: 0;
  color: var(--ui-danger);
}

.result {
  border-radius: var(--ui-radius);
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--ui-border);
  font-size: 14px;
  font-weight: 700;
}

.review {
  border-radius: var(--ui-radius);
  display: grid;
  gap: 16px;
  padding: 20px;
  border: 1px solid var(--ui-border);
}

.review h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
}

.review__choices {
  display: flex;
  gap: 8px;
}

.choice,
.submit {
  min-height: 42px;
  padding: 8px 20px;
  border: 1px solid var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.choice--selected {
  background: var(--ui-action);
  color: #fff;
}

.choice--danger {
  border-color: var(--ui-danger);
  color: var(--ui-danger);
}

.choice--danger.choice--selected {
  background: var(--ui-danger);
  color: #fff;
}

.review__reason {
  display: grid;
  gap: 8px;
  font-size: 14px;
}

.review__reason strong {
  color: var(--ui-danger);
}

.review__reason textarea {
  padding: 10px 12px;
  border: 1px solid var(--ui-border);
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
  resize: vertical;
}

.review__actions {
  display: flex;
  justify-content: flex-end;
}

.submit {
  background: var(--ui-action);
  color: #fff;
}

.submit:disabled,
.choice:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

</style>
