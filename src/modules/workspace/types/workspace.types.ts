import type { ApiEnvelope } from "@/shared/api/http";
import type { DateFilters } from "@/shared/utils/dateFilter";
import type { ProxyCurrency } from "@/modules/proxy-variables/api/financialProxy.api";

export type ProjectStatus = "draft" | "published";

export interface ProjectStakeholder {
  stakeholder_id?: string;
  name: string;
  // 關係、類型：選「其他」時是自訂文字
  relation: string;
  stakeholder_type: string;
  notes: string;
  pre_form_id?: string | null;
  post_form_id?: string | null;
  position?: number;
}

export interface ProjectOutcome {
  outcome_id?: string;
  // 所屬利害關係人；舊資料可能沒有
  stakeholder_id?: string | null;
  name: string;
  position?: number;
}

export interface ProjectCost {
  cost_id: string;
  stakeholder_id?: string | null;
  name: string;
  // 原幣單價
  price: number;
  currency: ProxyCurrency;
  exchange_rate_month: string | null;
  exchange_rate: string | null;
  quantity: number;
  funding_source: string;
  position: number;
  create_time?: string | null;
  update_time?: string | null;
}

export interface ProjectCostPayload {
  // 沒帶就是新增
  cost_id?: string;
  name: string;
  price: number;
  currency: ProxyCurrency;
  exchange_rate_month: string | null;
  quantity: number;
  funding_source: string;
}

// 編輯頁上尚未儲存的利害關係人（含他的成果與成本）
// key：已儲存的用後端 id，新增的用 new-n，讓尚未儲存的項目也能互相對應
export interface StakeholderDraft {
  key: string;
  stakeholder_id?: string;
  name: string;
  relation: string;
  stakeholder_type: string;
  notes: string;
  pre_form_id: string | null;
  post_form_id: string | null;
  outcomes: Array<Pick<ProjectOutcome, "outcome_id" | "name">>;
  costs: Array<ProjectCostPayload & { key: string; exchange_rate: string | null }>;
}

export interface ProjectCostsResponse {
  project_id: string;
  costs: ProjectCost[];
  total_cost: number;
}

export interface ProjectInterviewFile {
  file_id: string;
  stakeholder_id: string;
  original_name: string;
  content_type: string;
  size_bytes: number;
  create_time: string | null;
}

// 上傳到暫存資料夾的訪綱，儲存專案前不會寫入資料庫
export interface TempInterviewFile {
  temp_file_id: string;
  original_name: string;
  content_type: string;
  size_bytes: number;
}

export interface LinkedProjectForm {
  form_id: string;
  stakeholder_id?: string | null;
  title?: string | null;
  status: "draft" | "published" | "closed";
}

// 依專案期間計算的進度狀態；有 closed_at 是已結案，送出發布後（review_requested_at）是審核中，審核同意（published_at）是已發布
export type ProjectPhase = "not_started" | "in_progress" | "pending_close" | "closed" | "reviewing" | "published";
export type ProjectPhaseTab = ProjectPhase | "all";

// 專案列表的搜尋條件；空字串、空陣列代表不限；時間條件是 "YYYY-MM"（台灣時間）
export interface ProjectFilters extends DateFilters {
  name: string;
  organization: string;
  // 只有管理員所有專案有擁有者欄位
  owner: string;
  phases: ProjectPhase[];
}

export interface WorkspaceProject {
  project_id: string;
  // 個人專案只有 owner_id，群組專案只有 group_id
  owner_id: string | null;
  group_id: string | null;
  created_by: string;
  my_role?: GroupRole | null;
  // 是否為專案成員；從共用資料庫檢視別人的已發布專案時是 false
  is_member?: boolean;
  // 作者姓名；目前只有共用資料庫、管理員的列表會帶
  creator_name?: string | null;
  // 群組名稱；只有管理員的所有專案列表會帶
  group_title?: string | null;
  name: string;
  organization: string;
  description: string;
  actual_input_cost: number;
  begin: string;
  end: string;
  status: ProjectStatus;
  // 結案、送審、發布至資料庫的時間；null 表示還沒（審核不同意時 review_requested_at 會清回 null）
  closed_at: string | null;
  review_requested_at?: string | null;
  published_at: string | null;
  // 群組專案草稿：只有建立者看得到，公開後組員才看得到
  is_draft?: boolean;
  forms: LinkedProjectForm[];
  stakeholders: ProjectStakeholder[];
  outcomes: ProjectOutcome[];
  costs: ProjectCost[];
  interview_files: ProjectInterviewFile[];
  create_time?: string | null;
  update_time?: string | null;
}

