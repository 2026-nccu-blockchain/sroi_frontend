<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { useAuthStore } from "@/modules/auth/store/auth.store";
import {
  cancelExternalInvitation,
  deleteUser,
  getAllUsers,
  getExternalInvitations,
  resendExternalInvitation,
  suspendUser,
  unsuspendUser,
  updateUserRole
} from "@/modules/admin/api/admin.api";
import AdminUserTable from "@/modules/admin/components/AdminUserTable.vue";
import InviteExternalDialog from "@/modules/admin/components/InviteExternalDialog.vue";
import RoleManageDialog from "@/modules/admin/components/RoleManageDialog.vue";
import LeaderCheckDialog from "@/modules/admin/components/LeaderCheckDialog.vue";
import UnsuspendDialog from "@/modules/admin/components/UnsuspendDialog.vue";
import { TAB_LABELS, toAdminErrorMessage } from "@/modules/admin/constants";
import type {
  AdminUser,
  AdminUserRow,
  ExternalInvitation,
  ManagedRole,
  RoleAction,
  UserListField,
  UserListTab,
  UserRole,
  UserTab
} from "@/modules/admin/types/admin.types";
import { ROLE_LABELS } from "@/modules/profile/constants";
import ConfirmDialog from "@/modules/workspace/components/ConfirmDialog.vue";
import DeleteConfirmDialog from "@/shared/components/DeleteConfirmDialog.vue";
import { formatTaipeiDate } from "@/shared/utils/date";
import { fullTextTitle, truncateText } from "@/shared/utils/format";

const ROLE_TABS: { key: UserRole; field: UserListField }[] = [
  { key: "admin", field: "admin" },
  { key: "db_editor", field: "db_editor" },
  { key: "normal", field: "normal_user" }
];

// 邀請中（校外人士還沒完成設定密碼）放在一般使用者旁邊
const TAB_KEYS: UserTab[] = ["normal", "invitations", "db_editor", "admin"];

const MANAGED_ROLES: UserTab[] = ["admin", "db_editor"];

const emptyLists = (): Record<UserListTab, AdminUserRow[]> => ({
  admin: [],
  db_editor: [],
  normal: []
});

const isUserTab = (value: unknown): value is UserTab => TAB_KEYS.includes(value as UserTab);

const authStore = useAuthStore();
const currentUserId = computed(() => authStore.user?.user_id);

const route = useRoute();
const router = useRouter();

const usersByRole = ref<Record<UserListTab, AdminUserRow[]>>(emptyLists());
const invitations = ref<ExternalInvitation[]>([]);
const countOf = (key: UserTab): number => (key === "invitations" ? invitations.value.length : usersByRole.value[key].length);
const loading = ref(false);
const pageError = ref("");

// 分頁記在 query，從詳細頁返回時會停在原本的分頁
const activeTab = ref<UserTab>(isUserTab(route.query.tab) ? route.query.tab : "normal");
watch(activeTab, (tab) => router.replace({ query: { ...route.query, tab } }));

const managedRole = computed<ManagedRole | null>(() =>
  MANAGED_ROLES.includes(activeTab.value) ? (activeTab.value as ManagedRole) : null
);

// 搜尋視窗用來判斷每位使用者目前的角色
const roleOf = computed(() => {
  const map = new Map<string, UserRole>();
  for (const { key } of ROLE_TABS) {
    for (const user of usersByRole.value[key]) map.set(user.user_id, key);
  }
  return map;
});

const loadUsers = async (): Promise<void> => {
  const response = await getAllUsers();
  const lists = emptyLists();
  for (const { key, field } of ROLE_TABS) lists[key] = response[field];
  usersByRole.value = lists;
};

const loadInvitations = async (): Promise<void> => {
  invitations.value = (await getExternalInvitations()).invitations;
};

onMounted(async () => {
  loading.value = true;
  pageError.value = "";

  try {
    await Promise.all([loadUsers(), loadInvitations()]);
  } catch (err) {
    pageError.value = toAdminErrorMessage(err);
  } finally {
    loading.value = false;
  }
});

