<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { PROJECT_REVIEWER_ROLES } from "@/modules/auth/constants";
import { useAuthStore } from "@/modules/auth/store/auth.store";
import {
  downloadProjectInterviewFile,
  getProject,
  getProjectSROI,
  reviewProject,
  uploadTempInterviewFile
} from "@/modules/workspace/api/workspace.api";
import ConfirmDialog from "@/modules/workspace/components/ConfirmDialog.vue";
import InterviewUploadDialog from "@/modules/workspace/components/InterviewUploadDialog.vue";
import ProjectPhaseBadge from "@/modules/workspace/components/ProjectPhaseBadge.vue";
import ProjectReviewDialog from "@/modules/workspace/components/ProjectReviewDialog.vue";
import StakeholderDialog from "@/modules/workspace/components/StakeholderDialog.vue";
import { projectReturnQuery } from "@/modules/workspace/composables/useProjectFilters";
import { useVerifiedGroups } from "@/modules/workspace/composables/useVerifiedGroups";
import { getProjectPhase, toProjectErrorMessage } from "@/modules/workspace/constants";
import { useProjectStore } from "@/modules/workspace/store/project.store";
import type {
  Group,
  GroupRole,
  LinkedProjectForm,
  ProjectPayload,
  ProjectSROI,
  StakeholderDraft,
  WorkspaceProject
} from "@/modules/workspace/types/workspace.types";
import { ApiError } from "@/shared/api/error-handler";
import { HttpError } from "@/shared/api/http";
import BaseModal from "@/shared/components/BaseModal.vue";
import DateInput from "@/shared/components/DateInput.vue";
import { totalCostsTwd } from "@/modules/workspace/utils/projectCosts";
import { useDeleteConfirm } from "@/shared/composables/useDeleteConfirm";
import DeleteConfirmDialog from "@/shared/components/DeleteConfirmDialog.vue";
import { useUnsavedChanges } from "@/shared/composables/useUnsavedChanges";
import { currentTaipeiYear, monthEndIso, monthStartIso, toMonthValue } from "@/shared/utils/date";
import { formatFileSize } from "@/shared/utils/format";

// 所有內容（含利害關係人的成果、成本與訪綱）都先改在畫面上，按「儲存專案」才一次存入

interface DraftInterviewFile {
  key: string;
  stakeholderKey: string;
  original_name: string;
  size_bytes: number;
  // 已儲存的檔案
  file_id?: string;
  // 已上傳到暫存資料夾、還沒儲存的檔案；下載時直接用本機的 file
  temp_file_id?: string;
  file?: File;
}

let newKeySeed = 0;
const newKey = (): string => `new-${++newKeySeed}`;

const route = useRoute();
const router = useRouter();
const projectStore = useProjectStore();
const projectId = computed(() => typeof route.params.projectId === "string" ? route.params.projectId : "");
const isNew = computed(() => !projectId.value);
const loading = ref(true);
const saving = ref(false);
const error = ref("");
const savedMessage = ref("");
const uploadingInterviewFile = ref(false);
const interviewFiles = ref<DraftInterviewFile[]>([]);
const projectForms = ref<LinkedProjectForm[]>([]);
const formGroups = computed(() => [
  { id: "shared", title: "專案共用表單", forms: projectForms.value.filter((form) => !form.stakeholder_id) },
  { id: "stakeholder", title: "利害關係人表單", forms: projectForms.value.filter((form) => form.stakeholder_id) }
].filter((group) => group.forms.length));
const formsByStakeholder = computed(() => {
  const forms = new Map<string, LinkedProjectForm>();
  for (const form of projectForms.value) {
    if (form.stakeholder_id) forms.set(form.stakeholder_id, form);
  }
  return forms;
});
const currentYear = currentTaipeiYear();
const beginMonth = ref(`${currentYear}-01`);
const endMonth = ref(`${currentYear}-12`);
const stakeholderDialogOpen = ref(false);
// 正在編輯的利害關係人；null 表示新增
const editingStakeholder = ref<StakeholderDraft | null>(null);
// 最後一次儲存（或載入）時的內容，用來判斷有沒有未儲存的修改
const savedSnapshot = ref("");
// 已儲存（或載入）的專案期間；狀態只依這份計算，畫面上改年月要等儲存後才會變
const savedPeriod = ref<Pick<WorkspaceProject, "begin" | "end" | "closed_at" | "published_at" | "review_requested_at"> | null>(null);
const projectPhase = computed(() => (savedPeriod.value ? getProjectPhase(savedPeriod.value) : null));
const publishedAt = computed(() => savedPeriod.value?.published_at ?? null);

// 專案位置：null 是個人專案。新增時可選擇，入口網址 ?group= 帶入預設群組，建立後不能移動
const { load: loadGroups, loadCreatable, titleOf } = useVerifiedGroups();
const creatableGroups = ref<Group[]>([]);
const ownerGroupId = ref<string | null>(null);
const myRole = ref<GroupRole>("leader");
// 群組專案草稿：只有建立者看得到，所以打得開草稿的人一定是建立者
const isDraft = ref(false);
const isViewer = computed(() => myRole.value === "viewer");
// 審核中、已發布一定已結案
const isClosed = computed(() =>
  projectPhase.value === "closed" || projectPhase.value === "reviewing" || projectPhase.value === "published"
);
// 檢視者或已結案都只能查看
const readOnly = computed(() => isViewer.value || isClosed.value);
type EditorTab = "info" | "stakeholders" | "interviews" | "forms";

const EDITOR_TABS: { key: EditorTab; label: string }[] = [
  { key: "info", label: "專案資料" },
  { key: "stakeholders", label: "利害關係人" },
  { key: "interviews", label: "訪綱附件" },
  { key: "forms", label: "專案表單" }
];

const isEditorTab = (value: unknown): value is EditorTab =>
  typeof value === "string" && EDITOR_TABS.some((tab) => tab.key === value);

// 分頁存在網址的 ?tab=；新增專案只有「專案資料」可以用
const activeTab = computed<EditorTab>({
  get: () => (!isNew.value && isEditorTab(route.query.tab) ? route.query.tab : "info"),
  set: (tab) => {
    const { tab: _removed, form: _form, ...rest } = route.query;
    void router.replace({ query: tab === "info" ? rest : { ...rest, tab } });
  }
});
const focusedFormId = computed(() =>
  activeTab.value === "forms" && typeof route.query.form === "string" ? route.query.form : ""
);

watch([focusedFormId, loading], async ([formId, isLoading]) => {
  if (!formId || isLoading) return;
  await nextTick();
  const card = document.getElementById(`project-form-${formId}`);
  card?.focus({ preventScroll: true });
  card?.scrollIntoView({ block: "nearest" });
}, { immediate: true });

const stakeholderFormLink = (stakeholder: StakeholderDraft) => ({
  name: "project-edit",
  params: { projectId: projectId.value },
  query: {
    ...route.query,
    tab: "forms",
    form: formsByStakeholder.value.get(stakeholder.stakeholder_id ?? "")?.form_id
  }
});

