<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import { useAuth } from "@/modules/auth/composables/useAuth";
import { toFullEmail } from "@/modules/auth/utils/email";
import {
  createPage,
  createForm,
  createQuestion as createQuestionApi,
  deletePage,
  deleteQuestion as deleteQuestionApi,
  getForm,
  saveFormStructure,
  syncProjectOutcomes,
  updatePage,
  updateForm,
  updateFormConsent,
  updateQuestion
} from "@/modules/forms/api/forms.api";
import type {
  ApiQuestionType,
  ConsentUpdatePayload,
  FormResponse,
  QuestionPayload,
  QuestionResponse
} from "@/modules/forms/types/form.types";
import { useFormStore } from "@/modules/forms/store/form.store";
import { getProject } from "@/modules/workspace/api/workspace.api";
import { isProjectClosed } from "@/modules/workspace/constants";
import { useProjectStore } from "@/modules/workspace/store/project.store";
import sharedStyles from "@/shared/styles/main.scss?inline";
import type { GroupRole } from "@/modules/workspace/types/workspace.types";
import { HttpError } from "@/shared/api/http";

type QuestionType = "description" | "text" | "scale" | "date" | "choice";

interface QuestionOption {
  id?: string;
  label: string;
}

interface Question {
  id: string;
  pageId: string;
  title: string;
  description: string;
  type: QuestionType;
  options: QuestionOption[];
  scaleBegin: number;
  scaleEnd: number;
  scaleBeginLabel: string;
  scaleEndLabel: string;
  isMultiple: boolean;
  isTemp: boolean;
}

interface Block {
  id: string;
  outcomeId: string | null;
  isRespondentInfo: boolean;
  title: string;
  content: string;
}

const route = useRoute();
const router = useRouter();
const { user, isAuthenticated } = useAuth();
const formStore = useFormStore();
const projectStore = useProjectStore();
// 個人專案沒有 my_role，視為擁有者；群組檢視者或專案已結案只能看表單，不會自動儲存
const myRole = ref<GroupRole>("leader");
const projectClosed = ref(false);
const readOnly = computed(() => myRole.value === "viewer" || projectClosed.value);
const formId = ref("");
const sourceProjectId = computed(() => typeof route.params.projectId === "string" ? route.params.projectId : "");
const blocks = ref<Block[]>([]);
const activeBlockId = ref("");
const formTitle = ref("未命名表單");
const formDescription = ref("");
const defaultConsent = (): ConsentUpdatePayload => ({
  title: "USR計畫參與同意書與資料授權書",
  organization_name: "政治大學「多元共容・文山共好」USR計畫團隊",
  content: "您好，我們需要您參與本問卷調查之資料，作為檔案紀錄，並授權給計畫辦公室與計畫主持人製作計畫成果報告書，以及作為教育目的之簡報與研究成果。參與完全出於自願，您可以選擇不參與。",
  secondary_use_description: "若有非本計畫之老師、助理或學生欲將本課程、活動或工作坊所產生的資料作為教學或研究使用，計畫辦公室將審核其研究計畫，僅在能保護個人隱私並與計畫維持互惠關係時提供去識別化資料。",
  withdrawal_method: "如欲撤回同意，請透過下方聯絡方式與計畫辦公室聯繫。",
  contact_name: "政大「多元共容・文山共好」USR計畫辦公室",
  contact_email: "nccuusr@gmail.com",
  contact_phone: "02-29393091 分機 51479",
  secondary_use_enabled: true
});
const consent = ref<ConsentUpdatePayload>(defaultConsent());
const activeQuestionId = ref("");
const saved = ref(false);
const saving = ref(false);
const initializing = ref(true);
const saveError = ref("");
const validationIssues = ref<string[]>([]);
const showToast = ref(false);
const publishedLink = ref("");
const shareSection = ref<HTMLElement | null>(null);
const qrCodeUrl = ref("");
const qrLoadFailed = ref(false);
const formStatus = ref<FormResponse["status"]>("draft");
const shuffleOutcomeQuestions = ref(true);
const showPublishDialog = ref(false);
const publishing = ref(false);
const syncingOutcomes = ref(false);
const syncMessage = ref("");
const draggedQuestionId = ref<string | null>(null);
const dragOverQuestionId = ref<string | null>(null);
let saveTimer: number | undefined;
let activeSave: Promise<void> | null = null;
let pendingSave = false;
let editRevision = 0;

const activeTab = ref<"questions" | "responses" | "settings">("questions");
const showThemePanel = ref(false);
const showSettingsPanel = ref(false);
const showConsentEditor = ref(false);
const openOutlineAtStart = window.matchMedia("(min-width: 1024px)").matches;
const showQuestionTypeMenu = ref(false);

const questionTypes: { value: QuestionType; label: string; icon: string }[] = [
  { value: "description", label: "說明", icon: "T" },
  { value: "text", label: "問答題", icon: "☰" },
  { value: "scale", label: "量表", icon: "⌁" },
  { value: "date", label: "日期", icon: "□" },
  { value: "choice", label: "選擇題", icon: "◉" }
];

const scaleStarts = [0, 1];
const scaleEnds = [2, 3, 4, 5, 6, 7, 8, 9, 10];

const questions = ref<Question[]>([]);
const respondentBlock = computed(() => blocks.value.find((block) => block.isRespondentInfo) ?? null);
const questionBlocks = computed(() => blocks.value.filter((block) => !block.isRespondentInfo));
const userInitial = computed(() => (user.value?.name || user.value?.email || "U").charAt(0).toUpperCase());
const canViewResponses = computed(() => formStatus.value === "published" && Boolean(formId.value));

const typeToApi: Record<QuestionType, ApiQuestionType> = {
  description: "DS",
  text: "OQ",
  scale: "SC",
  date: "DT",
  choice: "CQ"
};

const apiToType: Record<ApiQuestionType, QuestionType> = {
  DS: "description",
  OQ: "text",
  SC: "scale",
  DT: "date",
  CQ: "choice"
};

const toPayload = (question: Question, position: number): QuestionPayload => ({
  question_type: typeToApi[question.type],
  title: question.title,
  content: question.type === "description" ? question.description : "",
  position,
  scale_begin: question.type === "scale" ? question.scaleBegin : null,
  scale_end: question.type === "scale" ? question.scaleEnd : null,
  scale_begin_label: question.type === "scale" ? question.scaleBeginLabel || null : null,
  scale_end_label: question.type === "scale" ? question.scaleEndLabel || null : null,
  is_multiple: question.type === "choice" ? question.isMultiple : false,
  options: question.type === "choice"
    ? question.options.map((option, index) => ({ option_id: option.id, label: option.label, value: option.label, position: index }))
    : []
});

const fromResponse = (question: QuestionResponse): Question => ({
  id: question.question_id,
  pageId: question.page_id,
  title: question.question_type === "DS" ? question.title ?? question.content : question.title ?? "",
  description: question.question_type === "DS" && question.title ? question.content : "",
  type: apiToType[question.question_type],
  options: question.options.map((option) => ({ id: option.option_id, label: option.label })),
  scaleBegin: scaleStarts.find((start) => start === question.scale_begin) ?? 1,
  scaleEnd: scaleEnds.find((end) => end === question.scale_end) ?? 5,
  scaleBeginLabel: question.scale_begin_label ?? "",
  scaleEndLabel: question.scale_end_label ?? "",
  isMultiple: question.is_multiple,
  isTemp: question.is_temp
});

const hydrate = (form: FormResponse): void => {
  formId.value = form.form_id;
  formStatus.value = form.status;
  shuffleOutcomeQuestions.value = form.shuffle_outcome_questions;
  formTitle.value = form.title ?? "未命名表單";
  formDescription.value = form.content ?? "";
  consent.value = form.consent
    ? {
      title: form.consent.title,
      organization_name: form.consent.organization_name,
      content: form.consent.content,
      secondary_use_description: form.consent.secondary_use_description,
      withdrawal_method: form.consent.withdrawal_method,
      contact_name: form.consent.contact_name,
      contact_email: form.consent.contact_email,
      contact_phone: form.consent.contact_phone,
      secondary_use_enabled: form.consent.secondary_use_enabled
    }
    : defaultConsent();
  blocks.value = form.pages.map((page) => ({
    id: page.page_id,
    outcomeId: page.project_outcome_id,
    isRespondentInfo: page.is_respondent_info,
    title: page.title ?? "未命名區塊",
    content: page.content
  }));
  questions.value = form.pages.flatMap((page) => page.questions.map(fromResponse));
  activeBlockId.value = blocks.value[0]?.id ?? "";
  activeQuestionId.value = questions.value[0]?.id ?? "";
  publishedLink.value = form.public_url ?? "";
  const nextQrCodeUrl = form.qr_code_url ?? "";
  if (qrCodeUrl.value !== nextQrCodeUrl) qrLoadFailed.value = false;
  qrCodeUrl.value = nextQrCodeUrl;
};

const initializeForm = async (): Promise<void> => {
  if (!isAuthenticated.value) {
    await router.replace({ name: "login", query: { redirect: route.fullPath } });
    return;
  }

  try {
    if (!sourceProjectId.value) {
      await router.replace({ name: "my-projects" });
      return;
    }
    // 編輯器必須以後端最新結構為準，避免 Pinia 舊快取蓋掉剛儲存的區段。
    const project = await getProject(sourceProjectId.value);
    projectStore.upsert(project);
    myRole.value = project.my_role ?? "leader";
    projectClosed.value = isProjectClosed(project);

    const requestedFormId = String(route.params.formId ?? "");
    // 檢視者、已結案的專案不能新增表單
    if (!requestedFormId && readOnly.value) {
      await router.replace({ name: "project-edit", params: { projectId: sourceProjectId.value } });
      return;
    }
    if (requestedFormId) {
      if (!project.forms.some((form) => form.form_id === requestedFormId)) {
        throw new Error("這份表單沒有連結到目前專案");
      }
      const form = await getForm(requestedFormId);
      formStore.upsert(form);
      hydrate(form);
      saved.value = true;
      return;
    }

    const created = await createForm({
      project_id: sourceProjectId.value,
      title: formTitle.value,
      content: formDescription.value,
      status: "draft",
      shuffle_outcome_questions: true,
      pages: [
        {
          project_outcome_id: null,
          is_respondent_info: true,
          title: "基本資料",
          content: "請填寫以下基本資料。",
          position: 0,
          questions: []
        }
      ]
    });
    formStore.upsert(created);
    hydrate(created);
    projectStore.upsert({
      ...project,
      forms: [
        { form_id: created.form_id, title: created.title, status: created.status },
        ...project.forms
      ]
    });
    saved.value = true;
    await router.replace({
      name: "form-builder-edit",
      params: { projectId: sourceProjectId.value, formId: created.form_id }
    });
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "無法連接後端";
    if (error instanceof HttpError && error.status === 401) {
      window.localStorage.removeItem("sroi.auth.user");
      await router.replace({ name: "login", query: { redirect: route.fullPath } });
    }
  } finally {
    initializing.value = false;
  }
};