// 新增校外使用者（邀請）
const inviting = ref(false);
const inviteMessage = ref<{ text: string; error: boolean } | null>(null);

const handleInvited = async (email: string): Promise<void> => {
  inviting.value = false;
  inviteMessage.value = {
    text: `已寄出邀請信到 ${email}，對方 7 天內點連結設定密碼後帳號才會建立。邀請信可能被歸到垃圾信件匣，建議另外提醒對方。`,
    error: false
  };
  activeTab.value = "invitations";
  await loadInvitations().catch(() => undefined);
};

// 邀請中：重寄（舊連結失效、重新算 7 天）、取消
const invitationBusy = ref<string | null>(null);
const cancelling = ref<ExternalInvitation | null>(null);

const resendInvitation = async (invitation: ExternalInvitation): Promise<void> => {
  invitationBusy.value = invitation.invitation_id;
  inviteMessage.value = null;
  try {
    await resendExternalInvitation(invitation.invitation_id);
    await loadInvitations();
    inviteMessage.value = { text: `已重新寄送邀請信到 ${invitation.email}，舊的連結已失效。`, error: false };
  } catch (err) {
    inviteMessage.value = { text: toAdminErrorMessage(err), error: true };
  } finally {
    invitationBusy.value = null;
  }
};

const confirmCancelInvitation = async (): Promise<void> => {
  const invitation = cancelling.value;
  if (!invitation) return;
  invitationBusy.value = invitation.invitation_id;
  inviteMessage.value = null;
  try {
    await cancelExternalInvitation(invitation.invitation_id);
    await loadInvitations();
    inviteMessage.value = { text: `已取消 ${invitation.email} 的邀請，信中的連結已失效。`, error: false };
  } catch (err) {
    inviteMessage.value = { text: toAdminErrorMessage(err), error: true };
  } finally {
    invitationBusy.value = null;
    cancelling.value = null;
  }
};

// 點姓名進詳細頁
const detailLink = (user: AdminUserRow) => ({ name: "admin-user-detail", params: { userId: user.user_id } });

// 新增 / 移除角色用搜尋視窗
type ManageMode = { kind: "role"; role: ManagedRole; action: RoleAction };
const manage = ref<ManageMode | null>(null);
const feedback = ref<{ text: string; error: boolean } | null>(null);

const openManage = (action: RoleAction): void => {
  if (!managedRole.value) return;
  manage.value = { kind: "role", role: managedRole.value, action };
  feedback.value = null;
};

// 確認視窗
const pending = ref<AdminUser | null>(null);
const confirming = ref(false);

const confirmDialog = computed(() => {
  if (!manage.value || !pending.value) return { title: "", message: "", confirmText: "" };

  // 非學生沒有學號
  const who = pending.value.campus_id ? `${pending.value.name}（${pending.value.campus_id}）` : pending.value.name;
  const roleName = ROLE_LABELS[manage.value.role];
  return manage.value.action === "add"
    ? { title: `新增${roleName}`, message: `確定要將 ${who} 設為${roleName}嗎？`, confirmText: "新增" }
    : {
        title: `移除${roleName}`,
        message: `確定要移除 ${who} 的${roleName}權限嗎？移除後會變回一般使用者。`,
        confirmText: "移除"
      };
});

// 新增角色用一般確認窗；移除角色用紅色警示窗
const isDangerAction = computed(() => manage.value?.action === "remove");

const handleConfirm = async (): Promise<void> => {
  if (!manage.value || !pending.value) return;

  const { role, action } = manage.value;
  const user = pending.value;
  const roleName = ROLE_LABELS[role];
  confirming.value = true;
  feedback.value = null;

  try {
    await updateUserRole(role, action, user.user_id);
    await loadUsers();
    feedback.value = {
      text: action === "add" ? `已將 ${user.name} 設為${roleName}` : `已移除 ${user.name} 的${roleName}權限`,
      error: false
    };
  } catch (err) {
    feedback.value = { text: toAdminErrorMessage(err), error: true };
  } finally {
    confirming.value = false;
    pending.value = null;
  }
};