// 從列表進來時網址帶著 ?phase=，從共用資料庫進來帶著 ?from=database，從審核專案分頁進來帶著 ?from=review，
// 從管理員所有專案進來帶著 ?from=admin；去 SROI 頁也帶著，繞回來才不會弄丟
const isMember = ref(true);
const fromAdmin = computed(() => route.query.from === "admin");
// 從管理員的群組頁進來帶著 ?from=admin-group
const fromAdminGroup = computed(() => route.query.from === "admin-group");
const fromReview = computed(() => route.query.from === "review");
// 管理員不一定是成員，從管理員頁面進來時不要被當成共用資料庫
const fromDatabase = computed(
  () =>
    !fromAdmin.value &&
    !fromAdminGroup.value &&
    (route.query.from === "database" || fromReview.value || !isMember.value)
);
const phaseQuery = computed(() => projectReturnQuery(route.query));
const backTo = computed(() => {
  if (fromAdmin.value || fromAdminGroup.value) {
    const { from: _from, ...query } = phaseQuery.value;
    if (fromAdmin.value) return { name: "admin-projects", query };
    return ownerGroupId.value
      ? { name: "admin-group-detail", params: { groupId: ownerGroupId.value }, query }
      : { name: "admin-groups" };
  }
  if (fromReview.value) return { name: "project-catalog", query: { tab: "review" } };
  if (fromDatabase.value) return { name: "project-catalog" };
  const query = phaseQuery.value;
  return ownerGroupId.value
    ? { name: "group-detail", params: { groupId: ownerGroupId.value }, query }
    : { name: "my-projects", query };
});
const backLabel = computed(() =>
  fromAdmin.value
    ? "← 返回所有專案"
    : fromAdminGroup.value ? "← 返回群組"
    : fromDatabase.value ? "← 返回專案資料庫" : ownerGroupId.value ? "← 返回群組" : "← 返回我的專案"
);
// 編輯時只有群組專案顯示所屬群組
const ownerLabel = computed(() => `群組・${titleOf(ownerGroupId.value)}`);

const draft = reactive<Omit<ProjectPayload, "begin" | "end" | "stakeholders"> & { stakeholders: StakeholderDraft[] }>({
  name: "",
  organization: "",
  description: "",
  stakeholders: []
});

// 沒填名稱的利害關係人儲存時會被略過，所以不能上傳檔案
const namedStakeholders = computed(() => draft.stakeholders.filter((item) => item.name.trim()));

const filesOf = (stakeholderKey: string): DraftInterviewFile[] =>
  interviewFiles.value.filter((file) => file.stakeholderKey === stakeholderKey);

const MAX_INTERVIEW_FILE_SIZE = 10 * 1024 * 1024;

// 訪綱列表的篩選，空字串表示全部訪綱；選到某位利害關係人才能上傳，檔案就歸給他
const interviewFilter = ref("");
const visibleFiles = computed(() =>
  interviewFilter.value ? filesOf(interviewFilter.value) : interviewFiles.value
);
const stakeholderNameOf = (key: string): string =>
  draft.stakeholders.find((item) => item.key === key)?.name ?? "";

// 正在篩選的利害關係人被移除時，改回全部訪綱
watch(
  () => namedStakeholders.value.map((item) => item.key).join(),
  () => {
    if (interviewFilter.value && !namedStakeholders.value.some((item) => item.key === interviewFilter.value)) {
      interviewFilter.value = "";
    }
  }
);

const uploadDialogOpen = ref(false);
// 有值時跳出「上傳失敗」的提醒
const uploadFailure = ref("");
const TOO_LARGE_MESSAGE = "檔案超過 10 MB 上限，請壓縮或拆分後再上傳。";

const stakeholderCost = (stakeholder: StakeholderDraft): number | null => totalCostsTwd(stakeholder.costs);

// 總成本是所有利害關係人的成本加總；儲存前先在畫面上試算，儲存後的值以後端加總為準
const totalCost = computed(() => totalCostsTwd(namedStakeholders.value.flatMap((stakeholder) => stakeholder.costs)));

const formTitleOf = (formId: string | null): string =>
  formId ? projectForms.value.find((form) => form.form_id === formId)?.title || "未命名表單" : "不指定";

const hydrate = (project: WorkspaceProject): void => {
  draft.name = project.name;
  draft.organization = project.organization;
  draft.description = project.description;
  beginMonth.value = toMonthValue(project.begin);
  endMonth.value = toMonthValue(project.end);
  savedPeriod.value = {
    begin: project.begin,
    end: project.end,
    closed_at: project.closed_at,
    review_requested_at: project.review_requested_at ?? null,
    published_at: project.published_at
  };
  // 成果、成本在回應裡是整個專案一份清單，依 stakeholder_id 分給各利害關係人
  draft.stakeholders = project.stakeholders.map((stakeholder) => ({
    key: stakeholder.stakeholder_id ?? newKey(),
    stakeholder_id: stakeholder.stakeholder_id,
    name: stakeholder.name,
    relation: stakeholder.relation ?? "",
    stakeholder_type: stakeholder.stakeholder_type ?? "",
    notes: stakeholder.notes,
    pre_form_id: stakeholder.pre_form_id ?? null,
    post_form_id: stakeholder.post_form_id ?? null,
    outcomes: project.outcomes
      .filter((outcome) => outcome.stakeholder_id === stakeholder.stakeholder_id)
      .map(({ outcome_id, name }) => ({ outcome_id, name })),
    costs: (project.costs ?? [])
      .filter((cost) => cost.stakeholder_id === stakeholder.stakeholder_id)
      .map((cost) => ({
        key: cost.cost_id,
        cost_id: cost.cost_id,
        name: cost.name,
        price: Number(cost.price),
        currency: cost.currency ?? "TWD",
        exchange_rate_month: cost.exchange_rate_month ?? null,
        exchange_rate: cost.exchange_rate ?? null,
        quantity: Number(cost.quantity),
        funding_source: cost.funding_source
      }))
  }));
  interviewFiles.value = (project.interview_files ?? []).map((file) => ({
    key: file.file_id,
    stakeholderKey: file.stakeholder_id,
    original_name: file.original_name,
    size_bytes: file.size_bytes,
    file_id: file.file_id
  }));
  projectForms.value = project.forms ?? [];
  ownerGroupId.value = project.group_id;
  isDraft.value = Boolean(project.group_id && project.is_draft);
  myRole.value = project.my_role ?? "leader";
  isMember.value = project.is_member ?? true;
  savedSnapshot.value = snapshot();
};

