import type { AccountType, EnrollmentInfo } from "@/modules/auth/types/auth.types";
import type { ApiEnvelope } from "@/shared/api/http";
import type {
  Group,
  GroupInfo,
  ProjectFilters,
  ProjectListItem,
  ProjectPhaseTab
} from "@/modules/workspace/types/workspace.types";
import type { OrganizationOption } from "@/shared/utils/organization";

export type UserRole = "admin" | "db_editor" | "normal";
export type ManagedRole = "admin" | "db_editor";
export type RoleAction = "add" | "remove";

// 邀請中不是角色，但在所有使用者頁面中也是分頁
export type UserTab = UserRole | "invitations";
export type UserListTab = Exclude<UserTab, "invitations">;

export type ReviewDecision = "approve" | "reject";

export interface AdminUser {
  user_id: string;
  campus_id: string;
  name: string;
  // 只有在學驗證清單會帶：上傳在學證明的時間
  submitted_at?: string;
  // nccu 政大師生；external 校外人士（沒有學號，顯示所屬單位）
  account_type?: AccountType;
  organization?: string | null;
}

export type AdminUserStatus = "active" | "suspended";
// 停權原因：suspended 管理員停權；enrollment_expired 在學驗證逾期；external_expired 使用期限到期
export type SuspendReason = "suspended" | "enrollment_expired" | "external_expired";

// 所有使用者列表的一列（搜尋視窗仍用 AdminUser）
export interface AdminUserRow extends Omit<AdminUser, "campus_id"> {
  // 舊的教職員帳號沒有編號
  campus_id: string | null;
  email: string;
  status: AdminUserStatus;
  suspend_reason?: SuspendReason | null;
  account_type: AccountType;
  // 校外帳號的使用期限
  valid_until?: string | null;
}

export type UserListField =
  | "admin"
  | "db_editor"
  | "normal_user";

export interface AllUserResponse extends ApiEnvelope, Record<UserListField, AdminUserRow[]> {}

// 在學驗證：等待審核的使用者，submitted_at 是上傳時間
export interface PendingEnrollmentsResponse extends ApiEnvelope {
  users: (AdminUserRow & { submitted_at: string })[];
}

export interface SearchUserResponse extends ApiEnvelope {
  users: AdminUser[];
}

export interface AdminUserDetail {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  campus_id?: string | null;
  enrollment?: EnrollmentInfo;
  account_type?: AccountType;
  organization?: string | null;
  valid_until?: string | null;
}

// 校外人士邀請（還沒完成設定密碼的）
export interface ExternalInvitation {
  invitation_id: string;
  email: string;
  organization: string;
  valid_years: number;
  expires_at: string;
  create_time: string | null;
  // pending 連結有效；link_expired 連結已過期，可以重寄
  status: "pending" | "link_expired";
}

export interface ExternalInvitationsResponse extends ApiEnvelope {
  invitations: ExternalInvitation[];
}

export interface ExternalInvitePayload {
  email: string;
  organization: string;
  valid_years: number;
}

// 停權、刪除前確認：使用者擔任組長的群組；leader_count 只算未停權的組長
export interface LeaderGroup {
  group_id: string;
  title: string;
  leader_count: number;
  is_only_leader: boolean;
}

export interface UserLeaderGroupsResponse extends ApiEnvelope {
  leader_groups: LeaderGroup[];
}

export interface ExtendExternalResponse extends ApiEnvelope {
  valid_until: string;
}

export interface OneUserResponse extends ApiEnvelope, AdminUserDetail {}

export interface AllGroupsResponse extends ApiEnvelope {
  agree_groups: Group[];
  in_progress_groups: Group[];
  disagree_groups: Group[];
}

export interface OneGroupResponse extends ApiEnvelope, GroupInfo {}

// 所有專案的第一層分頁
export type AdminProjectScope = "all" | "personal" | "group";

export interface AdminProjectQuery extends ProjectFilters {
  scope: AdminProjectScope;
  page: number;
  page_size: number;
}

// 專案 API 不包 ApiEnvelope
export interface AdminProjectPage {
  items: ProjectListItem[];
  total: number;
  page: number;
  page_size: number;
  scope_counts: Record<AdminProjectScope, number>;
  // 目前 scope 底下各狀態的數量
  phase_counts: Record<ProjectPhaseTab, number>;
  // 所屬單位下拉選單，專案數多的排前面
  organizations: OrganizationOption[];
}