const goBack = async (): Promise<void> => {
  if (sourceProjectId.value) {
    await router.push({
      name: "project-edit",
      params: { projectId: sourceProjectId.value },
      query: { tab: "forms", form: formId.value || undefined }
    });
    return;
  }
  await router.push({ name: "my-projects" });
};

const persistDraft = (): Promise<void> => {
  if (readOnly.value || !formId.value) return Promise.resolve();
  if (activeSave) {
    pendingSave = true;
    return activeSave.then(() => pendingSave ? persistDraft() : undefined);
  }

  pendingSave = false;
  saving.value = true;
  saveError.value = "";
  const revisionAtStart = editRevision;
  const titleSnapshot = formTitle.value;
  const descriptionSnapshot = formDescription.value;
  const consentSnapshot = { ...consent.value };
  const blockSnapshot = blocks.value.map((block) => ({ ...block }));
  const questionSnapshot = questions.value.map((question) => ({
    ...question,
    options: question.options.map((option) => ({ ...option }))
  }));
  activeSave = (async () => {
    try {
      await updateForm(formId.value, { title: titleSnapshot, content: descriptionSnapshot });
      await updateFormConsent(formId.value, consentSnapshot);
      const persistedBlocks: Block[] = [];
      const persistedQuestions: Question[] = [];
      const persistedBlockByOriginalId = new Map<string, Block>();
      const persistedQuestionByOriginalId = new Map<string, Question>();

      for (const [blockIndex, block] of blockSnapshot.entries()) {
        const originalBlockId = block.id;
        const page = originalBlockId.startsWith("temp-block-")
          ? await createPage(formId.value, {
            project_outcome_id: block.outcomeId,
            is_respondent_info: block.isRespondentInfo,
            title: block.title,
            content: block.content,
            position: blockIndex,
            questions: []
          })
          : await updatePage(originalBlockId, {
            project_outcome_id: block.outcomeId,
            is_respondent_info: block.isRespondentInfo,
            title: block.title,
            content: block.content,
            position: blockIndex
          });

        const persistedBlock: Block = {
          id: page.page_id,
          outcomeId: page.project_outcome_id,
          isRespondentInfo: page.is_respondent_info,
          title: page.title ?? "",
          content: page.content
        };
        persistedBlocks.push(persistedBlock);
        persistedBlockByOriginalId.set(originalBlockId, persistedBlock);

        const blockQuestions = questionSnapshot.filter((question) => question.pageId === originalBlockId);
        for (const [questionIndex, question] of blockQuestions.entries()) {
          const response = question.id.startsWith("temp-")
            ? await createQuestionApi(formId.value, page.page_id, toPayload(question, questionIndex))
            : await updateQuestion(question.id, toPayload(question, questionIndex));
          const persistedQuestion = fromResponse(response);
          persistedQuestion.pageId = page.page_id;
          persistedQuestions.push(persistedQuestion);
          persistedQuestionByOriginalId.set(question.id, persistedQuestion);
        }
      }

      const structured = await saveFormStructure(formId.value, persistedBlocks.map((block) => ({
        page_id: block.id,
        question_ids: persistedQuestions
          .filter((question) => question.pageId === block.id)
          .map((question) => question.id)
      })));

      const blockIdMap = new Map(
        [...persistedBlockByOriginalId].map(([originalId, block]) => [originalId, block.id])
      );
      const questionIdMap = new Map(
        [...persistedQuestionByOriginalId].map(([originalId, question]) => [originalId, question.id])
      );

      activeBlockId.value = blockIdMap.get(activeBlockId.value) ?? activeBlockId.value;
      activeQuestionId.value = questionIdMap.get(activeQuestionId.value) ?? activeQuestionId.value;

      if (editRevision === revisionAtStart) {
        blocks.value = persistedBlocks;
        questions.value = persistedQuestions;
      } else {
        // 儲存請求期間可能又新增題目或繼續輸入；只回填後端 ID，保留較新的畫面狀態。
        blocks.value = blocks.value.map((block) => {
          const persisted = persistedBlockByOriginalId.get(block.id);
          return persisted ? { ...block, id: persisted.id } : block;
        });
        questions.value = questions.value.map((question) => {
          const persisted = persistedQuestionByOriginalId.get(question.id);
          const pageId = blockIdMap.get(question.pageId) ?? question.pageId;
          if (!persisted) return pageId === question.pageId ? question : { ...question, pageId };
          return {
            ...question,
            id: persisted.id,
            pageId: persisted.pageId,
            isTemp: persisted.isTemp,
            options: question.options.map((option, index) => ({
              ...option,
              id: option.id ?? persisted.options[index]?.id
            }))
          };
        });
      }
      formStore.upsert(structured);
      saved.value = editRevision === revisionAtStart;
    } catch (error) {
      saveError.value = error instanceof Error ? error.message : "儲存失敗";
      saved.value = false;
    } finally {
      saving.value = false;
      activeSave = null;
    }
  })();
  return activeSave;
};