const uploadInterviewFile = async (file: File): Promise<void> => {
  // 上傳期間切換下拉選單，檔案仍歸給打開彈窗時選的人
  const stakeholderKey = interviewFilter.value;
  if (!projectId.value || !stakeholderKey) return;
  // 先在前端擋，不用等檔案傳完才知道太大
  if (file.size > MAX_INTERVIEW_FILE_SIZE) {
    uploadFailure.value = `「${file.name}」大小為 ${formatFileSize(file.size)}。${TOO_LARGE_MESSAGE}`;
    return;
  }
  uploadingInterviewFile.value = true;
  try {
    const uploaded = await uploadTempInterviewFile(projectId.value, file);
    interviewFiles.value = [...interviewFiles.value, {
      key: uploaded.temp_file_id,
      stakeholderKey,
      original_name: uploaded.original_name,
      size_bytes: uploaded.size_bytes,
      temp_file_id: uploaded.temp_file_id,
      file
    }];
    uploadDialogOpen.value = false;
  } catch (caught) {
    // 30005 是後端的大小限制；413 是伺服器前面的代理擋下來的
    const tooLarge = (caught instanceof HttpError && caught.status === 413)
      || (caught instanceof ApiError && caught.statusCode === "30005");
    uploadFailure.value = tooLarge ? TOO_LARGE_MESSAGE : toProjectErrorMessage(caught, "上傳訪綱失敗");
  } finally {
    uploadingInterviewFile.value = false;
  }
};

const saveBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const downloadInterviewFile = async (file: DraftInterviewFile): Promise<void> => {
  if (file.file) {
    saveBlob(file.file, file.original_name);
    return;
  }
  if (!file.file_id) return;
  try {
    saveBlob(await downloadProjectInterviewFile(projectId.value, file.file_id), file.original_name);
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "下載訪綱失敗");
  }
};

const { deleteDialog, askDelete, answerDelete } = useDeleteConfirm();

const removeInterviewFile = async (file: DraftInterviewFile): Promise<void> => {
  const confirmed = await askDelete({
    title: "刪除訪綱",
    message: file.temp_file_id
      ? `確定要刪除「${file.original_name}」嗎？`
      : `確定要刪除「${file.original_name}」嗎？按「儲存專案」後才會生效。`
  });
  if (confirmed) interviewFiles.value = interviewFiles.value.filter((item) => item.key !== file.key);
};

const openStakeholderDialog = (stakeholder: StakeholderDraft | null = null): void => {
  editingStakeholder.value = stakeholder;
  stakeholderDialogOpen.value = true;
};

const closeStakeholderDialog = (): void => {
  stakeholderDialogOpen.value = false;
  editingStakeholder.value = null;
};

// 彈窗的「儲存」只更新畫面上的資料，按「儲存專案」才存入資料庫
const saveStakeholder = (stakeholder: StakeholderDraft): void => {
  const index = draft.stakeholders.findIndex((item) => item.key === stakeholder.key);
  if (index >= 0) draft.stakeholders.splice(index, 1, stakeholder);
  else draft.stakeholders.push(stakeholder);
  closeStakeholderDialog();
};

const removeStakeholder = async (index: number): Promise<void> => {
  const target = draft.stakeholders[index];
  if (!target) return;
  const fileCount = filesOf(target.key).length;
  const details = [
    target.outcomes.length ? `${target.outcomes.length} 個成果` : "",
    target.costs.length ? `${target.costs.length} 筆成本` : "",
    fileCount ? `${fileCount} 個訪綱檔案` : ""
  ].filter(Boolean);
  const confirmed = await askDelete({
    title: "移除利害關係人",
    message: details.length
      ? `確定要移除「${target.name}」嗎？以下資料會一併刪除，按「儲存專案」後才會生效：`
      : `確定要移除「${target.name}」嗎？按「儲存專案」後才會生效。`,
    details,
    confirmText: "移除"
  });
  if (!confirmed) return;
  // 等待期間清單可能變動，用 key 重新找位置
  const current = draft.stakeholders.findIndex((item) => item.key === target.key);
  if (current >= 0) draft.stakeholders.splice(current, 1);
  interviewFiles.value = interviewFiles.value.filter((file) => file.stakeholderKey !== target.key);
};

const formatMoney = (value: number | string | null): string => value === null
  ? "儲存後換算"
  : `${Number(value || 0).toLocaleString("zh-TW", { maximumFractionDigits: 2 })} 元`;

const normalizedPayload = (): ProjectPayload => ({
  name: draft.name.trim(),
  organization: draft.organization.trim(),
  description: draft.description.trim(),
  begin: monthStartIso(beginMonth.value),
  end: monthEndIso(endMonth.value),
  stakeholders: namedStakeholders.value.map((item) => ({
    stakeholder_id: item.stakeholder_id,
    name: item.name.trim(),
    relation: item.relation.trim(),
    stakeholder_type: item.stakeholder_type.trim(),
    notes: item.notes.trim(),
    pre_form_id: item.pre_form_id || null,
    post_form_id: item.post_form_id || null,
    outcomes: item.outcomes
      .filter((outcome) => outcome.name.trim())
      .map((outcome) => ({ outcome_id: outcome.outcome_id, name: outcome.name.trim() })),
    costs: item.costs.map((cost) => ({
      cost_id: cost.cost_id,
      name: cost.name.trim(),
      price: Number(cost.price),
      currency: cost.currency,
      exchange_rate_month: cost.exchange_rate_month,
      quantity: Number(cost.quantity),
      funding_source: cost.funding_source.trim()
    })),
    interview_file_ids: filesOf(item.key).flatMap((file) => file.file_id ? [file.file_id] : []),
    temp_file_ids: filesOf(item.key).flatMap((file) => file.temp_file_id ? [file.temp_file_id] : [])
  }))
});

const snapshot = (): string => JSON.stringify(normalizedPayload());

// 找不到專案或沒有權限時，只顯示錯誤，不畫出編輯器
const loadFailed = ref(false);
const projectSroi = ref<ProjectSROI | null>(null);
const projectSroiLoading = ref(false);
const projectSroiError = ref("");

watch([activeTab, projectId, loading, savedSnapshot], async ([tab, id, isLoading], _, onCleanup) => {
  if (tab !== "info" || !id || isLoading || loadFailed.value) return;
  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  projectSroiLoading.value = true;
  projectSroiError.value = "";
  projectSroi.value = null;
  try {
    const result = await getProjectSROI(id);
    if (!cancelled) projectSroi.value = result;
  } catch (caught) {
    if (!cancelled) projectSroiError.value = toProjectErrorMessage(caught, "無法載入專案 SROI");
  } finally {
    if (!cancelled) projectSroiLoading.value = false;
  }
}, { immediate: true });

const projectSroiRatio = computed(() => {
  const ratio = projectSroi.value?.sroi_ratio;
  return ratio == null ? "—" : `${Number(ratio).toFixed(2)} : 1`;
});

