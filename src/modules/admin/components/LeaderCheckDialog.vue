<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";

import { getUserLeaderGroups } from "@/modules/admin/api/admin.api";
import { toAdminErrorMessage } from "@/modules/admin/constants";
import type { AdminUserRow, LeaderGroup } from "@/modules/admin/types/admin.types";
import BaseModal from "@/shared/components/BaseModal.vue";

// 停權、刪除共用的確認視窗：兩者都會讓使用者退出所有群組
const props = defineProps<{
  user: AdminUserRow;
  title: string;
  message: string;
  // 動作名稱，例如「停權」「刪除」，用在按鈕和提醒文字
  actionText: string;
  loading?: boolean;
}>();

const emit = defineEmits<{ confirm: []; cancel: [] }>();

// 先查他是哪些群組的組長；是唯一組長的群組要先調整，否則不能停權或刪除
const leaderGroups = ref<LeaderGroup[]>([]);
const checking = ref(true);
const checkError = ref("");

const onlyLeaderGroups = computed(() => leaderGroups.value.filter((group) => group.is_only_leader));
const blocked = computed(() => checking.value || Boolean(checkError.value) || onlyLeaderGroups.value.length > 0);
const blockReason = computed(() => {
  if (checking.value) return "正在確認組長身分";
  if (checkError.value) return "無法確認組長身分，請重新確認";
  if (onlyLeaderGroups.value.length) return "請先調整該群組的組長";
  return "";
});

const settingsLink = (group: LeaderGroup) => ({ name: "admin-group-settings", params: { groupId: group.group_id } });

const loadLeaderGroups = async (): Promise<void> => {
  checking.value = true;
  checkError.value = "";
  try {
    leaderGroups.value = (await getUserLeaderGroups(props.user.user_id)).leader_groups;
  } catch (err) {
    checkError.value = toAdminErrorMessage(err);
  } finally {
    checking.value = false;
  }
};

// 打開時焦點放在「取消」，避免一按 Enter 就執行
const cancelButton = ref<HTMLButtonElement | null>(null);
onMounted(async () => {
  await nextTick();
  cancelButton.value?.focus();
  await loadLeaderGroups();
});

const cancel = (): void => {
  if (!props.loading) emit("cancel");
};
</script>

<template>
  <BaseModal :open="true">
    <div
      class="leader-check"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="leader-check-title"
      aria-describedby="leader-check-message"
      @keydown.esc="cancel"
    >
      <div class="leader-check__icon" aria-hidden="true">!</div>
      <div class="leader-check__body">
        <h2 id="leader-check-title">{{ title }}</h2>
        <p id="leader-check-message">{{ message }}</p>

        <p v-if="checking" class="leader-check__muted" role="status">正在確認此使用者的組長身分…</p>

        <div v-else-if="checkError" class="leader-check__alert" role="alert">
          <p>無法確認此使用者是否為群組組長：{{ checkError }}</p>
          <button class="button button--small" type="button" @click="loadLeaderGroups">重新確認</button>
        </div>

        <template v-else-if="leaderGroups.length">
          <p>此使用者是以下 {{ leaderGroups.length }} 個群組的組長，{{ actionText }}後會退出這些群組：</p>
          <ul class="leader-check__groups">
            <li
              v-for="group in leaderGroups"
              :key="group.group_id"
              class="leader-check__group"
              :class="{ 'leader-check__group--only': group.is_only_leader }"
            >
              <span v-if="group.is_only_leader" class="leader-check__badge" aria-hidden="true">!</span>
              <span class="leader-check__group-title">{{ group.title }}</span>
              <span v-if="group.is_only_leader" class="leader-check__group-note">
                唯一的組長
                <RouterLink class="leader-check__link" :to="settingsLink(group)">調整組長</RouterLink>
              </span>
              <span v-else class="leader-check__group-note leader-check__muted">共 {{ group.leader_count }} 位組長</span>
            </li>
          </ul>

          <div v-if="onlyLeaderGroups.length" class="leader-check__alert" role="alert">
            <span class="leader-check__badge" aria-hidden="true">!</span>
            <p>
              此使用者是 {{ onlyLeaderGroups.length }} 個群組唯一的組長，目前無法{{ actionText }}。
              請先到該群組設定新增其他組長，或把組長身分轉給其他成員，再回來{{ actionText }}。
            </p>
          </div>
        </template>
      </div>

      <div class="leader-check__actions">
        <button ref="cancelButton" class="button" type="button" :disabled="loading" @click="cancel">取消</button>
        <button
          class="button button--danger"
          type="button"
          :disabled="loading || blocked"
          :title="blockReason || undefined"
          @click="emit('confirm')"
        >
          {{ loading ? "處理中…" : actionText }}
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped>
.leader-check {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 14px 16px;
  width: min(460px, calc(100vw - 72px));
  color: #161616;
}

.leader-check__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: #fdeaea;
  color: #c00;
  font-size: 22px;
  font-weight: 800;
}

.leader-check__body {
  display: grid;
  gap: 10px;
  min-width: 0;
}

h2 {
  margin: 0;
  color: #c00;
  font-size: 18px;
}

p {
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.leader-check__muted {
  color: #666;
}

/* 群組多的時候在清單裡捲動，按鈕維持在視窗內 */
.leader-check__groups {
  display: grid;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}

.leader-check__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  border: 1px solid #ddd;
  padding: 8px 10px;
  font-size: 14px;
}

.leader-check__group--only {
  border-color: #e3a5a5;
  background: #fdf4f4;
}

.leader-check__group-title {
  min-width: 0;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.leader-check__group-note {
  margin-left: auto;
  font-size: 14px;
  white-space: nowrap;
}

.leader-check__group--only .leader-check__group-note {
  color: #c00;
  font-weight: 700;
}

.leader-check__link {
  margin-left: 6px;
  color: #000;
  font-weight: 400;
  text-underline-offset: 3px;
}

/* 驚嘆號標記：唯一組長 */
.leader-check__badge {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #c00;
  color: #fff;
  font-size: 14px;
  font-weight: 800;
  line-height: 1;
}

.leader-check__alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border: 1px solid #bd7676;
  padding: 10px 12px;
  background: #fdf4f4;
  color: #8c2020;
}

.leader-check__alert .button {
  flex: none;
}

.leader-check__actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.button {
  min-height: 40px;
  border: 1px solid #000;
  padding: 8px 18px;
  background: #fff;
  color: #000;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.button--small {
  min-height: 30px;
  padding: 4px 12px;
}

.button--danger {
  border-color: #c00;
  background: #c00;
  color: #fff;
}

.button--danger:hover {
  background: #a00;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
</style>