// 每一列的操作：刪除、停權、解除停權
type RowActionKind = "delete" | "suspend" | "unsuspend";
const rowAction = ref<{ kind: RowActionKind; user: AdminUserRow } | null>(null);
const rowBusy = ref(false);
const rowMessage = ref<{ text: string; error: boolean } | null>(null);

const openRowAction = (kind: RowActionKind, user: AdminUserRow): void => {
  rowAction.value = { kind, user };
  rowMessage.value = null;
};

// 不能刪除 / 停權的原因（顯示在按鈕的 title），空字串代表可以操作
const blockReason = (user: AdminUserRow): string => {
  if (user.status === "suspended") return "已停權的帳號請先解除停權";
  if (user.user_id === currentUserId.value) return "不能對自己操作";
  if (roleOf.value.get(user.user_id) !== "normal") return "請先移除管理員或資料庫編輯者權限";
  return "";
};

const ROW_ACTION_TEXT: Record<RowActionKind, { title: string; confirmText: string; done: string }> = {
  delete: { title: "刪除使用者", confirmText: "刪除", done: "已刪除" },
  suspend: { title: "停權使用者", confirmText: "停權", done: "已停權" },
  unsuspend: { title: "解除停權", confirmText: "解除停權", done: "已解除停權" }
};

// 確認訊息裡的使用者：校外人士、沒有人員編號的顯示 email
const whoOf = (user: AdminUserRow): string =>
  user.account_type === "external" || !user.campus_id ? `${user.name}（${user.email}）` : `${user.name}（${user.campus_id}）`;

const rowDialog = computed(() => {
  if (!rowAction.value) return { title: "", message: "", confirmText: "" };
  const { kind, user } = rowAction.value;
  const who = whoOf(user);
  const messages: Record<RowActionKind, string> = {
    delete: `確定要刪除 ${who} 嗎？刪除後此帳號會退出所有群組並從列表移除，姓名、人員編號、email、所屬單位與在學證明檔案都會清除且無法復原；之後可以用相同的 email 重新註冊。`,
    suspend: `確定要停權 ${who} 嗎？停權後此帳號無法登入、會退出所有群組，且不能再用相同的 email 重新註冊。`,
    // 解除停權用 UnsuspendDialog，訊息寫在元件裡
    unsuspend: ""
  };
  return { title: ROW_ACTION_TEXT[kind].title, message: messages[kind], confirmText: ROW_ACTION_TEXT[kind].confirmText };
});

const ROW_ACTION_API: Record<RowActionKind, (userId: string, years?: number) => Promise<unknown>> = {
  delete: deleteUser,
  suspend: suspendUser,
  unsuspend: unsuspendUser
};

// years 只有解除停權已過期的校外帳號時才會帶
const handleRowAction = async (years?: number): Promise<void> => {
  if (!rowAction.value) return;
  const { kind, user } = rowAction.value;
  rowBusy.value = true;
  rowMessage.value = null;
  try {
    await ROW_ACTION_API[kind](user.user_id, years);
    await loadUsers();
    rowMessage.value = { text: `${ROW_ACTION_TEXT[kind].done} ${user.name}`, error: false };
  } catch (err) {
    rowMessage.value = { text: toAdminErrorMessage(err), error: true };
  } finally {
    rowBusy.value = false;
    rowAction.value = null;
  }
};
</script>