const projectSroiDetail = computed(() => {
  if (projectSroiLoading.value) return "正在計算已儲存的專案資料。";
  if (projectSroiError.value) return projectSroiError.value;
  const result = projectSroi.value;
  if (!result) return "";
  if (!result.included_outcome_count) return "目前沒有達到量表門檻的成果。";
  const missing = [
    result.missing_proxy_count ? `${result.missing_proxy_count} 項成果待選擇財務代理變數` : "",
    result.missing_exchange_rate_count ? `${result.missing_exchange_rate_count} 項成果待取得匯率` : ""
  ].filter(Boolean);
  if (missing.length) return `${missing.join("，")}。`;
  if (Number(result.input_cost) <= 0) return "請先設定並儲存專案投入成本。";
  return `成果總價值 ${formatMoney(result.total_social_value ?? "0")} ÷ 專案總投入 ${formatMoney(result.input_cost)}（依已儲存資料）`;
});

const isDirty = computed(() =>
  !loadFailed.value && !readOnly.value && !loading.value && snapshot() !== savedSnapshot.value
);
const nameMissing = computed(() => !draft.name.trim());

const persist = async (): Promise<WorkspaceProject | null> => {
  if (readOnly.value) return null;
  if (nameMissing.value) {
    error.value = "請輸入專案名稱";
    return null;
  }
  if (!beginMonth.value || !endMonth.value) {
    error.value = "請設定專案的開始與結束年月";
    return null;
  }
  if (endMonth.value < beginMonth.value) {
    error.value = "結束年月不可早於開始年月";
    return null;
  }
  saving.value = true;
  error.value = "";
  savedMessage.value = "";
  // 後端回傳的利害關係人順序與送出的相同，用位置找回原本篩選的人（新增的人儲存後才有 id）
  const filterIndex = namedStakeholders.value.findIndex((item) => item.key === interviewFilter.value);
  try {
    const project = isNew.value
      ? await projectStore.create({ ...normalizedPayload(), group_id: ownerGroupId.value })
      : await projectStore.update(projectId.value, normalizedPayload());
    hydrate(project);
    if (filterIndex >= 0 && namedStakeholders.value[filterIndex]) {
      interviewFilter.value = namedStakeholders.value[filterIndex].key;
    }
    savedMessage.value = isNew.value ? "專案已建立，可以繼續填寫其他資料" : "專案已儲存";
    if (isNew.value) {
      // 換成編輯頁路由後，畫面會顯示其餘區塊
      await router.replace({ name: "project-edit", params: { projectId: project.project_id } });
    }
    return project;
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "儲存專案失敗");
    return null;
  } finally {
    saving.value = false;
  }
};

const { leaveDialogOpen, answerLeave } = useUnsavedChanges(isDirty);

// 結案、發布至資料庫：只有組長能做，按鈕放在標題列「儲存專案」的位置，依狀態替換
const isLeader = computed(() => myRole.value === "leader");
const closeDialogOpen = ref(false);
const publishDialogOpen = ref(false);
const closing = ref(false);
const publishing = ref(false);
// 草稿要先公開給群組才能結案
const canClose = computed(() => isLeader.value && !isDraft.value && projectPhase.value === "pending_close");
// 已結案才能送出發布；審核中、已發布不顯示，審核不同意會回到已結案，可以再送一次
const canPublish = computed(() => isLeader.value && projectPhase.value === "closed");

// 審核：資料庫編輯者、管理員打開審核中的專案時，在右上角顯示審核按鈕
const authStore = useAuthStore();
const canReview = computed(() => PROJECT_REVIEWER_ROLES.includes(authStore.user?.role ?? "") && projectPhase.value === "reviewing");
const reviewDialogOpen = ref(false);
const reviewing = ref(false);

// 公開給群組：只有草稿的建立者（打得開草稿的人）看得到這個按鈕；公開後不能改回草稿
const canMakePublic = computed(() => isDraft.value && !isNew.value);
const makePublicDialogOpen = ref(false);
const makingPublic = ref(false);

const makePublic = async (): Promise<void> => {
  makingPublic.value = true;
  error.value = "";
  savedMessage.value = "";
  try {
    hydrate(await projectStore.makePublic(projectId.value));
    savedMessage.value = "專案已公開，群組成員都看得到了";
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "公開失敗");
  } finally {
    makingPublic.value = false;
    makePublicDialogOpen.value = false;
  }
};

const closeProject = async (): Promise<void> => {
  closing.value = true;
  error.value = "";
  savedMessage.value = "";
  try {
    hydrate(await projectStore.close(projectId.value));
    savedMessage.value = "專案已結案";
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "結案失敗");
  } finally {
    closing.value = false;
    closeDialogOpen.value = false;
  }
};

const publishProject = async (): Promise<void> => {
  publishing.value = true;
  error.value = "";
  savedMessage.value = "";
  try {
    hydrate(await projectStore.publish(projectId.value));
    savedMessage.value = "已送出審核，審核通過後會發布至資料庫";
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "發布失敗");
  } finally {
    publishing.value = false;
    publishDialogOpen.value = false;
  }
};

const submitReview = async (approved: boolean): Promise<void> => {
  reviewing.value = true;
  error.value = "";
  savedMessage.value = "";
  try {
    await reviewProject(projectId.value, approved);
    reviewDialogOpen.value = false;
    // 審核完就回到審核專案分頁；不同意後資料庫編輯者也看不到這個專案了
    await router.push({ name: "project-catalog", query: { tab: "review" } });
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "審核失敗");
    reviewDialogOpen.value = false;
  } finally {
    reviewing.value = false;
  }
};

const formatDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString("zh-TW") : "";

// 不會自動儲存專案；有未儲存的修改時，離開提醒會先問使用者
const canCreateForm = computed(() => !isNew.value && !saving.value);

const createProjectForm = async (): Promise<void> => {
  if (!canCreateForm.value) return;
  await router.push({ name: "form-builder-new", params: { projectId: projectId.value } });
};


const createAndLinkForm = async (): Promise<void> => {
  console.log("按鈕有被點擊");

  try {
    const project = await persist();
    console.log("儲存專案結果：", project);

    if (!project) {
      alert("專案儲存沒有成功，請檢查必填欄位或 API");
      return;
    }

    await router.push({
      name: "form-builder-new",
      params: { projectId: project.project_id }
    });
  } catch (error) {
    console.error("建立表單失敗：", error);
    alert("建立表單失敗，請查看 Console");
  }
};

const openProjectForm = async (form: LinkedProjectForm): Promise<void> => {
  await router.push({
    name: "form-builder-edit",
    params: { projectId: projectId.value, formId: form.form_id }
  });
};

const openResponses = async (form: LinkedProjectForm): Promise<void> => {
  await router.push({
    name: "form-responses",
    params: { projectId: projectId.value, formId: form.form_id }
  });
};