const syncOutcomes = async (): Promise<void> => {
  if (readOnly.value || !formId.value || syncingOutcomes.value) return;
  window.clearTimeout(saveTimer);
  syncMessage.value = "";
  saveError.value = "";
  syncingOutcomes.value = true;
  try {
    if (!saved.value) await persistDraft();
    if (saveError.value) return;

    const existingOutcomeIds = new Set(
      blocks.value.flatMap((block) => block.outcomeId ? [block.outcomeId] : [])
    );
    const synced = await syncProjectOutcomes(formId.value);
    const addedPages = synced.pages.filter(
      (page) => page.project_outcome_id && !existingOutcomeIds.has(page.project_outcome_id)
    );

    formStore.upsert(synced);
    hydrate(synced);
    saved.value = true;
    if (addedPages.length) {
      activeBlockId.value = addedPages[0]?.page_id ?? activeBlockId.value;
      syncMessage.value = `已同步 ${addedPages.length} 個新增成果區段`;
      await nextTick();
      document.getElementById(`block-${activeBlockId.value}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center"
      });
    } else {
      syncMessage.value = "目前沒有新的成果可同步";
    }
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "成果同步失敗";
  } finally {
    syncingOutcomes.value = false;
  }
};

const focusEditorSection = (id: string): void => {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ behavior: "smooth", block: "start" });
};

const goToBlock = async (blockId: string): Promise<void> => {
  activeBlockId.value = blockId;
  activeQuestionId.value = "";
  await nextTick();
  focusEditorSection(`block-${blockId}`);
};

const touch = (): void => {
  if (readOnly.value) return;
  editRevision += 1;
  saved.value = false;
  pendingSave = true;
  saveError.value = "";
  validationIssues.value = [];
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void persistDraft(), 700);
};

const questionsForBlock = (blockId: string): Question[] =>
  questions.value.filter((question) => question.pageId === blockId);

const addQuestionOfType = async (type: QuestionType): Promise<void> => {
  showQuestionTypeMenu.value = false;

  let blockId = activeBlockId.value || blocks.value[0]?.id || "";

// 如果目前完全沒有成果區塊，就先在前端自動建立第一個區塊
if (!blockId) {
  const tempBlockId = `temp-block-${Date.now()}`;

  const firstBlock: Block = {
    id: tempBlockId,
    outcomeId: null,
    isRespondentInfo: false,
    title: "",
    content: ""
  };

  blocks.value.push(firstBlock);
  activeBlockId.value = tempBlockId;
  blockId = tempBlockId;

  saved.value = false;
}

  const tempId = `temp-${Date.now()}`;

  const question: Question = {
    id: tempId,
    pageId: blockId,
    title: type === "description" ? "說明標題" : "未命名問題",
    description: "",
    type: type,

    options:
      type === "choice"
        ? [
            { label: "選項 1" },
            { label: "選項 2" }
          ]
        : [],

    scaleBegin: 1,
    scaleEnd: 5,
    scaleBeginLabel: "",
    scaleEndLabel: "",
    isMultiple: false,
    isTemp: true
  };

  questions.value.push(question);

  activeBlockId.value = blockId;
  activeQuestionId.value = tempId;

  saved.value = false;
  saveError.value = "";
  touch();

  await nextTick();

  document
    .getElementById(`question-${tempId}`)
    ?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
};


const previewForm = async (): Promise<void> => {
  if (!formId.value) return;
  try {
    await persistDraft();
    if (saveError.value) return;

    const form = await getForm(formId.value);
    if (form.public_url) {
      window.open(form.public_url, "_blank", "noopener");
      return;
    }

    const previewWindow = window.open("", "_blank");
    if (!previewWindow) {
      saveError.value = "瀏覽器阻擋了預覽視窗，請允許彈出式視窗";
      return;
    }

    const esc = (value: string): string =>
      value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    const renderQuestion = (question: Question): string => {
      if (question.type === "description") {
        const description = question.description
          ? `<p>${esc(question.description)}</p>`
          : "";
        return `<section class="description"><h2>${esc(question.title)}</h2>${description}</section>`;
      }
      let answer = "";
      if (question.type === "text") {
        answer = '<textarea rows="3" placeholder="請輸入回答"></textarea>';
      } else if (question.type === "date") {
        answer = '<input type="date">';
      } else if (question.type === "scale") {
        answer = `${renderScaleLabels(question, esc)}<div class="scale">${scaleValues(question).map((score) =>
          `<label><input type="radio" name="${esc(question.id)}" value="${score}"><span>${score}</span></label>`
        ).join("")}</div>`;
      } else {
        const inputType = question.isMultiple ? "checkbox" : "radio";
        answer = question.options.map((option, index) =>
          `<label class="choice"><input type="${inputType}" name="${esc(question.id)}" value="${index}"><span>${esc(option.label)}</span></label>`
        ).join("");
      }
      return `<section class="q"><h3>${esc(question.title)} <span class="required">*</span></h3>${answer}</section>`;
    };

    const consentPreview = `<section class="block">
        <h2>${esc(consent.value.title)}</h2>
        <p>${esc(consent.value.content)}</p>
        <label>填答者的電子郵件 <span class="required">*</span> <input type="email" placeholder="請輸入電子郵件"></label>
      </section>`;
    const body = blocks.value
      .filter((block) => !block.isRespondentInfo || questionsForBlock(block.id).length > 0)
      .map((block) => `
      <section class="block">
        <h2>${esc(block.title)}</h2>
        ${block.content ? `<p>${esc(block.content)}</p>` : ""}
        ${questionsForBlock(block.id).map(renderQuestion).join("")}
      </section>
    `).join("");

    previewWindow.document.write(`<!doctype html>
<html lang="zh-Hant"><head><meta charset="UTF-8"><title>${esc(formTitle.value)}｜預覽</title>
<style>
${sharedStyles}
body{background:var(--ui-canvas);color:var(--ui-text)}
main{width:min(760px,calc(100% - 32px));margin:36px auto 70px}
header,.block{background:var(--ui-panel);border:1px solid var(--ui-border);border-radius:var(--ui-radius);padding:28px 32px;margin-bottom:16px}
header{border-top:4px solid var(--ui-emphasis)}h1{margin:0 0 10px}h2{color:var(--ui-text)}
p{color:var(--ui-text-muted)}.q{padding:22px 0;border-top:1px solid var(--ui-divider)}.q h3{font-size:15px}
textarea,input[type=date]{box-sizing:border-box;width:100%;padding:12px;border:1px solid var(--ui-border);border-radius:var(--ui-radius)}
.choice{display:flex;gap:10px;margin:12px 0}.scale{display:flex;gap:18px;flex-wrap:wrap}
.scale-labels{display:grid;gap:5px;margin:10px 0;color:var(--ui-accent);overflow-wrap:anywhere}
.scale label{display:grid;justify-items:center;gap:6px}.required{color:var(--ui-danger)}.description{padding:22px;border:1px solid var(--ui-border);border-radius:var(--ui-radius);background:var(--ui-panel)}.description h2{margin:0;color:var(--ui-text);font-size:16px}.description p{margin:24px 0 0;color:var(--ui-text-muted);font-size:16px;line-height:1.8;white-space:pre-wrap}
.badge{display:inline-block;margin-bottom:12px;padding:5px 9px;border-radius: var(--ui-radius-pill);background:var(--ui-accent-soft);color:var(--ui-accent);font-size:14px}
</style></head><body><main><header><span class="badge">預覽模式</span><h1>${esc(formTitle.value)}</h1><p>${esc(formDescription.value)}</p></header>${consentPreview}${body}</main></body></html>`);
    previewWindow.document.close();
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "預覽失敗";
  }
};


const confirmRemoveQuestion = async (id: string): Promise<void> => {
  if (!window.confirm("確定要刪除這個問題嗎？")) return;
  await removeQuestion(id);
};


const scaleValues = (question: Question): number[] => {
  const values: number[] = [];

  for (
    let value = question.scaleBegin;
    value <= question.scaleEnd;
    value++
  ) {
    values.push(value);
  }

  return values;
};

const renderScaleLabels = (question: Question, escapeHtml: (value: string) => string): string => {
  const labels = [
    [question.scaleBegin, question.scaleBeginLabel.trim()],
    [question.scaleEnd, question.scaleEndLabel.trim()]
  ] as const;
  const entries = labels.filter(([, label]) => label).map(([score, label]) =>
    `<span>${score}：${escapeHtml(label)}</span>`
  );
  return entries.length ? `<div class="scale-labels">${entries.join("")}</div>` : "";
};

const removeQuestion = async (id: string): Promise<void> => {
  const index = questions.value.findIndex(
    (question) => question.id === id
  );

  if (index === -1) return;

  // 先從畫面刪除，temp 題目不需要呼叫後端
  questions.value.splice(index, 1);

  activeQuestionId.value =
    questions.value[Math.max(0, index - 1)]?.id ?? "";

  saved.value = false;
  saveError.value = "";

  // 如果是已經存在後端的正式題目，再嘗試同步刪除
  if (!id.startsWith("temp-")) {
    try {
      await deleteQuestionApi(id);
    } catch (error) {
      saveError.value =
        error instanceof Error
          ? `${error.message}（畫面上的題目已刪除）`
          : "題目已從畫面刪除，但後端同步失敗";
    }
  }
};
const duplicateQuestion = async (question: Question): Promise<void> => {
  const newId = `temp-${Date.now()}`;

  const copiedQuestion: Question = {
    ...question,
    id: newId,
    title: question.title,
    options: question.options.map((option) => ({
      ...option,
      id: undefined
    })),
    isTemp: true
  };

  const index = questions.value.findIndex(
    (item) => item.id === question.id
  );

  if (index === -1) return;

  questions.value.splice(index + 1, 0, copiedQuestion);

  activeQuestionId.value = newId;
  activeBlockId.value = question.pageId;

  saved.value = false;
  saveError.value = "";

  await nextTick();

  document
    .getElementById(`question-${newId}`)
    ?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
};

const changeType = (question: Question): void => {
  if (question.type === "choice" && question.options.length === 0) {
    question.options = [{ label: "選項 1" }, { label: "選項 2" }];
  }
  if (question.type !== "choice") {
    question.options = [];
    question.isMultiple = false;
  }
  touch();
};

const addOption = (question: Question): void => {
  question.options.push({ label: `選項 ${question.options.length + 1}` });
  touch();
};

const addBlock = async (): Promise<void> => {
  // 先在前端建立成果區塊，不等待 API
  const tempBlockId = `temp-block-${Date.now()}`;

  const newBlock: Block = {
    id: tempBlockId,
    outcomeId: null,
    isRespondentInfo: false,
    title: `成果區塊 ${blocks.value.length + 1}`,
    content: ""
  };

  blocks.value.push(newBlock);

  // 新增完直接切換到這個成果區塊
  activeBlockId.value = tempBlockId;
  activeQuestionId.value = "";

  saved.value = false;
  saveError.value = "";

  await nextTick();

  // 自動滑到剛新增的成果區塊
  document
    .getElementById(`block-${tempBlockId}`)
    ?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
};

const addRespondentInfoBlock = async (): Promise<void> => {
  if (respondentBlock.value) {
    activeBlockId.value = respondentBlock.value.id;
    return;
  }
  const tempBlockId = `temp-block-${Date.now()}`;
  blocks.value.unshift({
    id: tempBlockId,
    outcomeId: null,
    isRespondentInfo: true,
    title: "基本資料",
    content: "請填寫以下基本資料。"
  });
  activeBlockId.value = tempBlockId;
  activeQuestionId.value = "";
  touch();
  await nextTick();
  document.getElementById(`block-${tempBlockId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  window.clearTimeout(saveTimer);
  await persistDraft();
};

const removeBlock = async (blockId: string): Promise<boolean> => {
  if (blocks.value.find((block) => block.id === blockId)?.isRespondentInfo) return false;
  if (blocks.value.length <= 1) return false;
  try {
    if (!blockId.startsWith("temp-block-")) await deletePage(blockId);
    blocks.value = blocks.value.filter((block) => block.id !== blockId);
    questions.value = questions.value.filter((question) => question.pageId !== blockId);
    activeBlockId.value = blocks.value[0]?.id ?? "";
    saved.value = true;
    return true;
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "刪除區塊失敗";
    return false;
  }
};

const confirmRemoveBlock = async (block: Block): Promise<void> => {
  const isSyncedOutcome = Boolean(block.outcomeId);
  const message = isSyncedOutcome
    ? `確定要從這份表單移除「${block.title || "未命名成果"}」嗎？\n\n這不會刪除專案的成果初列，之後再次同步也不會重複加入。`
    : `確定要刪除「${block.title || "未命名區塊"}」嗎？`;
  if (!window.confirm(message)) return;
  const removed = await removeBlock(block.id);
  if (removed && isSyncedOutcome) {
    syncMessage.value = `已從這份表單移除「${block.title || "未命名成果"}」`;
  }
};

const moveQuestion = (questionId: string, offset: -1 | 1): void => {
  const question = questions.value.find((item) => item.id === questionId);
  if (!question) return;
  const blockQuestions = questionsForBlock(question.pageId);
  const fromBlockIndex = blockQuestions.findIndex((item) => item.id === questionId);
  const target = blockQuestions[fromBlockIndex + offset];
  if (!target) return;
  const fromIndex = questions.value.findIndex((item) => item.id === questionId);
  const toIndex = questions.value.findIndex((item) => item.id === target.id);
  questions.value.splice(fromIndex, 1);
  questions.value.splice(toIndex, 0, question);
  activeQuestionId.value = questionId;
  touch();
};

const startQuestionDrag = (event: DragEvent, questionId: string): void => {
  draggedQuestionId.value = questionId;
  event.dataTransfer?.setData("text/plain", questionId);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
};

const dropQuestion = (targetQuestionId: string): void => {
  const sourceQuestionId = draggedQuestionId.value;
  if (!sourceQuestionId || sourceQuestionId === targetQuestionId) {
    dragOverQuestionId.value = null;
    return;
  }

  const fromIndex = questions.value.findIndex((question) => question.id === sourceQuestionId);
  const targetIndex = questions.value.findIndex((question) => question.id === targetQuestionId);
  if (fromIndex < 0 || targetIndex < 0) return;
  const [question] = questions.value.splice(fromIndex, 1);
  const targetQuestion = questions.value.find((item) => item.id === targetQuestionId);
  if (targetQuestion) {
    question.pageId = targetQuestion.pageId;
    activeBlockId.value = targetQuestion.pageId;
  }
  const insertIndex = fromIndex < targetIndex ? targetIndex : targetIndex;
  questions.value.splice(insertIndex, 0, question);
  activeQuestionId.value = sourceQuestionId;
  draggedQuestionId.value = null;
  dragOverQuestionId.value = null;
  touch();
};

const endQuestionDrag = (): void => {
  draggedQuestionId.value = null;
  dragOverQuestionId.value = null;
};

const publishIssues = (): { issues: string[]; consentIncomplete: boolean } => {
  const issues: string[] = [];
  if (!formTitle.value.trim() || formTitle.value.trim() === "未命名表單") {
    issues.push("請完成表單名稱");
  }
  if (!respondentBlock.value) {
    issues.push("請新增基本資料區段");
  }
  const consentIssues: string[] = [];
  if (!consent.value.title.trim()) consentIssues.push("請完成知情同意書標題");
  if (!consent.value.organization_name.trim()) consentIssues.push("請填寫知情同意書的主辦單位");
  if (!consent.value.content.trim()) consentIssues.push("請完成知情同意書內容");
  if (!consent.value.contact_name.trim() || !consent.value.contact_email.trim()) {
    consentIssues.push("請填寫知情同意書的聯絡人與 Email");
  }
  issues.push(...consentIssues);
  for (const [blockIndex, block] of blocks.value.entries()) {
    const blockName = block.title.trim();
    const blockLabel = blockName || `區塊 ${blockIndex + 1}`;
    if (!blockName || blockName === "未命名區塊" || /^區塊 \d+$/.test(blockName)) {
      issues.push(block.isRespondentInfo ? "請完成基本資料區段名稱" : `請完成第 ${blockIndex + 1} 個關鍵精神區塊的名稱`);
    }
    const blockQuestions = questionsForBlock(block.id);
    if (!block.isRespondentInfo && !blockQuestions.some((question) => question.type !== "description")) {
      issues.push(`「${blockLabel}」至少需要一個可填答的問題`);
    }
    for (const [questionIndex, question] of blockQuestions.entries()) {
      const questionLabel = `「${blockLabel}」第 ${questionIndex + 1} 題`;
      if (!question.title.trim() || question.title.trim() === "未命名問題") {
        issues.push(`${questionLabel}尚未完成題目內容`);
      }
      if (question.type === "choice") {
        if (!question.options.length || question.options.some((option) => !option.label.trim())) {
          issues.push(`${questionLabel}的選項尚未完成`);
        }
      }
    }
  }
  return { issues, consentIncomplete: consentIssues.length > 0 };
};

const openPublishDialog = (): void => {
  if (readOnly.value) return;
  const { issues, consentIncomplete } = publishIssues();
  validationIssues.value = issues;
  if (validationIssues.value.length) {
    if (consentIncomplete) showConsentEditor.value = true;
    saveError.value = "發布前請先完成以下內容";
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  showPublishDialog.value = true;
};

const publish = async (): Promise<void> => {
  window.clearTimeout(saveTimer);
  saveError.value = "";
  publishing.value = true;
  try {
    if (!saved.value) await persistDraft();
    if (!formId.value || saveError.value || !saved.value) return;
    const published = await updateForm(formId.value, {
      status: "published",
      shuffle_outcome_questions: shuffleOutcomeQuestions.value
    });
    formStore.upsert(published);
    hydrate(published);
    saved.value = true;
    showPublishDialog.value = false;
    showToast.value = true;
    window.setTimeout(() => (showToast.value = false), 2400);
    await nextTick();
    shareSection.value?.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "發布失敗";
  } finally {
    publishing.value = false;
  }
};

// ==============================
// 匯出學習單
// ==============================
const exportWorksheet = (): void => {
  const allQuestions = questions.value.filter(
    (question) => question.type !== "description"
  );

  if (allQuestions.length === 0) {
    saveError.value = "目前沒有可以匯出的題目";
    return;
  }

  const escapeHtml = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  const questionHtml = allQuestions
    .map((question, index) => {
      const title = escapeHtml(question.title || "未命名問題");

      if (question.type === "description") {
        const description = question.description
          ? `<div class="heading-description">${escapeHtml(question.description)}</div>`
          : "";
        return `
          <div class="section-heading">
            <div class="section-heading-title">${title}</div>
            ${description}
          </div>
        `;
      }

      // 問答題
      if (question.type === "text") {
        return `
          <div class="question">
            <div class="question-title">${index + 1}. ${title}</div>
            <div class="answer-line"></div>
            <div class="answer-line"></div>
            <div class="answer-line"></div>
          </div>
        `;
      }

      // 選擇題
      if (question.type === "choice") {
        const options = question.options
          .map(
            (option, optionIndex) => `
              <div class="option">
                ○ ${String.fromCharCode(65 + optionIndex)}.
                ${escapeHtml(option.label)}
              </div>
            `
          )
          .join("");

        return `
          <div class="question">
            <div class="question-title">${index + 1}. ${title}</div>
            <div class="options">${options}</div>
          </div>
        `;
      }

      // 日期題
      if (question.type === "date") {
        return `
          <div class="question">
            <div class="question-title">${index + 1}. ${title}</div>
            <div class="date-answer">
              ______ 年 ______ 月 ______ 日
            </div>
          </div>
        `;
      }

      // 量表題
      if (question.type === "scale") {
        const scale = scaleValues(question)
          .map(
            (value) => `
              <span class="scale-item">○ ${value}</span>
            `
          )
          .join("");

        return `
          <div class="question">
            <div class="question-title">${index + 1}. ${title}</div>
            ${renderScaleLabels(question, escapeHtml)}
            <div class="scale">${scale}</div>
          </div>
        `;
      }

      return "";
    })
    .join("");

  const descriptionHtml = formDescription.value
    ? `<div class="description">${escapeHtml(formDescription.value)}</div>`
    : "";

  const worksheetHtml = `
    <!DOCTYPE html>
    <html lang="zh-Hant">
    <head>
      <meta charset="UTF-8">

      <title>${escapeHtml(formTitle.value || "學習單")}</title>

      <style>
        @page {
          size: A4;
          margin: 18mm;
        }

        * {
          box-sizing: border-box;
        }

        body {
          font-family: "Microsoft JhengHei", sans-serif;
          color: #222;
          line-height: 1.7;
          font-size: 15px;
        }

        h1 {
          text-align: center;
          font-size: 24px;
          margin-bottom: 8px;
        }

        .description {
          text-align: center;
          color: #666;
          margin-bottom: 28px;
        }

        .student-info {
          display: flex;
          justify-content: space-between;
          margin-bottom: 32px;
          border-bottom: 1px solid #bbb;
          padding-bottom: 12px;
        }

        .question {
          margin-bottom: 28px;
          page-break-inside: avoid;
        }

        .question-title {
          font-weight: 600;
          font-size: 17px;
          margin-bottom: 12px;
        }

        .section-heading {
          margin: 30px 0 20px;
          padding-bottom: 10px;
          border-bottom: 1px solid #bbb;
          page-break-inside: avoid;
        }

        .section-heading-title {
          font-size: 18px;
          font-weight: 700;
        }

        .heading-description {
          margin-top: 14px;
          color: #555;
          font-size: 14px;
          white-space: pre-wrap;
        }

        .answer-line {
          height: 32px;
          border-bottom: 1px solid #aaa;
        }

        .options {
          margin-left: 20px;
        }

        .option {
          margin: 8px 0;
        }

        .date-answer {
          margin-top: 18px;
          margin-left: 20px;
        }

        .scale {
          display: flex;
          gap: 22px;
          flex-wrap: wrap;
          margin-top: 15px;
          margin-left: 20px;
        }

        .scale-item {
          white-space: nowrap;
        }

        .scale-labels {
          display: grid;
          gap: 5px;
          margin: 12px 0 0 20px;
          overflow-wrap: anywhere;
        }

        .footer {
          margin-top: 50px;
          text-align: center;
          font-size: 14px;
          color: #999;
        }
      </style>
    </head>

    <body>

      <h1>${escapeHtml(formTitle.value || "學習單")}</h1>

      ${descriptionHtml}

      <div class="student-info">
        <span>姓名：________________</span>
        <span>班級：________________</span>
        <span>日期：________________</span>
      </div>

      ${questionHtml}

      <div class="footer">
        SROI 學習單
      </div>
    </body>
    </html>
  `;

  const printWindow = window.open("", "_blank");

  if (!printWindow) {
    saveError.value = "瀏覽器阻擋了學習單視窗";
    return;
  }

  printWindow.document.open();
  printWindow.document.write(worksheetHtml);
  printWindow.document.close();
};

const copyPublishedLink = async (): Promise<void> => {
  if (!publishedLink.value) return;
  try {
    await navigator.clipboard.writeText(publishedLink.value);
  } catch {
    // The link remains visible when clipboard permission is unavailable.
  }
};

const openResponses = async (): Promise<void> => {
  if (!formId.value) return;
  window.clearTimeout(saveTimer);
  if (!saved.value) await persistDraft();
  if (saveError.value) return;
  await router.push({
    name: "form-responses",
    params: { projectId: sourceProjectId.value, formId: formId.value }
  });
};

const openQuestionTab = (): void => {
  activeTab.value = "questions";
  showSettingsPanel.value = false;
};

const openSettings = (): void => {
  activeTab.value = "settings";
  showSettingsPanel.value = true;
};

const toggleThemePanel = (): void => {
  showThemePanel.value = !showThemePanel.value;
};

const scrollToActiveBlock = (): void => {
  const target = document.querySelector(".block-editor--active");
  target?.scrollIntoView({ behavior: "smooth", block: "center" });
};

onMounted(() => void initializeForm());
</script>

<template>
  <div class="builder-shell">
    <div class="builder-toolbar">
      <header class="topbar form-topbar">
        <div class="topbar__left">
          <button class="icon-button icon-button--back" type="button" aria-label="返回專案" title="返回專案" @click="goBack">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <div class="document-meta">
            <input v-model="formTitle" class="document-meta__title" aria-label="表單名稱" :readonly="readOnly" @input="touch" />
            <span class="document-meta__status" :class="{ 'document-meta__status--error': saveError }">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4.6 4.6 0 0 1-.4-9.2A6 6 0 0 1 18.1 8a4 4 0 0 1-.1 8H7Z" /><path d="m9.5 13 1.7 1.7 3.5-4" /></svg>
              {{ readOnly ? "僅供檢視" : saveError ? "發生錯誤" : initializing ? "載入中…" : saving ? "儲存中…" : saved ? "已儲存" : "尚未儲存" }}
            </span>
          </div>
        </div>

        <div class="topbar__actions">

          <button type="button" class="worksheet-export-btn" @click="exportWorksheet">匯出學習單</button>

          <button v-if="!readOnly" class="publish-button" type="button" :disabled="initializing || saving || publishing" @click="openPublishDialog">
            {{ formStatus === "published" ? "重新發布" : "發布" }}
          </button>
          <RouterLink
            class="avatar-button"
            to="/profile"
            :aria-label="`前往 ${user?.name || user?.email || '使用者'} 的個人資料`"
            :title="toFullEmail(user?.email) || '個人資料'"
          >{{ userInitial }}</RouterLink>
        </div>
      </header>

      <nav class="form-tabs" aria-label="表單功能">
        <span class="form-tabs__item" aria-current="page">問題</span>
        <button v-if="canViewResponses" class="form-tabs__item" type="button" @click="openResponses">回覆</button>
      </nav>
    </div>

    <main class="workspace">
      <div class="workspace-intro">
        <p v-if="saveError && !validationIssues.length" class="connection-error" role="alert">{{ saveError }}</p>
        <p v-if="syncMessage" class="sync-message" role="status">{{ syncMessage }}</p>
        <section v-if="validationIssues.length" class="validation-reminder" role="alert">
          <strong>發布前請先完成以下內容</strong>
          <ul>
            <li v-for="issue in validationIssues" :key="issue">{{ issue }}</li>
          </ul>
        </section>
        <section class="form-heading">
          <div class="form-heading__accent"></div>
          <label>
            <span class="sr-only">表單標題</span>
            <textarea v-model="formTitle" rows="1" class="form-heading__title" :readonly="readOnly" @input="touch"></textarea>
          </label>
          <label>
            <span class="sr-only">表單說明</span>
            <textarea v-model="formDescription" rows="2" class="form-heading__description" :readonly="readOnly" placeholder="表單說明" @input="touch"></textarea>
          </label>
        </section>
        <section v-if="publishedLink" id="form-share" ref="shareSection" class="share-link" tabindex="-1" aria-label="分享已發布的表單">
          <img v-if="qrCodeUrl && !qrLoadFailed" class="share-link__qr" :src="qrCodeUrl" width="128" height="128" alt="公開填答連結的 QR Code" @error="qrLoadFailed = true" />
          <div class="share-link__details">
            <strong>公開填答連結</strong>
            <a class="share-link__url" :href="publishedLink" target="_blank" rel="noopener">{{ publishedLink }}</a>
            <p v-if="qrLoadFailed" role="status">無法載入 QR Code，請重新整理後再試。</p>
            <div class="share-link__actions">
              <button type="button" @click="copyPublishedLink">複製連結</button>
              <a v-if="qrCodeUrl && !qrLoadFailed" :href="qrCodeUrl" download="form-qr-code.png">下載 QR Code</a>
            </div>
          </div>
        </section>
      </div>

      <aside class="form-outline">
        <details class="form-outline__panel" :open="openOutlineAtStart">
          <summary>表單大綱</summary>
          <nav aria-label="表單區塊">
            <button v-if="publishedLink" class="form-outline__link form-outline__share" type="button" @click="focusEditorSection('form-share')">
              公開連結與 QR Code
            </button>
            <button class="form-outline__link" type="button" @click="focusEditorSection('consent-settings')">知情同意書</button>
            <button
              v-if="respondentBlock"
              class="form-outline__link"
              type="button"
              :aria-current="activeBlockId === respondentBlock.id ? 'location' : undefined"
              @click="goToBlock(respondentBlock.id)"
            >基本資料</button>

            <header class="form-outline__section">
              <strong>成果區塊</strong>
              <button
                v-if="!readOnly"
                type="button"
                class="sync-outcomes-button"
                :class="{ 'sync-outcomes-button--loading': syncingOutcomes }"
                :disabled="initializing || saving || syncingOutcomes"
                aria-label="同步專案成果"
                :title="syncingOutcomes ? '正在同步專案成果' : '同步專案成果'"
                @click="syncOutcomes"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 7v5h-5" />
                  <path d="M4 17v-5h5" />
                  <path d="M6.1 8.1A7 7 0 0 1 18.8 10L20 12" />
                  <path d="M17.9 15.9A7 7 0 0 1 5.2 14L4 12" />
                </svg>
              </button>
            </header>
            <ul v-if="questionBlocks.length" class="form-outline__list">
              <li v-for="(block, index) in questionBlocks" :key="block.id" class="form-outline__row">
                <button
                  type="button"
                  class="form-outline__link"
                  :aria-current="activeBlockId === block.id ? 'location' : undefined"
                  @click="goToBlock(block.id)"
                ><span>{{ index + 1 }}</span>{{ block.title || '未命名成果' }}</button>
                <button
                  v-if="!readOnly && block.outcomeId"
                  type="button"
                  class="form-outline__remove"
                  :aria-label="`從表單移除 ${block.title || '未命名成果'}`"
                  @click="confirmRemoveBlock(block)"
                >×</button>
              </li>
            </ul>
            <p v-else class="form-outline__empty">目前沒有成果區塊</p>

          </nav>
        </details>
      </aside>

      <div class="form-canvas">
        <section v-if="showThemePanel" class="utility-panel">
          <strong>表單主題</strong>
          <p>目前使用 SROI 系統主題。</p>
          <button type="button" @click="showThemePanel = false">完成</button>
        </section>
        <section v-if="showSettingsPanel" class="utility-panel">
          <strong>表單設定</strong>
          <label class="settings-row">
            <span>表單名稱</span>
            <input v-model="formTitle" @input="touch" />
          </label>
          <label class="settings-row">
            <span>表單說明</span>
            <textarea v-model="formDescription" rows="3" @input="touch"></textarea>
          </label>
          <p>更多設定（例如截止時間）需要後端欄位支援後再加入。</p>
          <button type="button" @click="openQuestionTab">返回問題</button>
        </section>
        <section id="consent-settings" class="consent-editor" tabindex="-1">
          <header class="consent-editor__header">
            <div>
              <h2>知情同意書</h2>
              <p>填答者會先在這一頁閱讀同意書並輸入信箱，再開始填答。</p>
            </div>
            <button type="button" aria-controls="consent-editor-body" :aria-expanded="showConsentEditor" @click="showConsentEditor = !showConsentEditor">
              {{ showConsentEditor ? '收合' : readOnly ? '查看內容' : '編輯內容' }}
            </button>
          </header>

          <fieldset id="consent-editor-body" v-show="showConsentEditor" class="consent-editor__body" :disabled="readOnly">
            <label class="consent-field consent-field--wide">
              <span>同意書標題 <b>*</b></span>
              <input v-model="consent.title" maxlength="255" @input="touch" />
            </label>
            <label class="consent-field consent-field--wide">
              <span>主辦單位 <b>*</b></span>
              <input v-model="consent.organization_name" maxlength="255" @input="touch" />
            </label>
            <label class="consent-field consent-field--wide">
              <span>參與及資料使用說明 <b>*</b></span>
              <textarea v-model="consent.content" rows="5" @input="touch"></textarea>
            </label>
            <label class="consent-field consent-field--wide">
              <span>其他教學或研究使用說明</span>
              <textarea v-model="consent.secondary_use_description" rows="4" @input="touch"></textarea>
            </label>
            <label class="consent-field consent-field--wide">
              <span>撤回同意方式</span>
              <textarea v-model="consent.withdrawal_method" rows="2" @input="touch"></textarea>
            </label>
            <label class="consent-field">
              <span>聯絡人 <b>*</b></span>
              <input v-model="consent.contact_name" maxlength="255" @input="touch" />
            </label>
            <label class="consent-field">
              <span>聯絡 Email <b>*</b></span>
              <input v-model="consent.contact_email" type="email" maxlength="255" @input="touch" />
            </label>
            <label class="consent-field">
              <span>聯絡電話</span>
              <input v-model="consent.contact_phone" maxlength="100" @input="touch" />
            </label>
            <div class="consent-options consent-field--wide">
              <label>
                <input v-model="consent.secondary_use_enabled" type="checkbox" @change="touch" />
                <span><strong>詢問其他教學／研究使用授權</strong><small>此項會和參與問卷的必要同意分開，填答者可以不同意。</small></span>
              </label>
            </div>
            <section class="system-email-field consent-field--wide">
              <div>
                <span>系統必填欄位</span>
                <strong>填答者的電子郵件 <b>*</b></strong>
                <small>每個電子郵件只能填寫此表單一次。</small>
              </div>
              <div class="system-email-field__preview">請輸入電子郵件</div>
            </section>
          </fieldset>
        </section>

        <fieldset class="readonly-fieldset" :disabled="readOnly">
        <section v-if="!respondentBlock" class="respondent-block-reminder">
          <div>
            <strong>尚未建立基本資料區段</strong>
            <p>這裡可以新增姓名、電話或身分別等基本資料題目。</p>
          </div>
          <button type="button" @click="addRespondentInfoBlock">＋ 新增基本資料區段</button>
        </section>

        <section
          v-for="(block, blockIndex) in blocks"
          :id="`block-${block.id}`"
          :key="block.id"
          tabindex="-1"
          class="block-editor"
          :class="{ 'block-editor--active': activeBlockId === block.id }"
          @click="activeBlockId = block.id"
        >
          <header class="block-editor__header">
            <div>
              <span>{{ block.isRespondentInfo ? '基本資料區段' : `成果區塊 ${blocks.slice(0, blockIndex + 1).filter((item) => !item.isRespondentInfo).length}` }}</span>
              <input v-model="block.title" aria-label="區塊名稱" placeholder="例如：同理心" @input="touch" />
              <textarea v-model="block.content" rows="1" aria-label="區塊說明" placeholder="說明這個區塊評估的能力" @input="touch"></textarea>
            </div>
            <button v-if="!block.isRespondentInfo" type="button" :disabled="blocks.length <= 1" @click.stop="confirmRemoveBlock(block)">刪除區塊</button>
          </header>

        <section
          v-for="(question, index) in questionsForBlock(block.id)"
          :id="`question-${question.id}`"
          :key="question.id"
          class="question-card"
          :class="{
            'question-card--active': activeQuestionId === question.id,
            'question-card--dragging': draggedQuestionId === question.id,
            'question-card--drag-over': dragOverQuestionId === question.id && draggedQuestionId !== question.id
          }"
          @dragover.prevent="dragOverQuestionId = question.id"
          @dragleave="dragOverQuestionId === question.id && (dragOverQuestionId = null)"
          @drop.prevent="dropQuestion(question.id)"
          @click="activeQuestionId = question.id"
        >
          <button
            class="drag-handle"
            type="button"
            :draggable="!readOnly"
            aria-label="拖曳以調整題目順序"
            title="拖曳以排序"
            @dragstart.stop="startQuestionDrag($event, question.id)"
            @dragend="endQuestionDrag"
          >⠿</button>

          <div v-if="question.type === 'description'" class="heading-editor">
            <input
              v-model="question.title"
              class="heading-editor__title"
              aria-label="說明標題"
              placeholder="說明標題"
              @input="touch"
            />
            <textarea
              v-model="question.description"
              class="heading-editor__description"
              rows="3"
              aria-label="說明內容"
              placeholder="輸入說明內容"
              @input="touch"
            ></textarea>
          </div>

          <div v-else class="question-card__top">
            <div class="question-title-wrap">
              <span class="question-number">{{ index + 1 }}.</span>
              <input v-model="question.title" class="question-title" aria-label="問題標題" @input="touch" />
              <span class="required-mark" aria-label="必填">＊</span>
            </div>

            <label class="type-select">
              <span class="type-select__icon">{{ questionTypes.find((item) => item.value === question.type)?.icon }}</span>
              <select v-model="question.type" aria-label="題型" @change="changeType(question)">
                <option v-for="type in questionTypes" :key="type.value" :value="type.value">{{ type.label }}</option>
              </select>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 10 4 4 4-4" /></svg>
            </label>
          </div>

          <div v-if="question.type !== 'description'" class="answer-area">
            <div v-if="question.type === 'text'" class="text-preview">填答者的文字回答</div>
            <div v-else-if="question.type === 'scale'" class="scale-editor">
              <div class="scale-editor__range">
                <span class="scale-editor__caption">分數範圍</span>
                <div class="scale-editor__bounds">
                  <select v-model.number="question.scaleBegin" aria-label="量表最低分" @change="touch">
                    <option v-for="start in scaleStarts" :key="start" :value="start">{{ start }}</option>
                  </select>
                  <span>到</span>
                  <select v-model.number="question.scaleEnd" aria-label="量表最高分" @change="touch">
                    <option v-for="end in scaleEnds" :key="end" :value="end">{{ end }}</option>
                  </select>
                </div>
              </div>
              <div class="scale-editor__labels">
                <label class="scale-editor__label">
                  <span class="scale-editor__caption">最低分說明 <small>選填</small></span>
                  <span class="scale-editor__field">
                    <span class="scale-editor__score" aria-hidden="true">{{ question.scaleBegin }}</span>
                    <input v-model="question.scaleBeginLabel" placeholder="例如：非常不同意" maxlength="255" @input="touch" />
                  </span>
                </label>
                <label class="scale-editor__label">
                  <span class="scale-editor__caption">最高分說明 <small>選填</small></span>
                  <span class="scale-editor__field">
                    <span class="scale-editor__score" aria-hidden="true">{{ question.scaleEnd }}</span>
                    <input v-model="question.scaleEndLabel" placeholder="例如：非常同意" maxlength="255" @input="touch" />
                  </span>
                </label>
              </div>
            </div>
            <div v-else-if="question.type === 'date'" class="date-preview">
              <span>年 / 月 / 日</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4m8-4v4M4 10h16" /></svg>
            </div>
            <template v-else>
              <div v-for="(option, optionIndex) in question.options" :key="option.id ?? optionIndex" class="option-row">
                <span :class="question.isMultiple ? 'option-box' : 'option-circle'"></span>
                <input v-model="option.label" :aria-label="`選項 ${optionIndex + 1}`" @input="touch" />
                <button v-if="question.options.length > 1" class="remove-option" type="button" aria-label="刪除選項" @click.stop="question.options.splice(optionIndex, 1); touch()">×</button>
              </div>
              <button class="add-option" type="button" @click.stop="addOption(question)">＋ 新增選項</button>
            </template>
          </div>

          <footer v-if="activeQuestionId === question.id" class="question-card__footer">
            <button class="footer-icon" type="button" aria-label="上移問題" title="上移" :disabled="index === 0" @click.stop="moveQuestion(question.id, -1)">↑</button>
            <button class="footer-icon" type="button" aria-label="下移問題" title="下移" :disabled="index === questionsForBlock(block.id).length - 1" @click.stop="moveQuestion(question.id, 1)">↓</button>
            <button class="footer-icon" type="button" aria-label="複製問題" title="複製" @click.stop="duplicateQuestion(question)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="1.5" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3" /></svg>
            </button>
            <button
  class="footer-icon"
  type="button"
  aria-label="刪除問題" title="刪除" @click.stop="confirmRemoveQuestion(question.id)">
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
  </svg>
</button>
            <span v-if="question.type === 'choice'" class="footer-divider"></span>
            <label v-if="question.type === 'choice'" class="required-toggle">
              多選
              <input v-model="question.isMultiple" type="checkbox" @change="touch" />
              <span></span>
            </label>
          </footer>
        </section>

          <section v-if="questionsForBlock(block.id).length === 0" class="empty-questions">
            <strong>這個區塊還沒有題目</strong>
            <p>{{ block.isRespondentInfo ? "可加入姓名、電話或其他需要的填答資料。" : `加入用來評估「${block.title || '這項能力'}」的問題。` }}</p>
            <button type="button" @click.stop="activeBlockId = block.id; showQuestionTypeMenu = true">＋ 新增第一題</button>
          </section>

          <button v-else class="block-add-question" type="button" @click.stop="activeBlockId = block.id; showQuestionTypeMenu = true">＋ 在此區塊新增問題</button>
        </section>

        <button v-if="!readOnly" class="add-block" type="button" @click="addBlock">＋ 新增成果區塊</button>
        <button v-if="!readOnly && !blocks.length" class="mobile-add" type="button" @click="showQuestionTypeMenu = true">＋ 新增問題</button>
        </fieldset>
        <p class="canvas-footer">請勿透過表單提交密碼或其他機密資訊。</p>
      </div>


    </main>

    <div v-if="showQuestionTypeMenu" class="question-type-backdrop" @click="showQuestionTypeMenu = false">
      <section class="question-type-menu" role="dialog" aria-modal="true" aria-label="選擇題型" @click.stop>
        <strong>新增問題</strong>
        <button v-for="type in questionTypes" :key="type.value" type="button" @click="addQuestionOfType(type.value)">
          <span>{{ type.icon }}</span>{{ type.label }}
        </button>
        <button type="button" class="question-type-menu__cancel" @click="showQuestionTypeMenu = false">取消</button>
      </section>
    </div>

    <div v-if="showPublishDialog" class="publish-dialog-backdrop" @click.self="showPublishDialog = false">
      <section class="publish-dialog" role="dialog" aria-modal="true" aria-labelledby="publish-dialog-title">
        <header>
          <p>{{ formStatus === 'published' ? '重新發布設定' : '發布設定' }}</p>
          <h2 id="publish-dialog-title">填答時要打散成果區塊的題目嗎？</h2>
          <span>基本資料區塊不受此設定影響，永遠會先顯示。</span>
        </header>

        <div class="publish-options">
          <label :class="{ 'publish-option--selected': shuffleOutcomeQuestions }">
            <input v-model="shuffleOutcomeQuestions" type="radio" :value="true" />
            <span>
              <strong>打散題目</strong>
              <small>完成基本資料後，系統會將所有成果區塊的題目隨機混排。</small>
            </span>
          </label>
          <label :class="{ 'publish-option--selected': !shuffleOutcomeQuestions }">
            <input v-model="shuffleOutcomeQuestions" type="radio" :value="false" />
            <span>
              <strong>維持原本順序</strong>
              <small>依照設計者設定的區塊與題目順序顯示。</small>
            </span>
          </label>
        </div>

        <footer>
          <button type="button" class="publish-dialog__cancel" :disabled="publishing" @click="showPublishDialog = false">取消</button>
          <button type="button" class="publish-dialog__confirm" :disabled="publishing" @click="publish">
            {{ publishing ? '發布中…' : (formStatus === 'published' ? '確認重新發布' : '確認發布') }}
          </button>
        </footer>
      </section>
    </div>

    <Transition name="toast">
      <div v-if="showToast" class="toast">表單已發布！分享連結已建立。</div>
    </Transition>
  </div>
</template>

<style scoped>
.readonly-fieldset { display: contents; min-width: 0; margin: 0; padding: 0; border: 0; }
.builder-shell {
  min-height: 100vh;
  color: var(--ui-text);
}

button,
input,
textarea,
select { font: inherit; }

svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; }

.builder-toolbar {
  position: sticky;
  z-index: 20;
  top: 0;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 24px;
}

.topbar__left,
.topbar__actions { display: flex; align-items: center; gap: 10px; }

.icon-button {
  display: grid;
  width: 42px;
  height: 42px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: #fff;
}

.icon-button:hover { background: #ffffff20; }
.icon-button svg { width: 22px; height: 22px; }

.document-meta { display: grid; gap: 3px; }
.document-meta__title { width: min(320px, 28vw); border: 0; border-bottom: 1px solid transparent; outline: 0; background: transparent; color: #fff; font-size: 16px; font-weight: 700; }
.document-meta__title:focus { border-color: var(--ui-on-dark-focus); }
.document-meta__status { display: flex; align-items: center; gap: 5px; color: var(--ui-on-dark-muted); font-size: 14px; }
.document-meta__status--error { color: #ffa7af; }
.document-meta__status svg { width: 15px; height: 15px; }

.publish-button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 18px;
  border: 0;
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
  color: var(--ui-action);
  font-size: 14px;
  font-weight: 650;
}

.publish-button:hover:not(:disabled) { background: var(--ui-accent-soft); }
.publish-button:disabled { cursor: wait; opacity: .55; }
.publish-button svg { width: 17px; height: 17px; }
.avatar-button { display: grid; width: 38px; height: 38px; place-items: center; border: 1px solid var(--ui-border); border-radius: 50%; background: var(--ui-subtle); color: var(--ui-text); font-size: 14px; font-weight: 750; text-decoration: none; }
.avatar-button:hover { border-color: var(--ui-accent); background: var(--ui-accent-soft); }
.topbar :is(button, a):focus-visible { outline: 2px solid var(--ui-on-dark-focus); outline-offset: 2px; }

.workspace { display: grid; grid-template-areas: "intro" "outline" "canvas"; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 16px; width: min(760px, calc(100% - 48px)); margin: 0 auto; padding: 28px 0 60px; --form-jump-offset: 124px; }
.workspace-intro, .form-canvas { display: grid; min-width: 0; gap: 14px; }
.workspace-intro { grid-area: intro; }
.form-canvas { grid-area: canvas; }
.form-outline { grid-area: outline; min-width: 0; }
.form-outline__panel { border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.form-outline__panel > summary { padding: 12px 14px; color: var(--ui-text); font-size: 14px; font-weight: 750; cursor: pointer; }
.form-outline__panel nav { display: grid; gap: 4px; padding: 8px; border-top: 1px solid var(--ui-divider); }
.form-outline__section { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-inline: 8px 0; color: var(--ui-text-muted); font-size: 14px; }
.form-outline__list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.form-outline__row { display: flex; align-items: center; gap: 2px; }
.form-outline__link, .form-outline__remove { border: 0; border-radius: var(--ui-radius); background: transparent; color: var(--ui-text); font-size: 14px; }
.form-outline__link { display: flex; align-items: baseline; flex: 1; gap: 8px; min-width: 0; min-height: 38px; padding: 9px 8px; overflow-wrap: anywhere; text-align: start; }
.form-outline__link span { flex: none; color: var(--ui-text-muted); font-variant-numeric: tabular-nums; }
.form-outline__link:hover { background: var(--ui-subtle); }
.form-outline__link[aria-current] { background: var(--ui-accent-soft); color: var(--ui-accent); font-weight: 750; }
.form-outline__remove { flex: 0 0 36px; min-height: 36px; color: var(--ui-text-muted); font-size: 18px; }
.form-outline__remove:hover { background: var(--ui-danger-soft); color: var(--ui-danger); }
.form-outline__empty { margin: 0; padding: 4px 8px 8px; color: var(--ui-text-muted); font-size: 14px; }
.form-outline__share { color: var(--ui-accent); font-weight: 700; }
.block-editor, .consent-editor, .share-link { scroll-margin-top: var(--form-jump-offset); }

@media (min-width: 1024px) {
  .workspace { grid-template-areas: "outline intro" "outline canvas"; grid-template-columns: 220px minmax(0, 1fr); column-gap: 24px; width: min(1050px, calc(100% - 64px)); }
  .form-outline { position: sticky; top: var(--form-jump-offset); }
  .form-outline__panel { max-height: calc(100dvh - var(--form-jump-offset) - 16px); overflow-y: auto; }
}
.utility-panel { display: grid; gap: 14px; padding: 20px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.utility-panel strong { color: var(--ui-text); font-size: 15px; }
.utility-panel p { margin: 0; color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.utility-panel > button { justify-self: start; min-height: 36px; padding: 0 14px; border: 0; border-radius: var(--ui-radius); background: var(--ui-accent); color: #fff; }
.settings-row { display: grid; gap: 6px; color: var(--ui-text-muted); font-size: 14px; }
.settings-row input, .settings-row textarea { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); outline: none; resize: vertical; }
.settings-row input:focus, .settings-row textarea:focus { border-color: var(--ui-accent); }

.connection-error { margin: 0; padding: 12px 16px; border: 1px solid var(--ui-danger-border); border-radius: var(--ui-radius); background: var(--ui-danger-soft); color: var(--ui-danger); font-size: 14px; }
.sync-message { margin: 0; padding: 12px 16px; border: 1px solid var(--ui-accent-border); border-radius: var(--ui-radius); background: var(--ui-canvas); color: var(--ui-accent); font-size: 14px; font-weight: 650; }
.validation-reminder { padding: 18px 20px; border: 1px solid #e2b45e; border-radius: var(--ui-radius); background: var(--ui-warning-soft); color: var(--ui-warning); }
.validation-reminder strong { font-size: 14px; }
.validation-reminder ul { display: grid; gap: 5px; margin: 8px 0 0; padding-left: 20px; font-size: 14px; line-height: 1.5; }
.share-link { display: flex; flex-wrap: wrap; align-items: center; gap: 18px; padding: 16px 18px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.share-link:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.share-link__qr { flex: none; background: #fff; }
.share-link__details { display: grid; flex: 1 1 200px; min-width: 0; gap: 8px; }
.share-link strong { color: var(--ui-text); font-size: 14px; }
.share-link__url { overflow-wrap: anywhere; color: var(--ui-accent); font-size: 14px; }
.share-link__details p { margin: 0; color: var(--ui-danger); font-size: 14px; }
.share-link__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.share-link__actions button, .share-link__actions a { display: inline-flex; align-items: center; min-height: 38px; padding: 0 13px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); color: var(--ui-text); font-size: 14px; font-weight: 650; text-decoration: none; }
.share-link__actions :is(button, a):hover { background: var(--ui-subtle); }
.block-editor { display: grid; gap: 14px; padding: 14px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-subtle); transition: border-color 150ms ease; }
.block-editor--active { border-color: var(--ui-accent-border); }
.block-editor__header { display: flex; align-items: start; justify-content: space-between; gap: 20px; padding: 16px 18px; }
.block-editor__header > div { display: grid; min-width: 0; flex: 1; gap: 7px; }
.block-editor__header span { color: var(--ui-accent); font-size: 14px; font-weight: 750; letter-spacing: .12em; }
.block-editor__header input, .block-editor__header textarea { width: 100%; resize: none; border: 0; border-bottom: 1px solid transparent; outline: 0; background: transparent; color: var(--ui-text); }
.block-editor__header input { font-size: 18px; font-weight: 700; }
.block-editor__header textarea { color: var(--ui-text-muted); font-size: 14px; }
.block-editor__header input:focus, .block-editor__header textarea:focus { border-bottom-color: var(--ui-accent); }
.block-editor__header > button { border: 0; background: transparent; color: var(--ui-danger); font-size: 14px; }
.block-editor__header > button:disabled { opacity: .35; }
.respondent-block-reminder { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 20px 22px; border: 1px dashed var(--ui-accent-border); border-radius: var(--ui-radius); background: var(--ui-canvas); }
.respondent-block-reminder div { display: grid; gap: 6px; }
.respondent-block-reminder strong { color: var(--ui-accent); font-size: 14px; }
.respondent-block-reminder p { margin: 0; color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.respondent-block-reminder button { flex: 0 0 auto; min-height: 40px; border: 0; border-radius: var(--ui-radius); padding: 0 15px; background: var(--ui-accent); color: #fff; font-size: 14px; font-weight: 700; }
.system-email-field { display: grid; grid-template-columns: 1fr minmax(180px, .7fr); align-items: center; gap: 22px; padding: 20px 22px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.system-email-field > div:first-child { display: grid; gap: 5px; }
.system-email-field span { color: var(--ui-accent); font-size: 14px; font-weight: 750; letter-spacing: .1em; }
.system-email-field strong { color: var(--ui-text); font-size: 14px; }
.system-email-field strong b { color: var(--ui-danger); }
.system-email-field small { color: var(--ui-text-muted); font-size: 14px; line-height: 1.5; }
.system-email-field__preview { padding: 10px 2px; border-bottom: 1px solid var(--ui-border); color: var(--ui-text-muted); font-size: 14px; }
.empty-questions { display: grid; justify-items: center; gap: 8px; padding: 22px 16px; border: 1px dashed var(--ui-accent-border); border-radius: var(--ui-radius); background: var(--ui-canvas); color: var(--ui-text-muted); text-align: center; }
.empty-questions p { margin: 0; color: var(--ui-text-muted); font-size: 14px; }
.empty-questions button { min-height: 40px; margin-top: 8px; padding: 0 18px; border: 0; border-radius: var(--ui-radius); background: var(--ui-accent); color: #fff; font-weight: 650; }
.block-add-question { justify-self: center; border: 0; padding: 4px 0; border-bottom: 1px solid var(--ui-accent-border); background: transparent; color: var(--ui-accent); font-size: 14px; }
.add-block { min-height: 54px; border: 1px dashed var(--ui-accent-border); border-radius: var(--ui-radius); background: var(--ui-canvas); color: var(--ui-accent); font-size: 14px; font-weight: 700; }
.form-heading,
.question-card { position: relative; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }

.form-heading { overflow: hidden; padding: 34px 36px 28px; }
.form-heading__accent { position: absolute; inset: 0 0 auto; height: 3px; background: var(--ui-accent); }
.form-heading label { display: block; }
.form-heading textarea { width: 100%; resize: none; border: 0; outline: 0; color: inherit; }
.form-heading__title { padding: 0 0 12px; border-bottom: 1px solid var(--ui-border) !important; font-size: var(--ui-page-title) !important; font-weight: 800 !important; line-height: 1.25; }
.form-heading__title:focus { border-color: var(--ui-accent) !important; }
.form-heading__description { margin-top: 17px; color: var(--ui-text-muted) !important; font-size: 16px !important; line-height: 1.7; }

.consent-editor { overflow: hidden; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.consent-editor__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 22px; padding: 24px 26px; background: var(--ui-panel); }
.consent-editor__header > div { display: grid; gap: 6px; }
.consent-editor__header h2 { margin: 0; color: var(--ui-text); font-size: 18px; }
.consent-editor__header p { margin: 0; color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.consent-editor__header button { flex: 0 0 auto; min-height: 36px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 0 13px; background: var(--ui-panel); color: var(--ui-accent); font-size: 14px; font-weight: 650; }
.consent-editor__body { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); min-width: 0; gap: 20px; margin: 0; padding: 26px; border: 0; border-top: 1px solid var(--ui-divider); }
.consent-field { display: grid; min-width: 0; gap: 8px; }
.consent-field--wide { grid-column: 1 / -1; }
.consent-field > span { color: var(--ui-text-muted); font-size: 14px; font-weight: 650; }
.consent-field b { color: var(--ui-danger); }
.consent-field input, .consent-field textarea { box-sizing: border-box; width: 100%; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); padding: 11px 12px; outline: 0; background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; line-height: 1.65; }
.consent-field textarea { resize: vertical; }
.consent-field input:focus, .consent-field textarea:focus { border-color: var(--ui-accent); box-shadow: 0 0 0 3px var(--ui-accent-soft); }
.consent-options { display: grid; gap: 10px; }
.consent-options > label { display: grid; grid-template-columns: 20px 1fr; align-items: start; gap: 11px; padding: 14px 16px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-canvas); }
.consent-options input { margin-top: 3px; accent-color: var(--ui-accent); }
.consent-options span { display: grid; gap: 4px; }
.consent-options strong { color: var(--ui-text); font-size: 14px; }
.consent-options small { color: var(--ui-text-muted); font-size: 14px; line-height: 1.55; }

.question-card { padding: 31px 30px 0; transition: box-shadow 160ms ease, border-color 160ms ease; }
.question-card--active { border-color: var(--ui-accent-border); }
.question-card--dragging { opacity: .48; }
.question-card--drag-over { border-color: var(--ui-accent); box-shadow: 0 0 0 2px var(--ui-accent-soft); }
.question-card--active::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 3px; border-radius: var(--ui-radius) 0 0 var(--ui-radius); background: var(--ui-accent); }
.drag-handle { position: absolute; top: 3px; left: 50%; width: 34px; height: 22px; transform: translateX(-50%) rotate(90deg); border: 0; background: transparent; color: var(--ui-border); font-size: 18px; line-height: 1; cursor: grab; }
.drag-handle:active { cursor: grabbing; }
.question-card__top { display: grid; grid-template-columns: minmax(0, 1fr) 180px; align-items: start; gap: 22px; }
.question-title-wrap { display: flex; align-items: baseline; border-bottom: 1px solid transparent; }
.question-card--active .question-title-wrap { border-bottom-color: var(--ui-border); }
.question-number { flex: 0 0 auto; margin-right: 8px; color: var(--ui-text); font-size: 14px; font-weight: 650; }
.question-title { min-width: 0; width: 100%; padding: 4px 0 12px; border: 0; outline: 0; color: var(--ui-text); background: transparent; font-size: 16px; font-weight: 650; }
.required-mark { color: var(--ui-danger); font-size: 14px; }

.heading-editor { display: grid; gap: 24px; padding: 5px 2px 28px; }
.heading-editor input, .heading-editor textarea { box-sizing: border-box; width: 100%; resize: vertical; border: 0; border-bottom: 1px solid transparent; outline: 0; background: transparent; color: var(--ui-text); }
.heading-editor__title { padding: 5px 0 9px; font-size: 16px; font-weight: 650; line-height: 1.45; }
.heading-editor__description { min-height: 70px; padding: 5px 0 9px; font: inherit; font-size: 14px; line-height: 1.75; }
.question-card--active .heading-editor input, .question-card--active .heading-editor textarea { border-bottom-color: var(--ui-border); }
.heading-editor input:focus, .heading-editor textarea:focus { border-bottom-color: var(--ui-accent) !important; }

.type-select { position: relative; display: flex; align-items: center; height: 42px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); color: var(--ui-text); }
.type-select:focus-within { outline: 2px solid var(--ui-accent); outline-offset: 1px; }
.type-select__icon { width: 40px; color: var(--ui-text-muted); text-align: center; font-size: 16px; }
.type-select select { width: 100%; height: 100%; appearance: none; border: 0; outline: 0; background: transparent; color: inherit; font-size: 14px; cursor: pointer; }
.type-select svg { width: 16px; height: 16px; margin-right: 12px; pointer-events: none; }
.answer-area { min-height: 78px; padding: 27px 0 25px 26px; }
.text-preview { width: 100%; padding: 0 0 22px; border-bottom: 1px dotted var(--ui-border); color: var(--ui-text-muted); font-size: 14px; }
.text-preview--short { width: 58%; }
.scale-editor { display: grid; max-width: 520px; padding: 16px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-canvas); }
.scale-editor__range, .scale-editor__bounds { display: flex; align-items: center; gap: 8px; }
.scale-editor__range { flex-wrap: wrap; justify-content: space-between; padding-bottom: 14px; border-bottom: 1px solid var(--ui-divider); }
.scale-editor__bounds { color: var(--ui-text-muted); font-size: 14px; }
.scale-editor__caption { color: var(--ui-text); font-size: 14px; font-weight: 650; }
.scale-editor__caption small { margin-inline-start: 4px; color: var(--ui-text-muted); font-weight: 400; }
.scale-editor__labels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
.scale-editor__label { display: grid; min-width: 0; gap: 6px; }
.scale-editor__range select, .scale-editor__field { min-height: 44px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); color: var(--ui-text); }
.scale-editor__range select { min-width: 60px; padding: 0 9px; font-variant-numeric: tabular-nums; }
.scale-editor__field { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; padding: 0 8px; }
.scale-editor__score { display: grid; min-width: 28px; min-height: 28px; place-items: center; border-radius: var(--ui-radius); background: var(--ui-accent-soft); color: var(--ui-accent); font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.scale-editor__field input { width: 100%; min-width: 0; padding: 10px 0; border: 0; background: transparent; color: inherit; }
.scale-editor__field input::placeholder { color: var(--ui-text-muted); }
.scale-editor__field input:focus { outline: 0; }
.scale-editor__range select:focus, .scale-editor__field:focus-within { border-color: var(--ui-accent); outline: 2px solid var(--ui-accent-soft); }
.date-preview { display: flex; width: 160px; justify-content: space-between; padding: 0 0 8px; border-bottom: 1px solid var(--ui-border); color: var(--ui-text-muted); font-size: 14px; }
.date-preview svg { width: 17px; height: 17px; }
.option-row { display: flex; align-items: center; min-height: 38px; gap: 11px; }
.option-row input { min-width: 0; flex: 1; padding: 7px 2px; border: 0; border-bottom: 1px solid transparent; outline: 0; color: var(--ui-text-muted); font-size: 14px; }
.option-row input:focus { border-bottom-color: var(--ui-accent); }
.option-circle { display: grid; flex: 0 0 17px; width: 17px; height: 17px; place-items: center; border: 1.5px solid var(--ui-border); border-radius: 50%; color: var(--ui-text-muted); font-size: 14px; }
.option-box { flex: 0 0 17px; width: 17px; height: 17px; border: 1.5px solid var(--ui-border); border-radius: 3px; }
.remove-option { opacity: 0; border: 0; background: transparent; color: var(--ui-text-muted); font-size: 18px; }
.option-row:hover .remove-option { opacity: 1; }
.add-option { margin: 9px 0 0 26px; border: 0; border-bottom: 1px solid var(--ui-accent-border); padding: 3px 0; background: transparent; color: var(--ui-accent); font-size: 14px; }

.question-card__footer { display: flex; align-items: center; justify-content: flex-end; min-height: 60px; border-top: 1px solid var(--ui-divider); gap: 4px; }
.footer-icon { display: grid; width: 38px; height: 38px; place-items: center; border: 0; border-radius: var(--ui-radius); background: transparent; color: var(--ui-text-muted); font-size: 14px; }
.footer-icon:hover { background: var(--ui-subtle); }
.footer-icon:disabled { opacity: .3; }
.footer-icon svg { width: 19px; height: 19px; }
.footer-divider { width: 1px; height: 28px; margin: 0 9px; background: var(--ui-border); }
.required-toggle { display: flex; align-items: center; gap: 10px; margin-right: 8px; color: var(--ui-text-muted); font-size: 14px; cursor: pointer; }
.required-toggle input { position: absolute; opacity: 0; pointer-events: none; }
.required-toggle span { position: relative; width: 35px; height: 20px; border-radius: var(--ui-radius-pill); background: var(--ui-border); transition: background 150ms ease; }
.required-toggle span::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--ui-panel); box-shadow: 0 1px 3px rgba(0,0,0,.18); transition: transform 150ms ease; }
.required-toggle input:checked + span { background: var(--ui-accent); }
.required-toggle input:checked + span::after { transform: translateX(15px); }

.mobile-add { display: none; }
.canvas-footer { margin: 12px 0 0; color: var(--ui-text-muted); font-size: 14px; text-align: center; }
.toast { position: fixed; z-index: 50; right: 28px; bottom: 28px; padding: 15px 20px; border-radius: var(--ui-radius); background: var(--ui-action); box-shadow: 0 8px 30px #0003; color: #fff; font-size: 14px; }
.toast-enter-active, .toast-leave-active { transition: opacity .2s ease, transform .2s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(8px); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }

@media (max-width: 840px) {
  .topbar { padding: 0 14px; }
  .workspace { width: min(700px, calc(100% - 28px)); padding-right: 0; }
  .mobile-add { display: block; width: 100%; height: 48px; border: 1px dashed var(--ui-accent-border); border-radius: var(--ui-radius); background: var(--ui-canvas); color: var(--ui-accent); font-size: 14px; font-weight: 650; }
}

@media (max-width: 600px) {
  .topbar { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; padding: 8px 12px; }
  .topbar__left, .topbar__actions, .document-meta { min-width: 0; }
  .topbar__left { gap: 8px; }
  .topbar__actions { flex-wrap: wrap; gap: 6px; }
  .document-meta { flex: 1; margin: 0; }
  .document-meta__title { width: 100%; font-size: 16px; }
  .icon-button--back, .topbar__actions .avatar-button { width: 44px; height: 44px; flex: none; }
  .topbar__actions .avatar-button { margin-left: auto; }
  .topbar__actions .publish-button, .topbar__actions .worksheet-export-btn { min-height: 44px; margin: 0; padding: 0 10px; }
  .workspace { padding-top: 18px; --form-jump-offset: 164px; }
  .form-outline__list { max-height: 240px; overflow-y: auto; }
  .form-outline__link, .form-outline__remove, .consent-editor__header button { min-height: 44px; }
  .form-heading { padding: 28px 22px 22px; }
  .consent-editor__header { align-items: stretch; flex-direction: column; }
  .consent-editor__header button { align-self: flex-start; }
  .consent-editor__body { grid-template-columns: 1fr; padding: 22px; }
  .consent-field--wide { grid-column: auto; }
  .question-card { padding: 29px 20px 0; }
  .question-card__top { grid-template-columns: 1fr; gap: 14px; }
  .question-card__footer { flex-wrap: wrap; }
  .type-select { width: 100%; }
  .answer-area { padding-left: 2px; }
  .scale-editor { padding: 12px; }
  .scale-editor__labels { grid-template-columns: minmax(0, 1fr); }
  .scale-editor__field input { font-size: 16px; }
  .text-preview--short { width: 80%; }
  .respondent-block-reminder { align-items: stretch; flex-direction: column; }
  .system-email-field { grid-template-columns: 1fr; }
  .share-link__actions button, .share-link__actions a { min-height: 44px; }
}

@media (hover: none) {
  .remove-option { opacity: 1; transform: none; }
}

@media (max-width: 720px) and (max-height: 520px) {
  .builder-toolbar { position: static; }
  .workspace { --form-jump-offset: 16px; }
}

.question-type-backdrop { position: fixed; z-index: 80; inset: 0; display: grid; place-items: center; padding: 20px; background: var(--ui-overlay); backdrop-filter: blur(2px); }
.question-type-menu { width: min(320px, 100%); padding: 14px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); box-shadow: 0 18px 50px #0003; }
.question-type-menu strong { display: block; padding: 7px 9px 9px; color: var(--ui-accent); font-size: 14px; }
.question-type-menu button { display: flex !important; align-items: center; justify-content: flex-start !important; gap: 10px; width: 100% !important; height: 38px !important; padding: 0 10px !important; border: 0 !important; border-radius: var(--ui-radius) !important; background: transparent !important; color: var(--ui-text) !important; font-size: 14px !important; }
.question-type-menu button:hover { background: var(--ui-subtle) !important; }
.question-type-menu button span { width: 20px; color: var(--ui-accent); text-align: center; }
.question-type-menu .question-type-menu__cancel { justify-content: center !important; margin-top: 6px; border-top: 1px solid var(--ui-divider) !important; border-radius: 0 !important; color: var(--ui-text-muted) !important; }
.publish-dialog-backdrop { position: fixed; z-index: 90; inset: 0; display: grid; place-items: center; padding: 20px; background: var(--ui-overlay); backdrop-filter: blur(3px); }
.publish-dialog { width: min(520px, 100%); max-height: calc(100dvh - 40px); overflow-y: auto; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); box-shadow: 0 16px 40px #0002; }
.publish-dialog header { padding: 28px 30px 20px; }
.publish-dialog header p { margin: 0 0 8px; color: var(--ui-accent); font-size: 14px; font-weight: 750; letter-spacing: .14em; }
.publish-dialog h2 { margin: 0 0 10px; color: var(--ui-text); font-size: 18px; line-height: 1.45; }
.publish-dialog header > span { color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.publish-options { display: grid; gap: 10px; padding: 0 30px 28px; }
.publish-options label { display: grid; grid-template-columns: 20px 1fr; align-items: start; gap: 12px; padding: 16px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); cursor: pointer; }
.publish-options label:hover, .publish-options .publish-option--selected { border-color: var(--ui-accent-border); background: var(--ui-canvas); box-shadow: 0 0 0 2px var(--ui-accent-soft); }
.publish-options input { margin-top: 3px; accent-color: var(--ui-accent); }
.publish-options span { display: grid; gap: 5px; }
.publish-options strong { color: var(--ui-text); font-size: 14px; }
.publish-options small { color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.publish-dialog footer { display: flex; justify-content: flex-end; gap: 10px; padding: 18px 30px; border-top: 1px solid var(--ui-divider); background: var(--ui-canvas); }
.publish-dialog footer button { min-height: 40px; padding: 0 17px; border-radius: var(--ui-radius); font-size: 14px; font-weight: 650; }
.publish-dialog__cancel { border: 1px solid var(--ui-border); background: var(--ui-panel); color: var(--ui-text); }
.publish-dialog__confirm { border: 0; background: var(--ui-action); color: #fff; }
.publish-dialog footer button:disabled { cursor: wait; opacity: .55; }
.sync-outcomes-button {
  display: grid;
  width: 44px;
  min-height: 44px;
  place-items: center;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 0;
  background: var(--ui-panel);
  color: var(--ui-text);
  cursor: pointer;
}
.sync-outcomes-button:hover:not(:disabled) { background: var(--ui-subtle); }
.sync-outcomes-button:disabled { cursor: wait; opacity: .55; }
.sync-outcomes-button svg { width: 21px; height: 21px; }
.sync-outcomes-button--loading svg { animation: sync-rotate .8s linear infinite; }
@keyframes sync-rotate { to { transform: rotate(360deg); } }
.worksheet-export-btn {
  min-height: 42px;
  border: 1px solid #ffffff55;
  background: transparent;
  color: #fff;
  border-radius: var(--ui-radius);
  padding: 0 14px;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}

.worksheet-export-btn:hover { background: #ffffff20; }
</style>
