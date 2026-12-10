<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";

import { getOneGroup } from "@/modules/admin/api/admin.api";
import { useAuthStore } from "@/modules/auth/store/auth.store";
import {
  changeMemberRole,
  deleteGroup,
  deleteGroupMember,
  getGroupInfo,
  getGroupRole,
  inviteGroupMember,
  searchGroupUsers,
  updateGroup
} from "@/modules/workspace/api/workspace.api";
import ConfirmDialog from "@/modules/workspace/components/ConfirmDialog.vue";
import GroupForm from "@/modules/workspace/components/GroupForm.vue";
import MemberTable from "@/modules/workspace/components/MemberTable.vue";
import { GROUP_ROLE_LABELS, GROUP_ROLES } from "@/modules/workspace/constants";
import type {
  GroupInfo,
  GroupMember,
  GroupPayload,
  GroupRole,
  GroupUser
} from "@/modules/workspace/types/workspace.types";
import { ApiError, toErrorMessage } from "@/shared/api/error-handler";
import DeleteConfirmDialog from "@/shared/components/DeleteConfirmDialog.vue";

// admin：管理員從所有群組進來，不用是組長；返回、刪除群組後都回到管理員頁面
const props = withDefaults(defineProps<{ groupId: string; admin?: boolean }>(), { admin: false });

const backTo = computed(() => ({
  name: props.admin ? "admin-group-detail" : "group-detail",
  params: { groupId: props.groupId }
}));

const fetchGroup = (groupId: string): Promise<GroupInfo> =>
  props.admin ? getOneGroup(groupId) : getGroupInfo(groupId);

type TabKey = "role" | "add" | "remove" | "edit";

const TABS: { key: TabKey; label: string }[] = [
  { key: "role", label: "成員權限" },
  { key: "add", label: "新增成員" },
  { key: "remove", label: "刪除成員" },
  { key: "edit", label: "編輯群組" }
];

const GROUP_SETTINGS_ERROR_MESSAGES: Record<string, string> = {
  "10001": "找不到使用者",
  "10008": "權限不足，只有組長可以進入群組設定",
  "10013": "找不到群組，或群組尚未通過審核",
  "10014": "該使用者已經是群組成員",
  "10015": "無法更改自己的權限",
  "10016": "群組至少需要一位組長",
  "10017": "權限沒有變更",
  "10022": "請選擇要變更的權限"
};

const toMessage = (err: unknown): string =>
  err instanceof ApiError && err.statusCode && GROUP_SETTINGS_ERROR_MESSAGES[err.statusCode]
    ? GROUP_SETTINGS_ERROR_MESSAGES[err.statusCode]
    : toErrorMessage(err);

const authStore = useAuthStore();
const currentUserId = computed(() => authStore.user?.user_id);

const group = ref<GroupInfo | null>(null);
const loading = ref(false);
const pageError = ref("");
const actionError = ref("");
const activeTab = ref<TabKey>("role");

const members = computed<GroupMember[]>(() => {
  if (!group.value) return [];

  return [
    ...group.value.group_leaders.map((user) => ({ ...user, role: "leader" as const })),
    ...group.value.group_members.map((user) => ({ ...user, role: user.group_role ?? ("viewer" as const) }))
  ];
});

const memberIds = computed(() => new Set(members.value.map((member) => member.user_id)));

const refreshGroup = async (): Promise<void> => {
  group.value = await fetchGroup(props.groupId);
};

const loadPage = async (groupId: string): Promise<void> => {
  loading.value = true;
  pageError.value = "";
  group.value = null;

  try {
    let info: GroupInfo;
    if (props.admin) {
      info = await getOneGroup(groupId);
      // 和組長一樣，只有審核通過的群組有設定頁
      if (info.status !== "verified") throw new ApiError("群組尚未通過審核", "10013");
    } else {
      // 先確認是組長才載入設定頁資料
      const { group_role } = await getGroupRole(groupId);
      if (group_role !== "leader") throw new ApiError("權限不足", "10008");
      info = await getGroupInfo(groupId);
    }
    if (groupId !== props.groupId) return;

    group.value = info;
  } catch (err) {
    if (groupId !== props.groupId) return;
    pageError.value = toMessage(err);
  } finally {
    if (groupId === props.groupId) loading.value = false;
  }
};

watch(() => props.groupId, loadPage, { immediate: true });

const selectTab = (key: TabKey): void => {
  activeTab.value = key;
  actionError.value = "";
  saveMessage.value = "";
};

// 成員權限
const updatingId = ref<string | null>(null);