onMounted(async () => {
  loading.value = true;
  error.value = "";
  try {
    if (isNew.value) {
      // 只先決定專案位置，按「新增專案」才建立
      creatableGroups.value = await loadCreatable();
      const requested = typeof route.query.group === "string" ? route.query.group : null;
      ownerGroupId.value = creatableGroups.value.some((group) => group.group_id === requested) ? requested : null;
    } else {
      const cachedProject = projectStore.projects.find((item) => item.project_id === projectId.value) ?? null;
      const hasLinkedForms = cachedProject?.stakeholders.every((stakeholder) =>
        cachedProject.forms.some((form) => form.stakeholder_id === stakeholder.stakeholder_id)
      );
      const project = cachedProject && hasLinkedForms ? cachedProject : await getProject(projectId.value);
      projectStore.upsert(project);
      hydrate(project);
    }
    if (!isNew.value && ownerGroupId.value && isMember.value) {
      // 只用來顯示群組名稱，失敗不影響編輯；不是成員抓不到別人的群組
      await loadGroups().catch(() => undefined);
    }
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "無法載入專案");
    // 新增專案時只是群組清單載不到，還是能建立個人專案
    loadFailed.value = !isNew.value;
  } finally {
    loading.value = false;
    if (isNew.value) savedSnapshot.value = snapshot();
  }
});
</script>

