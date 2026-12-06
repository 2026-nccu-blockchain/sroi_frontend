import { httpClient, type ApiEnvelope } from "@/shared/api/http";
import type {
  ExtendExternalResponse,
  ExternalInvitationsResponse,
  ExternalInvitePayload,
  AdminProjectPage,
  AdminProjectQuery,
  AllGroupsResponse,
  AllUserResponse,
  ManagedRole,
  OneGroupResponse,
  OneUserResponse,
  UserLeaderGroupsResponse,
  PendingEnrollmentsResponse,
  RoleAction,
  SearchUserResponse
} from "@/modules/admin/types/admin.types";

const ROLE_ENDPOINTS: Record<ManagedRole, Record<RoleAction, string>> = {
  admin: { add: "add_admin", remove: "remove_admin" },
  db_editor: { add: "add_db_editor", remove: "remove_db_editor" }
};

export const getAllUsers = (): Promise<AllUserResponse> =>
  httpClient.get<AllUserResponse>("/admin/all_user");

export const searchUsers = (search: string): Promise<SearchUserResponse> =>
  httpClient.get<SearchUserResponse>(`/admin/search_user?${new URLSearchParams({ Search: search })}`);

export const updateUserRole = (role: ManagedRole, action: RoleAction, userId: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/${ROLE_ENDPOINTS[role][action]}/${encodeURIComponent(userId)}`);

// 停權：只能停權一般使用者；停權後不能登入，也不能用相同的學號（email 前綴）重新註冊
// 停權、刪除前確認使用者是哪些群組的組長；是唯一組長的群組要先調整，後端才允許停權或刪除
export const getUserLeaderGroups = (userId: string): Promise<UserLeaderGroupsResponse> =>
  httpClient.get<UserLeaderGroupsResponse>(`/admin/user_leader_groups/${encodeURIComponent(userId)}`);

export const suspendUser = (userId: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/suspend_user/${encodeURIComponent(userId)}`);

// 解除停權：可以再登入，停權時退出的群組不會自動加回。
// 校外帳號已過使用期限時要帶 years 一併延長；學生在學驗證逾期，後端會改成明年再驗證
export const unsuspendUser = (userId: string, years?: number): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/unsuspend_user/${encodeURIComponent(userId)}`, years ? { years } : {});

// 刪除：只能刪除一般使用者；跟停權不同，之後可以用相同 email 重新註冊
export const deleteUser = (userId: string): Promise<ApiEnvelope> =>
  httpClient.delete<ApiEnvelope>(`/admin/delete_user/${encodeURIComponent(userId)}`);

export const getOneUser = (userId: string): Promise<OneUserResponse> =>
  httpClient.get<OneUserResponse>(`/admin/one_user/${encodeURIComponent(userId)}`);

// 在學驗證：待審清單、查看證明檔案、通過（延長一年）、退回（要填原因）
export const getPendingEnrollments = (): Promise<PendingEnrollmentsResponse> =>
  httpClient.get<PendingEnrollmentsResponse>("/admin/pending_enrollments");

export const getEnrollmentProof = (verificationId: string): Promise<Blob> =>
  httpClient.getBlob(`/admin/enrollment_proof/${encodeURIComponent(verificationId)}`);

export const approveEnrollment = (verificationId: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/approve_enrollment/${encodeURIComponent(verificationId)}`);

export const rejectEnrollment = (verificationId: string, reason: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/reject_enrollment/${encodeURIComponent(verificationId)}`, { reason });

export const getAllGroups = (): Promise<AllGroupsResponse> =>
  httpClient.get<AllGroupsResponse>("/admin/all_groups");

export const getOneGroup = (groupId: string): Promise<OneGroupResponse> =>
  httpClient.get<OneGroupResponse>(`/admin/one_group/${encodeURIComponent(groupId)}`);

export const approveGroup = (groupId: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/confirm_group/${encodeURIComponent(groupId)}`);

export const getAllProjects = (query: AdminProjectQuery): Promise<AdminProjectPage> => {
  const params = new URLSearchParams({
    scope: query.scope,
    page: String(query.page),
    page_size: String(query.page_size)
  });
  const optional: [string, string][] = [
    ["name", query.name],
    ["organization", query.organization],
    ["owner", query.owner],
    ["begin_from", query.beginFrom],
    ["end_to", query.endTo],
    ["active_from", query.activeFrom],
    ["active_to", query.activeTo]
  ];
  for (const [key, value] of optional) if (value.trim()) params.set(key, value.trim());
  // 狀態複選：?phase=a&phase=b
  for (const phase of query.phases) params.append("phase", phase);
  return httpClient.get<AdminProjectPage>(`/project/all?${params}`);
};

export const rejectGroup = (groupId: string, reason: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/unconfirm_group/${encodeURIComponent(groupId)}`, { reason });

// 校外人士：邀請（寄 7 天有效的設定密碼連結）、邀請清單、重寄、取消、延長使用期限
export const inviteExternal = (payload: ExternalInvitePayload): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>("/admin/external_invitations", payload);

export const getExternalInvitations = (): Promise<ExternalInvitationsResponse> =>
  httpClient.get<ExternalInvitationsResponse>("/admin/external_invitations");

export const resendExternalInvitation = (invitationId: string): Promise<ApiEnvelope> =>
  httpClient.post<ApiEnvelope>(`/admin/external_invitations/${encodeURIComponent(invitationId)}/resend`);

export const cancelExternalInvitation = (invitationId: string): Promise<ApiEnvelope> =>
  httpClient.delete<ApiEnvelope>(`/admin/external_invitations/${encodeURIComponent(invitationId)}`);

export const extendExternal = (userId: string, years: number): Promise<ExtendExternalResponse> =>
  httpClient.post<ExtendExternalResponse>(`/admin/extend_external/${encodeURIComponent(userId)}`, { years });