// 專案列表只需要這些欄位；WorkspaceProject 也符合，所以我的專案、群組專案照舊傳整包
export type ProjectListItem = Pick<
  WorkspaceProject,
  | "project_id"
  | "owner_id"
  | "group_id"
  | "name"
  | "organization"
  | "begin"
  | "end"
  | "status"
  | "closed_at"
  | "review_requested_at"
  | "published_at"
  | "is_draft"
  | "creator_name"
  | "group_title"
> & {
  forms?: WorkspaceProject["forms"];
};

export interface ProjectPayload {
  name: string;
  organization: string;
  description: string;
  begin: string;
  end: string;
  // 成果與成本放在各利害關係人底下
  stakeholders: Array<Omit<ProjectStakeholder, "position"> & {
    outcomes?: Array<Pick<ProjectOutcome, "outcome_id" | "name">>;
    costs?: ProjectCostPayload[];
    // 只有更新時會帶：要保留的已儲存訪綱，以及這次要存入的暫存訪綱
    interview_file_ids?: string[];
    temp_file_ids?: string[];
  }>;
}

export interface OutcomeValuation {
  outcome_id: string;
  outcome_name: string;
  position: number;
  quantity: number;
  financial_proxy_id: string | null;
  financial_proxy_name: string | null;
  financial_proxy_note: string | null;
  financial_proxy_value: number | null;
  financial_proxy_amount: string | null;
  financial_proxy_currency: string | null;
  exchange_rate_month: string | null;
  exchange_rate: string | null;
  exchange_rate_date: string | null;
  deadweight_rate: number;
  attribution_rate: number;
  displacement_rate: number;
  duration_years: number;
  dropoff_rate: number;
  is_included: boolean;
  scale_score: number | null;
  scale_answer_count: number;
  scale_passing_question_count: number;
  suggested_eligible: boolean | null;
  calculated_value: number | null;
}

export interface StakeholderSROI {
  project_id: string;
  project_name: string;
  stakeholder_id: string;
  stakeholder_name: string;
  stakeholder_role: string;
  position: number;
  input_cost: number;
  outcomes: OutcomeValuation[];
  total_social_value: number | null;
  sroi_ratio: number | null;
}

export interface StakeholderSROIPayload {
  outcomes: Array<Pick<OutcomeValuation,
    "outcome_id" | "financial_proxy_id" | "deadweight_rate" |
    "attribution_rate" | "displacement_rate" | "duration_years" | "dropoff_rate" | "exchange_rate_month"
  >>;
}

export interface ProjectSROI {
  input_cost: string;
  total_social_value: string | null;
  sroi_ratio: string | null;
  included_outcome_count: number;
  missing_proxy_count: number;
  missing_exchange_rate_count: number;
}

// 只有建立時能指定專案位置，建立後不能在個人 / 群組之間移動
export interface ProjectCreatePayload extends ProjectPayload {
  // 不帶就是個人專案
  group_id?: string | null;
}

// 後端 Group.status 的值
export type GroupReviewStatus = "verified" | "in_progress" | "unverified";

export interface Group {
  group_id: string;
  title: string;
  desc: string;
  begin: string;
  end: string;
  // 只有不同意的群組會帶
  reason?: string;
  // 只有管理員的所有群組會帶
  creator?: GroupUser | null;
  // 只有群組列表會帶：所有組長，依加入時間由早到晚
  leaders?: GroupUser[];
}

export interface GroupBuckets {
  verified: Group[];
  inProgress: Group[];
  unverified: Group[];
}

export type GroupBucketKey = keyof GroupBuckets;

export interface GroupListResponse extends ApiEnvelope {
  verified_groups: Group[];
  in_progress_groups: Group[];
  unverified_groups: Group[];
}

export interface GroupPayload {
  title: string;
  desc: string;
  begin: string; // "YYYY-MM-DDT00:00:00+08:00"
  end: string; // "YYYY-MM-DDT23:59:59+08:00"
}

export interface GroupUser {
  user_id: string;
  // 資料庫允許空值，舊帳號可能沒有學號
  campus_id: string | null;
  name: string;
}

export type GroupRole = "leader" | "editor" | "viewer";

export interface GroupMemberUser extends GroupUser {
  group_role?: GroupRole | null;
}

export interface GroupInfo extends Group {
  status: GroupReviewStatus;
  group_leaders: GroupUser[];
  // 編輯者與檢視者，用 group_role 區分
  group_members: GroupMemberUser[];
}

export interface GroupInfoResponse extends ApiEnvelope, GroupInfo {}

export interface GroupRoleResponse extends ApiEnvelope {
  // 管理員查自己不在的群組時不會帶
  group_role?: GroupRole | null;
}

export interface GroupMember extends GroupUser {
  role: GroupRole;
}

export interface GroupUserSearchResponse extends ApiEnvelope {
  users: GroupUser[];
}

export interface InviteMemberPayload {
  user_id: string;
  group_role?: GroupRole;
}

export interface ChangeRolePayload {
  user_id: string;
  group_role: GroupRole;
}