const handleRoleChange = async (member: GroupMember, event: Event): Promise<void> => {
  const select = event.target as HTMLSelectElement;
  const role = select.value as GroupRole;
  if (role === member.role) return;

  updatingId.value = member.user_id;
  actionError.value = "";

  try {
    await changeMemberRole(props.groupId, { user_id: member.user_id, group_role: role });
    await refreshGroup();
  } catch (err) {
    select.value = member.role;
    actionError.value = toMessage(err);
  } finally {
    updatingId.value = null;
  }
};

// 新增成員
const keyword = ref("");
const searchResults = ref<GroupUser[]>([]);
const searching = ref(false);
const searched = ref(false);
const inviteRole = ref<GroupRole>("viewer");

const handleSearch = async (): Promise<void> => {
  const search = keyword.value.trim();
  if (!search) return;

  searching.value = true;
  actionError.value = "";

  try {
    const { users } = await searchGroupUsers(props.groupId, search);
    searchResults.value = users;
    searched.value = true;
  } catch (err) {
    actionError.value = toMessage(err);
  } finally {
    searching.value = false;
  }
};

// 加入 / 刪除確認視窗
const pending = ref<{ type: "add" | "remove"; user: GroupUser } | null>(null);
const confirming = ref(false);

const confirmDialog = computed(() => {
  if (!pending.value) return { title: "", message: "", confirmText: "" };

  const { type, user } = pending.value;
  const who = user.campus_id ? `${user.name}（${user.campus_id}）` : user.name;

  return type === "add"
    ? {
        title: "加入成員",
        message: `確定要將 ${who} 以「${GROUP_ROLE_LABELS[inviteRole.value]}」身分加入群組嗎？`,
        confirmText: "加入"
      }
    : { title: "刪除成員", message: `確定要將 ${who} 移出群組嗎？`, confirmText: "刪除" };
});

const handleConfirm = async (): Promise<void> => {
  if (!pending.value) return;

  const { type, user } = pending.value;
  confirming.value = true;
  actionError.value = "";

  try {
    if (type === "add") {
      await inviteGroupMember(props.groupId, { user_id: user.user_id, group_role: inviteRole.value });
    } else {
      await deleteGroupMember(props.groupId, user.user_id);
    }
    await refreshGroup();
  } catch (err) {
    actionError.value = toMessage(err);
  } finally {
    confirming.value = false;
    pending.value = null;
  }
};

// 編輯群組
const router = useRouter();
const saving = ref(false);
const editError = ref("");
const saveMessage = ref("");

const handleUpdate = async (payload: GroupPayload): Promise<void> => {
  saving.value = true;
  editError.value = "";
  saveMessage.value = "";

  try {
    await updateGroup(props.groupId, payload);
    await refreshGroup();
    saveMessage.value = "群組資訊已更新";
  } catch (err) {
    editError.value = toMessage(err);
  } finally {
    saving.value = false;
  }
};

// 刪除群組
const confirmingDeleteGroup = ref(false);
const deletingGroup = ref(false);

const handleDeleteGroup = async (): Promise<void> => {
  deletingGroup.value = true;
  actionError.value = "";

  try {
    await deleteGroup(props.groupId);
    await router.push(props.admin ? { name: "admin-groups" } : "/workspace/groups");
  } catch (err) {
    actionError.value = toMessage(err);
    confirmingDeleteGroup.value = false;
  } finally {
    deletingGroup.value = false;
  }
};
</script>