<template>
  <section class="admin-users">
    <div class="admin-users__header">
      <div>
        <p class="admin-users__eyebrow">管理</p>
        <h1>所有使用者</h1>
      </div>

      <div v-if="managedRole" class="admin-users__actions">
        <button class="button button--primary" type="button" @click="openManage('add')">
          新增{{ ROLE_LABELS[managedRole] }}
        </button>
        <button class="button button--danger" type="button" @click="openManage('remove')">
          移除{{ ROLE_LABELS[managedRole] }}
        </button>
      </div>
      <div v-else-if="activeTab === 'normal' || activeTab === 'invitations'" class="admin-users__actions">
        <button class="button button--primary" type="button" @click="inviting = true; inviteMessage = null">
          新增校外使用者
        </button>
      </div>
    </div>

    <p v-if="loading">載入中...</p>
    <p v-else-if="pageError" class="admin-users__error">{{ pageError }}</p>

    <template v-else>
      <div class="tab-bar" role="tablist">
        <button
          v-for="key in TAB_KEYS"
          :key="key"
          type="button"
          class="tab-bar__item"
          :class="{ 'tab-bar__item--active': activeTab === key }"
          role="tab"
          :aria-selected="activeTab === key"
          @click="activeTab = key"
        >
          {{ TAB_LABELS[key] }}（{{ countOf(key) }}）
        </button>
      </div>

      <p
        v-if="inviteMessage && (activeTab === 'normal' || activeTab === 'invitations')"
        class="admin-users__message"
        :class="{ 'admin-users__message--error': inviteMessage.error }"
        role="status"
      >
        {{ inviteMessage.text }}
      </p>

      <p
        v-if="rowMessage && activeTab !== 'invitations'"
        class="admin-users__message"
        :class="{ 'admin-users__message--error': rowMessage.error }"
        role="status"
      >
        {{ rowMessage.text }}
      </p>

      <!-- 邀請中：校外人士還沒完成設定密碼 -->
      <div v-if="activeTab === 'invitations'" class="invitations">
        <article v-for="invitation in invitations" :key="invitation.invitation_id" class="invitation">
          <div class="invitation__info">
            <span class="invitation__email">{{ invitation.email }}</span>
            <span class="muted">
              <span :title="fullTextTitle(invitation.organization)">{{ truncateText(invitation.organization) }}</span>・{{ invitation.valid_years }} 年・
              <template v-if="invitation.status === 'link_expired'"><strong class="invitation__expired">連結已過期</strong></template>
              <template v-else>連結 {{ formatTaipeiDate(invitation.expires_at) }} 到期</template>
            </span>
          </div>
          <div class="invitation__actions">
            <button
              class="button"
              type="button"
              :disabled="invitationBusy === invitation.invitation_id"
              @click="resendInvitation(invitation)"
            >
              {{ invitationBusy === invitation.invitation_id ? "處理中..." : "重寄" }}
            </button>
            <button
              class="button button--danger"
              type="button"
              :disabled="invitationBusy === invitation.invitation_id"
              @click="cancelling = invitation"
            >
              取消
            </button>
          </div>
        </article>
        <p v-if="invitations.length === 0" class="muted">目前沒有邀請中的校外使用者。</p>
      </div>

      <!-- 點姓名進詳細頁 -->
      <AdminUserTable v-else :key="activeTab" :users="usersByRole[activeTab as UserListTab]" :link-to="detailLink">
        <template #action="{ user }">
          <button
            class="button button--small button--danger"
            type="button"
            :disabled="!!blockReason(user)"
            :title="blockReason(user)"
            @click="openRowAction('delete', user)"
          >
            刪除
          </button>
          <button
            v-if="user.status === 'suspended'"
            class="button button--small"
            type="button"
            @click="openRowAction('unsuspend', user)"
          >
            解除停權
          </button>
          <button
            v-else
            class="button button--small button--danger"
            type="button"
            :disabled="!!blockReason(user)"
            :title="blockReason(user)"
            @click="openRowAction('suspend', user)"
          >
            停權
          </button>
        </template>
      </AdminUserTable>
    </template>

    <InviteExternalDialog v-if="inviting" @close="inviting = false" @invited="handleInvited" />
    <DeleteConfirmDialog
      :open="cancelling !== null"
      title="取消邀請"
      :message="`確定要取消 ${cancelling?.email ?? ''} 的邀請嗎？信中的連結會立即失效。`"
      confirm-text="取消邀請"
      :loading="invitationBusy !== null"
      @confirm="confirmCancelInvitation"
      @cancel="cancelling = null"
    />

    <RoleManageDialog
      v-if="manage"
      :mode="manage"
      :role-of="roleOf"
      :current-user-id="currentUserId"
      :feedback="feedback"
      @select="pending = $event"
      @close="manage = null"
    />

    <!-- 放在搜尋視窗後面，才會疊在上層 -->
    <!-- 新增權限用一般確認窗，移除權限用紅色警示窗 -->
    <ConfirmDialog
      :open="pending !== null && !isDangerAction"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :confirm-text="confirmDialog.confirmText"
      :loading="confirming"
      @confirm="handleConfirm"
      @cancel="pending = null"
    />
    <DeleteConfirmDialog
      :open="pending !== null && isDangerAction"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :confirm-text="confirmDialog.confirmText"
      :loading="confirming"
      @confirm="handleConfirm"
      @cancel="pending = null"
    />

    <!-- 列上的操作：解除停權（過期要選延長年數）用一般視窗；停權、刪除會退出所有群組，要先確認組長身分 -->
    <UnsuspendDialog
      v-if="rowAction?.kind === 'unsuspend'"
      :user="rowAction.user"
      :loading="rowBusy"
      @confirm="handleRowAction"
      @cancel="rowAction = null"
    />
    <LeaderCheckDialog
      v-if="rowAction && rowAction.kind !== 'unsuspend'"
      :key="`${rowAction.kind}-${rowAction.user.user_id}`"
      :user="rowAction.user"
      :title="rowDialog.title"
      :message="rowDialog.message"
      :action-text="rowDialog.confirmText"
      :loading="rowBusy"
      @confirm="handleRowAction()"
      @cancel="rowAction = null"
    />
  </section>