<template>
  <section class="project-editor">
    <header class="editor-header">
      <div class="editor-heading">
        <RouterLink class="back-link" :to="backTo">{{ backLabel }}</RouterLink>
        <div class="editor-title">
          <h1>{{ loadFailed ? "無法開啟專案" : isNew ? "新增專案" : draft.name.trim() || "專案" }}</h1>
          <ProjectPhaseBadge v-if="projectPhase" :phase="projectPhase" />
        </div>
      </div>
      <div v-if="!loadFailed" class="editor-header__actions">
        <span v-if="isDirty && !isNew" class="dirty-hint">● 有未儲存的修改</span>
        <div class="editor-header__buttons">
          <button
            v-if="canMakePublic"
            class="secondary-button"
            type="button"
            :disabled="saving || loading || makingPublic || isDirty"
            :title="isDirty ? '請先儲存修改再公開' : undefined"
            @click="makePublicDialogOpen = true"
          >公開給群組</button>
          <button
            v-if="canClose"
            class="secondary-button"
            type="button"
            :disabled="saving || loading || closing || isDirty"
            :title="isDirty ? '請先儲存修改再結案' : undefined"
            @click="closeDialogOpen = true"
          >結案此專案</button>
          <button v-if="!readOnly" class="primary-button" type="button" :disabled="saving || loading || nameMissing" @click="persist">
            {{ saving ? (isNew ? "新增中…" : "儲存中…") : (isNew ? "新增專案" : "儲存專案") }}
          </button>
          <button v-if="canPublish" class="primary-button" type="button" :disabled="publishing" @click="publishDialogOpen = true">
            發布至資料庫
          </button>
          <button v-if="canReview" class="primary-button" type="button" :disabled="reviewing" @click="reviewDialogOpen = true">
            審核
          </button>
        </div>
      </div>
    </header>

    <div class="project-workspace" :class="{ 'project-workspace--with-nav': !loadFailed && !isNew }">
      <nav v-if="!loadFailed && !isNew" class="tab-bar" aria-label="專案工作區分頁">
        <button
          v-for="tab in EDITOR_TABS"
          :key="tab.key"
          type="button"
          class="tab-bar__item"
          :class="{ 'tab-bar__item--active': activeTab === tab.key }"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          @click="activeTab = tab.key"
        >{{ tab.label }}</button>
      </nav>

      <div class="project-workspace__content">
        <p v-if="error" class="message message--error">{{ error }}</p>
        <p v-if="savedMessage" class="message message--success">{{ savedMessage }}</p>

    <p v-if="loading" class="message">專案載入中…</p>

    <template v-else-if="!loadFailed">
      <p v-if="isClosed" class="message message--closed">
        此專案已於 {{ formatDate(savedPeriod?.closed_at) }} 結案，內容僅供檢視{{
          publishedAt
            ? `，並已於 ${formatDate(publishedAt)} 發布至資料庫`
            : projectPhase === "reviewing" ? `，已於 ${formatDate(savedPeriod?.review_requested_at)} 送出發布，正在審核中` : ""
        }}。
      </p>
      <p v-else-if="isDraft" class="message message--draft">
        這是草稿，只有你看得到。公開給群組後，組員才看得到，組長與編輯者也能編輯；公開後無法改回草稿，草稿也需要先公開才能結案。
      </p>
      <p v-else-if="isViewer" class="message">你在這個群組是檢視者，只能查看專案內容。</p>

      <fieldset v-show="activeTab === 'info'" class="plain-fieldset" :disabled="readOnly">
      <section class="editor-card">
        <div class="section-heading">
          <h2>專案資料</h2>
          <p v-if="isNew">先填寫基本資料，新增專案後即可設定成本、利害關係人與表單。</p>
        </div>
        <div class="field-grid">
          <label class="field field--wide">專案名稱（必填）<input v-model="draft.name" maxlength="255" placeholder="請輸入專案名稱" required /></label>
          <label class="field">所屬單位<input v-model="draft.organization" maxlength="255" /></label>
          <label class="field">開始年月<DateInput v-model="beginMonth" type="month" required /></label>
          <label class="field">結束年月<DateInput v-model="endMonth" type="month" :min="beginMonth" required /></label>
          <label v-if="isNew" class="field">專案位置
            <select v-model="ownerGroupId">
              <option :value="null">個人專案</option>
              <option v-for="group in creatableGroups" :key="group.group_id" :value="group.group_id">
                群組・{{ group.title }}
              </option>
            </select>
            <small v-if="ownerGroupId" class="field-hint">群組專案建立後是草稿，只有你看得到，之後可以公開給群組。</small>
          </label>
          <p v-else-if="ownerGroupId && isMember" class="field">專案位置<span class="owner-label">{{ ownerLabel }}</span></p>
          <label class="field field--wide">專案說明<textarea v-model="draft.description" rows="4"></textarea></label>
        </div>

        <div v-if="!isNew" class="cost-total">
          <span>總成本（所有利害關係人的成本加總，請在「利害關係人」分頁編輯）</span>
          <strong>{{ formatMoney(totalCost) }}</strong>
        </div>
        <div v-if="!isNew" class="project-sroi-summary" aria-live="polite">
          <div>
            <h3>專案整體 SROI</h3>
            <p>{{ projectSroiDetail }}</p>
          </div>
          <strong>{{ projectSroiRatio }}</strong>
        </div>
      </section>
      </fieldset>

      <!-- 利害關係人改在彈窗裡編輯，不放進 fieldset：檢視者也要能按名稱打開彈窗 -->
      <section v-if="!isNew" v-show="activeTab === 'stakeholders'" class="editor-card">
        <div class="section-heading">
          <h2>利害關係人</h2>
          <button v-if="!readOnly" class="secondary-button" type="button" @click="openStakeholderDialog()">＋ 新增利害關係人</button>
        </div>
        <p v-if="!draft.stakeholders.length" class="empty-state">尚未設定利害關係人。</p>
        <article v-for="(stakeholder, index) in draft.stakeholders" :key="stakeholder.key" class="stakeholder-card">
          <span class="stakeholder-number">{{ String(index + 1).padStart(2, "0") }}</span>
          <div class="stakeholder-card__body">
            <div class="stakeholder-card__title">
              <h3>
                <button
                  class="stakeholder-name"
                  type="button"
                  :title="readOnly ? '檢視利害關係人' : '編輯利害關係人'"
                  @click="openStakeholderDialog(stakeholder)"
                >{{ stakeholder.name }}</button>
              </h3>
              <span v-if="stakeholder.relation" class="stakeholder-chip">{{ stakeholder.relation }}</span>
              <span v-if="stakeholder.stakeholder_type" class="stakeholder-chip stakeholder-chip--type">{{ stakeholder.stakeholder_type }}</span>
            </div>
            <div v-if="stakeholder.outcomes.length" class="outcome-tags outcome-tags--static" aria-label="成果">
              <span v-for="outcome in stakeholder.outcomes" :key="outcome.outcome_id || outcome.name">#{{ outcome.name }}</span>
            </div>
            <p v-else class="stakeholder-card__muted">尚未初列成果</p>
            <dl class="stakeholder-card__meta">
              <div><dt>成本</dt><dd>{{ stakeholder.costs.length }} 筆・{{ formatMoney(stakeholderCost(stakeholder)) }}</dd></div>
              <div><dt>前測</dt><dd>{{ formTitleOf(stakeholder.pre_form_id) }}</dd></div>
              <div><dt>後測</dt><dd>{{ formTitleOf(stakeholder.post_form_id) }}</dd></div>
              <div v-if="stakeholder.notes" class="stakeholder-card__notes"><dt>備註</dt><dd>{{ stakeholder.notes }}</dd></div>
            </dl>
          </div>
          <div class="stakeholder-actions">
            <RouterLink
              v-if="formsByStakeholder.has(stakeholder.stakeholder_id ?? '')"
              class="secondary-button stakeholder-form-link"
              :to="stakeholderFormLink(stakeholder)"
            >表單</RouterLink>
            <small v-else-if="!stakeholder.stakeholder_id">儲存專案後建立表單</small>
            <RouterLink
              v-if="stakeholder.stakeholder_id"
              class="sroi-link"
              :to="{
                name: 'stakeholder-sroi',
                params: { projectId, stakeholderId: stakeholder.stakeholder_id },
                query: phaseQuery
              }"
            >查看 SROI</RouterLink>
            <button v-if="!readOnly" class="remove-button" type="button" @click="removeStakeholder(index)">移除</button>
          </div>
        </article>
      </section>

      <StakeholderDialog
        :open="stakeholderDialogOpen"
        :stakeholder="editingStakeholder"
        :forms="projectForms.filter((form) => !form.stakeholder_id || form.stakeholder_id === editingStakeholder?.stakeholder_id)"
        :read-only="readOnly"
        :new-key="newKey"
        @save="saveStakeholder"
        @close="closeStakeholderDialog"
      />
      <InterviewUploadDialog
        :open="uploadDialogOpen"
        :stakeholder-name="stakeholderNameOf(interviewFilter)"
        :uploading="uploadingInterviewFile"
        @upload="uploadInterviewFile"
        @close="uploadDialogOpen = false"
      />
      <DeleteConfirmDialog v-bind="deleteDialog" @confirm="answerDelete(true)" @cancel="answerDelete(false)" />
      <!-- 放在上傳彈窗後面，才會蓋在它上面 -->
      <BaseModal :open="!!uploadFailure">
        <div class="upload-failure" role="alertdialog" aria-modal="true" aria-label="上傳失敗">
          <h2>上傳失敗</h2>
          <p>{{ uploadFailure }}</p>
          <button class="primary-button" type="button" @click="uploadFailure = ''">知道了</button>
        </div>
      </BaseModal>
      <ConfirmDialog
        :open="leaveDialogOpen"
        title="尚未儲存"
        :message="isNew ? '專案還沒儲存，離開後輸入的內容不會建立。確定要離開嗎？' : '有修改還沒儲存，離開後會遺失。確定要離開嗎？'"
        confirm-text="離開"
        danger
        @confirm="answerLeave(true)"
        @cancel="answerLeave(false)"
      />
      <ConfirmDialog
        :open="makePublicDialogOpen"
        title="公開給群組"
        message="公開後群組所有成員都看得到這個專案，組長與編輯者也能編輯，且無法改回草稿。確定要公開嗎？"
        confirm-text="公開"
        :loading="makingPublic"
        @confirm="makePublic"
        @cancel="makePublicDialogOpen = false"
      />
      <ConfirmDialog
        :open="closeDialogOpen"
        title="確定要結案嗎？"
        message="結案後專案資料、利害關係人、訪綱、表單與 SROI 都無法再修改，且無法復原。"
        confirm-text="結案"
        :loading="closing"
        danger
        @confirm="closeProject"
        @cancel="closeDialogOpen = false"
      />
      <ConfirmDialog
        :open="publishDialogOpen"
        title="發布至資料庫"
        message="送出後會由資料庫編輯者審核，審核通過才會發布至共用資料庫，發布後無法撤回。確定要送出嗎？"
        confirm-text="送出審核"
        :loading="publishing"
        @confirm="publishProject"
        @cancel="publishDialogOpen = false"
      />
      <ProjectReviewDialog
        :open="reviewDialogOpen"
        :project-name="draft.name"
        :loading="reviewing"
        @submit="submitReview"
        @cancel="reviewDialogOpen = false"
      />

      <section v-if="!isNew" v-show="activeTab === 'interviews'" class="editor-card">
        <div class="section-heading">
          <h2>訪綱附件</h2>
          <button
            v-if="!readOnly && interviewFilter"
            class="secondary-button"
            type="button"
            @click="uploadDialogOpen = true"
          >＋ 上傳訪綱</button>
        </div>

        <template v-if="namedStakeholders.length">
          <label class="field upload-target">顯示
            <select v-model="interviewFilter">
              <option value="">全部訪綱（{{ interviewFiles.length }}）</option>
              <option v-for="item in namedStakeholders" :key="item.key" :value="item.key">
                {{ item.name }}（{{ filesOf(item.key).length }}）
              </option>
            </select>
          </label>
          <p v-if="!readOnly && !interviewFilter" class="upload-hint">選擇利害關係人後，右上角會出現「上傳訪綱」按鈕。</p>

          <div v-if="visibleFiles.length" class="file-list">
            <article v-for="file in visibleFiles" :key="file.key" class="file-row">
              <div>
                <strong>{{ file.original_name }}</strong>
                <span>
                  <template v-if="!interviewFilter">{{ stakeholderNameOf(file.stakeholderKey) }}・</template>{{ formatFileSize(file.size_bytes) }}{{ file.temp_file_id ? "・尚未儲存" : "" }}
                </span>
              </div>
              <button class="secondary-button file-button" type="button" @click="downloadInterviewFile(file)">下載</button>
              <button v-if="!readOnly" class="remove-button file-button" type="button" @click="removeInterviewFile(file)">刪除</button>
            </article>
          </div>
          <p v-else class="empty-state">{{ interviewFilter ? "這位利害關係人尚未上傳訪綱。" : "尚未上傳任何訪綱。" }}</p>
        </template>
        <p v-else class="empty-state">請先到「利害關係人」分頁新增利害關係人。</p>
      </section>

      <section v-if="!isNew" v-show="activeTab === 'forms'" class="editor-card">
        <div class="section-heading">
          <h2>專案表單</h2>
          <button v-if="!readOnly" class="primary-button" type="button" :disabled="!canCreateForm" @click="createProjectForm">＋ 新增共用表單</button>
        </div>
        <section v-for="group in formGroups" :key="group.id" class="linked-form-group" :aria-labelledby="`forms-${group.id}`">
          <header class="linked-form-group__heading">
            <h3 :id="`forms-${group.id}`">{{ group.title }}</h3>
            <small>{{ group.forms.length }} 份</small>
          </header>
          <article v-for="form in group.forms" :id="`project-form-${form.form_id}`" :key="form.form_id" tabindex="-1"
            class="linked-form-card" :class="{ 'linked-form-card--focused': focusedFormId === form.form_id }">
            <div>
              <div class="linked-form-card__title">
                <strong>{{ form.title || "未命名表單" }}</strong>
                <span :class="{ 'form-status--published': form.status === 'published' }">
                  {{ form.status === "published" ? "已發布" : form.status === "closed" ? "已關閉" : "編輯中" }}
                </span>
              </div>
              <small v-if="form.stakeholder_id && stakeholderNameOf(form.stakeholder_id)">
                {{ stakeholderNameOf(form.stakeholder_id) }}
              </small>
            </div>
            <div class="form-actions">
              <button class="secondary-button" type="button" @click="openProjectForm(form)">{{ readOnly ? "檢視表單" : "編輯表單" }}</button>
              <button v-if="form.status === 'published'" class="secondary-button" type="button" @click="openResponses(form)">查看回覆</button>
            </div>
          </article>
        </section>
        <div v-if="!projectForms.length" class="form-linker">
          <p>這個專案還沒有表單。儲存利害關係人後會建立專屬表單，也可以新增專案共用表單。</p>
        </div>
        <p v-if="projectForms.some((form) => form.status === 'draft')" class="form-hint">可在表單編輯器同步後續新增的成果區塊。</p>
      </section>
    </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.project-editor { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; color: var(--ui-text); }