<template>
  <section class="settings-page">
    <RouterLink class="back-link" :to="backTo" aria-label="返回群組">
      <span aria-hidden="true">←</span> 返回
    </RouterLink>

    <p v-if="loading">載入中...</p>
    <p v-else-if="pageError" class="settings-page__error">{{ pageError }}</p>

    <template v-else-if="group">
      <div>
        <p class="settings-page__eyebrow">{{ group.title }}</p>
        <h1>群組設定</h1>
      </div>

      <div class="tab-bar" role="tablist">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          type="button"
          class="tab-bar__item"
          :class="{ 'tab-bar__item--active': activeTab === tab.key }"
          role="tab"
          :aria-selected="activeTab === tab.key"
          @click="selectTab(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <p v-if="actionError" class="settings-page__error" role="alert">{{ actionError }}</p>

      <MemberTable v-if="activeTab === 'role'" :users="members" searchable>
        <template #action="{ user }">
          <select
            class="role-select"
            :value="user.role"
            :disabled="user.user_id === currentUserId || updatingId === user.user_id"
            :aria-label="`${user.name} 的權限`"
            @change="handleRoleChange(user, $event)"
          >
            <option v-for="role in GROUP_ROLES" :key="role" :value="role">{{ GROUP_ROLE_LABELS[role] }}</option>
          </select>
        </template>
      </MemberTable>

      <div v-else-if="activeTab === 'add'" class="add-panel">
        <form class="search-form" @submit.prevent="handleSearch">
          <input v-model="keyword" type="search" placeholder="輸入姓名或學號" aria-label="搜尋使用者" />
          <select v-model="inviteRole" class="role-select" aria-label="加入身分">
            <option v-for="role in GROUP_ROLES" :key="role" :value="role">{{ GROUP_ROLE_LABELS[role] }}</option>
          </select>
          <button class="button button--primary" type="submit" :disabled="searching || !keyword.trim()">
            {{ searching ? "搜尋中..." : "搜尋" }}
          </button>
        </form>

        <MemberTable v-if="searched" :users="searchResults" empty-text="找不到符合的使用者">
          <template #action="{ user }">
            <span v-if="memberIds.has(user.user_id)" class="muted">已在群組</span>
            <button v-else class="button" type="button" @click="pending = { type: 'add', user }">加入</button>
          </template>
        </MemberTable>
      </div>

      <div v-else-if="activeTab === 'edit'" class="edit-panel">
        <GroupForm
          :initial="group"
          submit-text="儲存變更"
          submitting-text="儲存中..."
          :submitting="saving"
          :server-error="editError"
          @submit="handleUpdate"
        />
        <p v-if="saveMessage" class="settings-page__success" role="status">{{ saveMessage }}</p>

        <section class="danger-zone">
          <div>
            <h2>刪除群組</h2>
            <p>刪除後群組及所有成員關係都會移除，且無法復原。</p>
          </div>
          <button class="button button--danger" type="button" @click="confirmingDeleteGroup = true">
            刪除群組
          </button>
        </section>
      </div>

      <MemberTable v-else :users="members" searchable>
        <template #action="{ user }">
          <span class="muted">{{ GROUP_ROLE_LABELS[user.role] }}</span>
          <button
            class="button button--danger"
            type="button"
            :disabled="user.user_id === currentUserId"
            @click="pending = { type: 'remove', user }"
          >
            刪除
          </button>
        </template>
      </MemberTable>
    </template>

    <!-- 加入成員用一般確認窗，移除成員用刪除警示窗 -->
    <ConfirmDialog
      :open="pending?.type === 'add'"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :confirm-text="confirmDialog.confirmText"
      :loading="confirming"
      @confirm="handleConfirm"
      @cancel="pending = null"
    />
    <DeleteConfirmDialog
      :open="pending?.type === 'remove'"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :confirm-text="confirmDialog.confirmText"
      :loading="confirming"
      @confirm="handleConfirm"
      @cancel="pending = null"
    />

    <DeleteConfirmDialog
      :open="confirmingDeleteGroup"
      title="刪除群組"
      :message="`確定要刪除「${group?.title}」嗎？此動作無法復原。`"
      confirm-text="刪除"
      :loading="deletingGroup"
      @confirm="handleDeleteGroup"
      @cancel="confirmingDeleteGroup = false"
    />
  </section>
</template>

<style scoped>
.settings-page {
  display: grid;
  gap: 22px;
}

.back-link {
  justify-self: start;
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

.settings-page__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

h1 {
  margin: 0;
}

.settings-page__error {
  margin: 0;
  color: var(--ui-danger);
}

.tab-bar {
  display: flex;
  gap: 8px;
}

.tab-bar__item {
  border: 1px solid var(--ui-border);
  padding: 8px 16px;
  background: transparent;
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.tab-bar__item--active {
  background: var(--ui-action);
  color: #fff;
}

.add-panel,
.edit-panel {
  display: grid;
  gap: 22px;
}

.settings-page__success {
  margin: 0;
  color: var(--ui-success);
  font-size: 14px;
}

.danger-zone {
  border-radius: var(--ui-radius);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 24px;
  padding: 20px;
  border: 1px solid var(--ui-danger);
}

.danger-zone h2 {
  margin: 0 0 6px;
  color: var(--ui-danger);
  font-size: 15px;
  font-weight: 700;
}

.danger-zone p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 14px;
}

.search-form {
  display: flex;
  gap: 12px;
}

.search-form input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--ui-border);
  padding: 10px 14px;
  font: inherit;
  font-size: 15px;
  outline: none;
}

.search-form input:focus {
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.role-select {
  min-width: 96px;
  border: 1px solid var(--ui-border);
  padding: 8px 10px;
  background: var(--ui-panel);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.role-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 8px 16px;
  border: 1px solid var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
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

.button--danger {
  border-color: var(--ui-danger);
  color: var(--ui-danger);
}

.button--danger:hover:not(:disabled) {
  background: var(--ui-danger);
  color: #fff;
}

.button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.muted {
  color: var(--ui-text-muted);
  font-size: 14px;
}
</style>