</template>

<style scoped>
.admin-users {
  display: grid;
  gap: 22px;
}

.admin-users__header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
}

.admin-users__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

h1 {
  margin: 0;
}

.admin-users__actions {
  display: flex;
  gap: 8px;
}

.admin-users__error {
  margin: 0;
  color: var(--ui-danger);
}

.tab-bar {
  display: flex;
  flex-wrap: wrap;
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




.admin-users__message {
  border-radius: var(--ui-radius);
  margin: 0;
  padding: 12px 16px;
  border: 1px solid #87aa8c;
  background: var(--ui-success-soft);
  color: var(--ui-success);
  font-size: 14px;
  line-height: 1.6;
}

.admin-users__message--error {
  border-color: var(--ui-danger-border);
  background: var(--ui-danger-soft);
  color: var(--ui-danger);
}

.invitations {
  border-top: 2px solid var(--ui-border);
}

/* 固定高度：按鈕固定在右邊，不會因為空間不夠掉到下一行 */
.invitation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 54px;
  padding: 6px 0;
  border-bottom: 1px solid var(--ui-border);
}

.invitation__info {
  display: grid;
  gap: 4px;
  min-width: 0;
  white-space: nowrap;
}

/* Email 保持完整；只有畫面窄到放不下時才用「…」 */
.invitation__email {
  overflow: hidden;
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
}

.invitation__expired {
  color: var(--ui-danger);
}

.invitation__actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
}

.muted {
  color: var(--ui-text-muted);
  font-size: 14px;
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

.button--primary:hover {
  background: var(--ui-panel);
  color: var(--ui-text);
}

.button--danger {
  border-color: var(--ui-danger);
  color: var(--ui-danger);
}

.button--danger:hover {
  background: var(--ui-danger);
  color: #fff;
}

.button--small {
  min-height: 30px;
  padding: 4px 12px;
}

.button:disabled,
.button:disabled:hover {
  border-color: var(--ui-border);
  background: var(--ui-panel);
  color: var(--ui-text-muted);
  cursor: not-allowed;
}
</style>