.project-workspace { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 16px; }
.project-workspace__content { display: grid; min-width: 0; gap: 16px; }
.tab-bar { display: flex; overflow-x: auto; box-shadow: inset 0 -1px var(--ui-border); }
.tab-bar__item { flex: 1 0 auto; min-height: 44px; border: 0; border-bottom: 2px solid transparent; border-radius: 0; padding: 8px clamp(5px, 1vw, 14px); background: transparent; color: var(--ui-text-muted); font: inherit; font-size: clamp(14px, 1.6vw, 16px); font-weight: 650; white-space: nowrap; }
.tab-bar__item:hover { color: var(--ui-text); }
.tab-bar__item:focus-visible { outline-offset: -3px; }
.tab-bar__item--active, .tab-bar__item--active:hover { border-bottom-color: var(--ui-accent); color: var(--ui-accent); font-weight: 750; }
@media (min-width: 980px) {
  .project-workspace--with-nav { grid-template-columns: 188px minmax(0, 1fr); gap: 20px; }
  .tab-bar { position: sticky; top: calc(var(--ui-topbar-height) + 20px); display: grid; gap: 4px; overflow: visible; box-shadow: inset 1px 0 var(--ui-border); }
  .tab-bar__item { border-bottom: 0; border-inline-start: 2px solid transparent; padding-inline: 14px; text-align: start; }
  .tab-bar__item--active, .tab-bar__item--active:hover { border-inline-start-color: var(--ui-accent); }
}
.editor-header { display: flex; align-items: end; justify-content: space-between; gap: 20px; }
.editor-heading { min-width: 0; }
.back-link { display: inline-block; margin-bottom: 12px; color: var(--ui-text-muted); font-size: 14px; text-decoration: none; }
h1, h2, h3, p { margin: 0; }
h1 { line-height: 1.25; overflow-wrap: anywhere; }
h2 { font-size: var(--ui-section-title); }
.primary-button, .secondary-button, .remove-button { min-height: 40px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 8px 14px; background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; font-weight: 750; cursor: pointer; }
.primary-button { border-color: var(--ui-action); background: var(--ui-action); color: #fff; }
.primary-button:hover:not(:disabled) { background: var(--ui-action-hover); }
.secondary-button:hover:not(:disabled) { background: var(--ui-subtle); }
button:disabled { cursor: not-allowed; opacity: .5; }
.editor-title { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.editor-header__actions { display: grid; justify-items: end; gap: 6px; }
.editor-header__buttons { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
.editor-header__buttons .primary-button,
.editor-header__buttons .secondary-button { display: inline-flex; align-items: center; min-height: 36px; padding: 6px 14px; text-decoration: none; }
.dirty-hint { color: var(--ui-warning); font-size: 14px; font-weight: 700; white-space: nowrap; }
.message { border-radius: var(--ui-radius); padding: 12px 14px; border: 1px solid var(--ui-border); }
.message--error { border-color: var(--ui-danger-border); color: var(--ui-danger); }
.message--success { border-color: #87aa8c; color: var(--ui-success); }
.message--closed { border-color: var(--ui-accent-border); background: var(--ui-canvas); color: var(--ui-accent); }
.message--draft { border-color: #d9c98a; background: var(--ui-warning-soft); color: var(--ui-warning); }
.field-hint { color: var(--ui-text-muted); font-size: 14px; font-weight: 400; }
.plain-fieldset { display: grid; gap: 24px; min-width: 0; margin: 0; padding: 0; border: 0; }
.owner-label { border-radius: var(--ui-radius); overflow: hidden; border: 1px solid var(--ui-border); padding: 11px 12px; background: var(--ui-subtle); color: var(--ui-text); font-size: 14px; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
.editor-card { display: grid; gap: 22px; padding: 26px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.section-heading { display: flex; align-items: start; justify-content: space-between; gap: 20px; padding-bottom: 18px; border-bottom: 1px solid var(--ui-border); }
.section-heading p { max-width: 440px; color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.field-grid { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 18px; }
.upload-target { max-width: 320px; }
.field--wide { grid-column: 1 / -1; }
.field { display: grid; gap: 7px; color: var(--ui-text-muted); font-size: 14px; font-weight: 700; }
.field input, .field select, .field textarea, .field .date-input { width: 100%; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 11px 12px; background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; }
.field input:focus, .field select:focus, .field textarea:focus, .field .date-input:focus-within { border-color: var(--ui-accent); box-shadow: 0 0 0 2px var(--ui-accent-soft); }
.stakeholder-card { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: start; gap: 16px; padding-bottom: 18px; border-bottom: 1px solid var(--ui-border); }
.stakeholder-card__body { display: grid; gap: 12px; min-width: 0; }
.stakeholder-card__title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.stakeholder-card__title h3 { margin-right: 4px; font-size: 17px; }
/* 名稱就是入口：按下打開編輯彈窗（檢視者打開唯讀） */
.stakeholder-name {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 4px;
  transition: text-decoration-color 0.15s;
}
.stakeholder-name:hover,
.stakeholder-name:focus-visible { text-decoration-color: currentColor; }
.stakeholder-chip { padding: 3px 9px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); font-size: 14px; font-weight: 700; }
.stakeholder-chip--type { border-color: var(--ui-accent-border); background: var(--ui-canvas); color: var(--ui-accent); }
.stakeholder-card__muted { color: var(--ui-text-muted); font-size: 14px; }
.stakeholder-card__meta { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 0; font-size: 14px; }
.stakeholder-card__meta div { display: flex; gap: 8px; min-width: 0; }
.stakeholder-card__meta dt { color: var(--ui-text-muted); font-weight: 700; }
.stakeholder-card__meta dd { margin: 0; overflow-wrap: anywhere; }
.stakeholder-card__notes { flex-basis: 100%; }
.stakeholder-card__notes dd { white-space: pre-wrap; }
.outcome-tags--static span { padding: 5px 11px; border-radius: var(--ui-radius-pill); background: var(--ui-accent-soft); color: var(--ui-accent); font-size: 14px; font-weight: 700; }
.stakeholder-number { padding-top: 3px; color: var(--ui-text-muted); font-size: 14px; }
.stakeholder-actions { display: grid; gap: 7px; }
.stakeholder-actions small { align-self: center; color: var(--ui-text-muted); font-size: 14px; }
.stakeholder-form-link { display: grid; place-items: center; text-decoration: none; }
.stakeholder-form-link:hover { background: var(--ui-subtle); }
.sroi-link { display: grid; min-height: 40px; place-items: center; border: 1px solid var(--ui-action); border-radius: var(--ui-radius); padding: 8px 12px; background: var(--ui-action); color: #fff; font-size: 14px; font-weight: 750; text-align: center; text-decoration: none; white-space: nowrap; }
.sroi-link:hover { background: var(--ui-action-hover); }
/* 會刪掉資料的按鈕：紅框，滑過變紅底 */
.remove-button { border-color: var(--ui-danger); color: var(--ui-danger); }
.remove-button:hover { background: var(--ui-danger); color: #fff; }
.empty-state { border-radius: var(--ui-radius); padding: 24px; background: var(--ui-subtle); color: var(--ui-text-muted); text-align: center; }
.cost-total { border-radius: var(--ui-radius); display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 14px 16px; background: var(--ui-action); color: #fff; }
.cost-total span { font-size: 14px; font-weight: 700; }
.cost-total strong { font-size: 18px; }
.project-sroi-summary { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px 18px; padding: 16px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-canvas); }
.project-sroi-summary h3 { margin-bottom: 6px; font-size: 15px; }
.project-sroi-summary p { color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.project-sroi-summary strong { color: var(--ui-accent); font-size: 22px; white-space: nowrap; }
.outcome-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.upload-hint { margin: -8px 0 0; color: var(--ui-text-muted); font-size: 14px; }
.upload-failure { display: grid; gap: 14px; width: min(420px, calc(100vw - 72px)); }
.upload-failure h2 { margin: 0; color: var(--ui-danger); font-size: 20px; }
.upload-failure p { margin: 0; color: var(--ui-text); line-height: 1.6; }
.upload-failure button { justify-self: end; }
.file-list { display: grid; border-top: 1px solid var(--ui-border); }
.file-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid var(--ui-border); }
.file-row div { display: grid; min-width: 0; gap: 4px; }
.file-row strong { overflow: hidden; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
.file-row span { color: var(--ui-text-muted); font-size: 14px; }
/* 訪綱列的按鈕比卡片上的小一號 */
.file-button { min-height: 34px; padding: 5px 14px; }
.linked-form-card { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 18px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-canvas); scroll-margin-top: 156px; }
.linked-form-group { display: grid; gap: 8px; min-width: 0; }
.linked-form-group__heading, .linked-form-card__title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.linked-form-group__heading { justify-content: space-between; padding-bottom: 4px; }
.linked-form-group__heading h3 { font-size: 16px; }
.linked-form-group__heading small { color: var(--ui-text-muted); }
.linked-form-card > div:first-child { display: grid; gap: 7px; }
.linked-form-card strong { min-width: 0; font-size: 15px; overflow-wrap: anywhere; }
.linked-form-card small { color: var(--ui-accent); font-size: 14px; }
.linked-form-card--focused { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.linked-form-card span { width: fit-content; padding: 4px 8px; border-radius: var(--ui-radius-pill); background: var(--ui-accent-soft); color: var(--ui-accent); font-size: 14px; font-weight: 700; }
.linked-form-card .form-status--published { background: var(--ui-success-soft); color: var(--ui-success); }
.form-actions { display: flex; gap: 10px; }
.form-linker { border-radius: var(--ui-radius); display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 18px; background: var(--ui-subtle); }
.form-linker p { color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.form-hint { margin: -10px 0 0; color: var(--ui-accent); font-size: 14px; }
@media (max-width: 900px) { .field-grid, .stakeholder-card { grid-template-columns: 1fr; } .stakeholder-number { display: none; } .stakeholder-actions { grid-auto-flow: column; justify-content: start; } }
@media (max-width: 700px) { .linked-form-card, .form-linker, .form-actions { align-items: stretch; flex-direction: column; } }
@media (max-width: 720px) {
  .project-editor { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .editor-header, .section-heading { align-items: stretch; flex-direction: column; gap: 14px; }
  .editor-header__actions { justify-items: stretch; }
  .editor-header__buttons, .stakeholder-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .editor-header__buttons .primary-button, .editor-header__buttons .secondary-button,
  .stakeholder-actions > :is(a, button), .form-actions > :is(a, button), .section-heading > button, .file-button { min-height: 44px; }
  .editor-header__buttons .primary-button { flex: 1; justify-content: center; }
  .editor-card { min-width: 0; padding: 16px; gap: 16px; }
  .field-grid, .stakeholder-card, .outcome-composer { grid-template-columns: minmax(0, 1fr); }
  .stakeholder-card__title, .linked-form-card, .outcome-tags { overflow-wrap: anywhere; }
  .linked-form-card { scroll-margin-top: 72px; }
  .cost-total { align-items: start; flex-direction: column; gap: 6px; }
  .file-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .file-row > div { grid-column: 1 / -1; }
}
</style>
