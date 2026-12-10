<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { useAuth } from "@/modules/auth/composables/useAuth";
import { getForm, getFormSubmissions } from "@/modules/forms/api/forms.api";
import type {
  FormResponse,
  FormSubmission,
  PageResponse,
  QuestionResponse,
  SubmittedAnswer
} from "@/modules/forms/types/form.types";
import { getProject } from "@/modules/workspace/api/workspace.api";
import { HttpError } from "@/shared/api/http";

const route = useRoute();
const router = useRouter();
const { logout } = useAuth();
const projectId = computed(() => String(route.params.projectId ?? ""));
const formId = computed(() => String(route.params.formId ?? ""));
const projectPath = computed(() => ({ name: "project-edit", params: { projectId: projectId.value }, query: { tab: "forms" } }));
const formEditPath = computed(() => ({
  name: "form-builder-edit",
  params: { projectId: projectId.value, formId: formId.value }
}));

const form = ref<FormResponse | null>(null);
const submissions = ref<FormSubmission[]>([]);
const canViewEmails = ref(false);
const emailSearch = ref("");
const selectedId = ref<string | null>(null);
const viewMode = ref<"summary" | "individual">("summary");
const loading = ref(true);
const error = ref("");

const filteredSubmissions = computed(() => {
  const keyword = emailSearch.value.trim().toLowerCase();
  return keyword
    ? submissions.value.filter((item) => item.respondent_email?.toLowerCase().includes(keyword))
    : submissions.value;
});
const selectedSubmission = computed(() => filteredSubmissions.value.find((item) =>
  item.response_id === selectedId.value
) ?? filteredSubmissions.value[0] ?? null);
const questions = computed(() => form.value?.pages.flatMap((page) => page.questions) ?? []);
const questionById = computed(() => new Map(questions.value.map((question) => [question.question_id, question])));
const selectedAnswerByQuestion = computed(() => new Map(
  (selectedSubmission.value?.answers ?? []).map((answer) => [answer.question_id, answer])
));
const blockAnswers = computed(() => (form.value?.pages ?? []).map((page) => ({
  ...page,
  questions: page.questions.filter((question) => question.question_type !== "DS").map((question) => ({
    question,
    answer: selectedAnswerByQuestion.value.get(question.question_id) ?? null
  }))
})).filter((block) => block.questions.length));

const formatDate = (value: string | null): string => value
  ? new Intl.DateTimeFormat("zh-TW", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Taipei"
  }).format(new Date(value))
  : "尚未提交";

const answerText = (answer: SubmittedAnswer): string => {
  if (answer.option_ids.length > 0) {
    const question: QuestionResponse | undefined = questionById.value.get(answer.question_id);
    return answer.option_ids.map((optionId) =>
      question?.options.find((option) => option.option_id === optionId)?.label
      ?? `已刪除的選項（${optionId}）`
    ).join("、");
  }
  if (answer.number_value !== null) return String(answer.number_value);
  if (answer.date_value) return answer.date_value;
  return answer.content?.trim() || "未作答";
};

const answersForQuestion = (questionId: string): SubmittedAnswer[] =>
  submissions.value.flatMap((submission) => {
    const answer = submission.answers.find((item) => item.question_id === questionId);
    return answer ? [answer] : [];
  });

// 依選項順序固定配色，並維持相鄰區段的色相差異。
const pieColors = [
  "#4c6958", "#b9673e", "#597984", "#a18b47", "#704a3e", "#86a278",
  "#9e5963", "#42595b", "#d1966b", "#7a7257", "#63948d"
];

type ChoiceStat = { id: string; label: string; count: number; percent: number; color: string };
type ScaleStat = { value: number; count: number; percent: number; color: string };

// 同時相容後端以 option_id、選項文字或 JSON 字串儲存答案的情況。
// 無法對應的值不會被硬塞進某個選項。
const selectedOptionIds = (question: QuestionResponse, answer: SubmittedAnswer): string[] => {
  const options = question.options ?? [];
  const resolve = (raw: unknown): string | null => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      return resolve(obj.option_id ?? obj.id ?? obj.value ?? obj.label);
    }
    const value = String(raw).trim();
    const match = options.find((option) =>
      option.option_id === value || option.value === value || option.label.trim() === value
    );
    return match?.option_id ?? null;
  };
  const rawIds: unknown[] = Array.isArray(answer.option_ids) ? answer.option_ids : [];
  const matched = rawIds.map(resolve).filter((id): id is string => id !== null);
  if (matched.length > 0) return [...new Set(matched)];

  const content = answer.content?.trim();
  if (!content) return [];
  let values: unknown[] = [content];
  try {
    const parsed: unknown = JSON.parse(content);
    if (Array.isArray(parsed)) values = parsed;
    else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const candidate = obj.option_ids ?? obj.options ?? obj.value ?? obj.label ?? obj.answer;
      values = Array.isArray(candidate) ? candidate : [candidate];
    } else values = [parsed];
  } catch {
    // 純文字也可能直接是選項名稱。
  }
  return [...new Set(values.map(resolve).filter((id): id is string => id !== null))];
};

const optionStats = (question: QuestionResponse): ChoiceStat[] => {
  const answers = answersForQuestion(question.question_id);
  const selections = answers.map((answer) => selectedOptionIds(question, answer));
  const counts = (question.options ?? []).map((option) =>
    selections.filter((ids) => ids.includes(option.option_id)).length
  );
  // 單選題用有效填答人數作分母；複選題用總勾選次數，讓圓餅圖合計 100%。
  const total = question.is_multiple
    ? counts.reduce((sum, count) => sum + count, 0)
    : selections.filter((ids) => ids.length > 0).length;
  return (question.options ?? []).map((option, index) => ({
    id: option.option_id,
    label: option.label,
    count: counts[index],
    percent: total > 0 ? Math.round((counts[index] / total) * 100) : 0,
    color: pieColors[index % pieColors.length]
  }));
};

const unmatchedChoiceAnswers = (question: QuestionResponse): number =>
  answersForQuestion(question.question_id)
    .filter((answer) => selectedOptionIds(question, answer).length === 0).length;

const chartBackground = (stats: Array<{ count: number; color: string }>): string => {
  const total = stats.reduce((sum, stat) => sum + stat.count, 0);
  if (total === 0) return "var(--ui-subtle)";
  let cumulative = 0;
  const slices = stats.filter((stat) => stat.count > 0).map((stat) => {
    const start = cumulative;
    cumulative += (stat.count / total) * 100;
    return `${stat.color} ${start}% ${cumulative}%`;
  });
  return `conic-gradient(${slices.join(", ")})`;
};

const pieBackground = (question: QuestionResponse): string => chartBackground(optionStats(question));

const scaleStats = (question: QuestionResponse): ScaleStat[] => {
  const values = answersForQuestion(question.question_id)
    .map((answer) => answer.number_value)
    .filter((value): value is number => value !== null);
  const begin = question.scale_begin ?? 1;
  const end = question.scale_end ?? 5;
  return Array.from({ length: end - begin + 1 }, (_, index) => {
    const value = begin + index;
    const count = values.filter((answer) => answer === value).length;
    return {
      value,
      count,
      percent: values.length ? Math.round((count / values.length) * 100) : 0,
      color: pieColors[index % pieColors.length]
    };
  });
};

const scalePieBackground = (question: QuestionResponse): string => chartBackground(scaleStats(question));

const scaleAverage = (question: QuestionResponse): string => {
  const values = answersForQuestion(question.question_id)
    .map((answer) => answer.number_value)
    .filter((value): value is number => value !== null);
  if (!values.length) return "—";
  return (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1);
};

const assessmentAnswers = computed(() => {
  const scores = new Map<string, number[]>();
  for (const submission of submissions.value) {
    if (submission.status !== "submitted" || submission.is_duplicate_legacy) continue;
    for (const answer of submission.answers) {
      if (answer.number_value === null) continue;
      const values = scores.get(answer.question_id) ?? [];
      values.push(answer.number_value);
      scores.set(answer.question_id, values);
    }
  }
  return scores;
});

const outcomeAssessment = (page: PageResponse): {
  status: "eligible" | "below" | "insufficient";
  passingCount: number;
} => {
  let passingCount = 0;
  let hasAnswers = false;
  for (const question of page.questions) {
    const { scale_begin: begin, scale_end: end } = question;
    if (question.question_type !== "SC" || question.is_temp || begin == null || end == null || end <= begin) continue;
    const scores = (assessmentAnswers.value.get(question.question_id) ?? [])
      .filter((value) => value >= begin && value <= end);
    if (!scores.length) continue;
    hasAnswers = true;
    const sum = scores.reduce((total, value) => total + value, 0);
    if (2 * sum >= (begin + end) * scores.length) passingCount += 1;
  }
  return {
    status: passingCount > 0 ? "eligible" : hasAnswers ? "below" : "insufficient",
    passingCount
  };
};
const summaryPages = computed(() => (form.value?.pages ?? []).map((page) => ({
  ...page,
  assessment: !page.is_respondent_info && page.project_outcome_id ? outcomeAssessment(page) : null
})));

const load = async (currentProjectId: string, currentFormId: string, signal: AbortSignal): Promise<void> => {
  loading.value = true;
  error.value = "";
  form.value = null;
  submissions.value = [];
  canViewEmails.value = false;
  emailSearch.value = "";
  selectedId.value = null;
  viewMode.value = "summary";
  try {
    const project = await getProject(currentProjectId);
    if (signal.aborted) return;
    if (!project.forms.some((form) => form.form_id === currentFormId)) {
      throw new Error("這份表單沒有連結到目前專案");
    }
    const loadedForm = await getForm(currentFormId);
    if (signal.aborted) return;
    if (loadedForm.status !== "published") {
      await router.replace(projectPath.value);
      return;
    }
    const loadedSubmissions = await getFormSubmissions(currentFormId);
    if (signal.aborted) return;
    form.value = loadedForm;
    submissions.value = loadedSubmissions;
    canViewEmails.value = project.is_member === true;
  } catch (caught) {
    if (signal.aborted) return;
    if (caught instanceof HttpError && caught.status === 401) {
      logout();
      await router.replace({ name: "login", query: { redirect: route.fullPath } });
      return;
    }
    error.value = caught instanceof Error ? caught.message : "無法載入回覆資料";
  } finally {
    if (!signal.aborted) loading.value = false;
  }
};

watch([projectId, formId], ([currentProjectId, currentFormId], _, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  void load(currentProjectId, currentFormId, controller.signal);
}, { immediate: true });
</script>

<template>
  <div class="responses-shell">
    <header class="responses-topbar form-topbar">
      <RouterLink class="back-link" :to="projectPath">← 返回專案</RouterLink>
      <strong>{{ form?.title || "表單回覆" }}</strong>
    </header>

    <nav class="form-tabs" aria-label="表單功能">
      <RouterLink class="form-tabs__item" :to="formEditPath">問題</RouterLink>
      <span class="form-tabs__item" aria-current="page">回覆</span>
    </nav>

    <main class="responses-main">
      <p v-if="loading" class="state-card">正在載入回覆…</p>
      <p v-else-if="error" class="state-card state-card--error" role="alert">{{ error }}</p>
      <template v-else>
        <div class="page-heading">
          <div>
            <h1>表單回覆</h1>
            <p>共 {{ submissions.length }} 筆回覆</p>
          </div>
          <div v-if="submissions.length && canViewEmails" class="view-switch" role="group" aria-label="回覆檢視模式">
            <button type="button" :aria-pressed="viewMode === 'summary'" @click="viewMode = 'summary'">區塊統計</button>
            <button type="button" :aria-pressed="viewMode === 'individual'" @click="viewMode = 'individual'">依信箱查看</button>
          </div>
        </div>

        <section v-if="submissions.length === 0" class="state-card empty-state">
          <span aria-hidden="true">✉</span>
          <h2>尚未收到回覆</h2>
          <p>分享已發布的表單連結後，填答紀錄會出現在這裡。</p>
        </section>

        <template v-else>
          <div v-if="viewMode === 'summary'" class="block-summary-list">
            <section v-for="page in summaryPages" :key="page.page_id" class="block-summary">
              <header>
                <div class="outcome-heading">
                  <div>
                    <p class="eyebrow">{{ page.is_respondent_info ? '基本資料區段' : '成果區塊' }}</p>
                    <h2>{{ page.title || "未命名區塊" }}</h2>
                  </div>
                  <span
                    v-if="page.assessment"
                    class="assessment-badge"
                    :class="`assessment-badge--${page.assessment.status}`"
                  >
                    {{ page.assessment.status === 'eligible'
                      ? `${page.assessment.passingCount} 題達標`
                      : page.assessment.status === 'below'
                        ? '尚無題目達到量表中點'
                        : '尚無量表資料' }}
                  </span>
                </div>
                <p v-if="page.content">{{ page.content }}</p>
                <small v-if="page.assessment" class="assessment-note">本表單逐題比較平均分數。只要一題的平均分數達到該題的量表中點，這個成果就達標。</small>
              </header>

              <article
                v-for="question in page.questions.filter((item) => item.question_type !== 'DS')"
                :key="question.question_id"
                class="question-summary"
              >
                <div class="question-summary__heading">
                  <h3>{{ question.title || "未命名問題" }}</h3>
                  <span>{{ answersForQuestion(question.question_id).length }} 筆回答</span>
                </div>


                <div v-if="question.question_type === 'CQ'" class="choice-summary">
                  <div
                    class="pie-chart"
                    :style="{ background: pieBackground(question) }"
                    aria-label="選擇題圓餅圖"
                  ></div>

                  <div class="pie-legend">
                    <div v-for="stat in optionStats(question)" :key="stat.id" class="pie-legend__row">
                      <i :style="{ background: stat.color }"></i>
                      <span>{{ stat.label }}</span>
                      <b>{{ stat.count }} 人（{{ stat.percent }}%）</b>
                    </div>
                    <p v-if="optionStats(question).every((stat) => stat.count === 0)" class="choice-note">尚無可統計的選項答案</p>
                    <p v-if="unmatchedChoiceAnswers(question) > 0" class="choice-note">
                      有 {{ unmatchedChoiceAnswers(question) }} 筆答案未能對應目前選項，請檢查回覆資料與選項設定。
                    </p>
                    <p v-if="question.is_multiple" class="choice-note">複選題百分比以總勾選次數計算。</p>
                  </div>
                </div>

                <div v-else-if="question.question_type === 'SC'" class="scale-summary">
                  <p>平均分數 <b>{{ scaleAverage(question) }}</b></p>
                  <div class="choice-summary">
                    <div
                      class="pie-chart"
                      :style="{ background: scalePieBackground(question) }"
                      aria-label="量表題圓餅圖"
                    ></div>
                    <div class="pie-legend">
                      <div v-for="stat in scaleStats(question)" :key="stat.value" class="pie-legend__row">
                        <i :style="{ background: stat.color }"></i>
                        <span>{{ stat.value }} 分</span>
                        <b>{{ stat.count }} 人（{{ stat.percent }}%）</b>
                      </div>
                      <p v-if="scaleStats(question).every((stat) => stat.count === 0)" class="choice-note">
                        尚無可統計的量表答案
                      </p>
                    </div>
                  </div>
                </div>

                <ul v-else class="raw-answer-list">
                  <li v-for="answer in answersForQuestion(question.question_id)" :key="answer.answer_id">
                    {{ answerText(answer) }}
                  </li>
                  <li v-if="answersForQuestion(question.question_id).length === 0">尚未收到回答</li>
                </ul>
              </article>
            </section>
          </div>

          <div v-else-if="canViewEmails" class="responses-layout">
            <aside class="response-list" aria-label="填答信箱">
              <div class="response-list__header">
                <label for="response-email-search">填答信箱</label>
                <input
                  id="response-email-search"
                  v-model="emailSearch"
                  type="search"
                  placeholder="搜尋電子郵件"
                />
                <small role="status">{{ filteredSubmissions.length }} 筆回覆</small>
              </div>
              <div v-if="filteredSubmissions.length" class="response-list__entries">
                <button
                  v-for="submission in filteredSubmissions"
                  :key="submission.response_id"
                  type="button"
                  class="response-list__item"
                  :class="{ 'response-list__item--active': selectedSubmission?.response_id === submission.response_id }"
                  :aria-current="selectedSubmission?.response_id === submission.response_id ? 'true' : undefined"
                  @click="selectedId = submission.response_id"
                >
                  <strong>{{ submission.respondent_email || "匿名填答" }}</strong>
                  <small>{{ formatDate(submission.submitted_at) }}</small>
                </button>
              </div>
              <p v-else class="response-list__empty">找不到符合的信箱。</p>
            </aside>

            <article v-if="selectedSubmission" class="response-detail">
              <header class="response-detail__header">
                <div>
                  <p class="eyebrow">單筆回覆</p>
                  <h2>{{ selectedSubmission.respondent_email || "匿名填答" }}</h2>
                  <p>{{ formatDate(selectedSubmission.submitted_at) }}</p>
                </div>
                <span class="status-pill">{{ selectedSubmission.status === "submitted" ? "已提交" : "草稿" }}</span>
              </header>

              <div class="answer-blocks">
                <section v-for="block in blockAnswers" :key="block.page_id" class="answer-block">
                  <header>
                    <span>{{ block.is_respondent_info ? "基本資料區段" : "成果區塊" }}</span>
                    <h3>{{ block.title || "未命名區塊" }}</h3>
                  </header>
                  <dl class="answer-list">
                    <div v-for="item in block.questions" :key="item.question.question_id" class="answer-item">
                      <dt>{{ item.question.title || "未命名問題" }}</dt>
                      <dd>{{ item.answer ? answerText(item.answer) : "未作答" }}</dd>
                    </div>
                  </dl>
                </section>
              </div>
            </article>
          </div>
        </template>
      </template>
    </main>
  </div>
</template>

<style scoped>
.responses-shell { min-height: 100vh; color: var(--ui-text); }
.responses-topbar { display: flex; align-items: center; gap: 16px; padding: 8px 24px; }
.responses-topbar strong { overflow: hidden; font-size: 16px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.back-link { display: inline-flex; align-items: center; flex: none; min-height: 44px; color: var(--ui-on-dark-muted); font-size: 14px; font-weight: 650; text-decoration: none; }
.back-link:hover { color: #fff; text-decoration: underline; text-underline-offset: 3px; }
.responses-shell :is(button, a):focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -3px; }
.responses-topbar .back-link:focus-visible { outline-color: var(--ui-on-dark-focus); }
.responses-main { width: min(980px, calc(100% - 40px)); margin: 0 auto; padding: 36px 0 72px; }
.page-heading { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 14px 24px; margin-bottom: 18px; }
.eyebrow { margin: 0 0 8px; color: var(--ui-accent); font-size: 14px; font-weight: 750; letter-spacing: .06em; }
h1, h2, p { margin-top: 0; }
.page-heading h1 { margin-bottom: 6px; }
.page-heading p:last-child, .response-detail__header p:last-child { margin-bottom: 0; color: var(--ui-text-muted); font-size: 14px; }
.state-card, .response-list, .response-detail, .block-summary { border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.state-card { padding: 35px; text-align: center; }
.state-card--error { color: var(--ui-danger); }
.empty-state { padding: 70px 24px; }
.empty-state span { color: var(--ui-accent); font-size: 28px; }
.empty-state h2 { margin: 12px 0 8px; font-size: 18px; }
.empty-state p { margin-bottom: 0; color: var(--ui-text-muted); font-size: 14px; }
.view-switch { display: flex; width: fit-content; overflow: hidden; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.view-switch button { min-height: 40px; padding: 0 16px; border: 0; border-radius: 0; background: var(--ui-panel); color: var(--ui-text-muted); font: inherit; font-size: 14px; font-weight: 650; }
.view-switch button[aria-pressed="false"]:hover { background: var(--ui-subtle); }
.view-switch button[aria-pressed="true"] { background: var(--ui-action); color: #fff; }
.view-switch button[aria-pressed="true"]:focus-visible { outline-color: #fff; }
.block-summary-list { display: grid; gap: 20px; }
.block-summary { overflow: hidden; }
.block-summary > header { padding: 22px 28px; border-bottom: 1px solid var(--ui-divider); background: var(--ui-accent-soft); }
.block-summary > header h2 { margin-bottom: 6px; font-size: var(--ui-section-title); }
.block-summary > header p:last-child { margin-bottom: 0; color: var(--ui-text-muted); font-size: 14px; }
.outcome-heading { display: flex; align-items: start; justify-content: space-between; gap: 18px; }
.assessment-badge { flex: none; padding: 7px 10px; border-radius: var(--ui-radius-pill); background: var(--ui-subtle); color: var(--ui-text-muted); font-size: 14px; font-weight: 750; }
.assessment-badge--eligible { background: var(--ui-success-soft); color: var(--ui-success); }
.assessment-badge--below { background: var(--ui-warning-soft); color: var(--ui-warning); }
.assessment-note { display: block; margin-top: 10px; color: var(--ui-text-muted); font-size: 14px; line-height: 1.5; }
.question-summary { padding: 24px 28px; border-bottom: 1px solid var(--ui-divider); }
.question-summary:last-child { border-bottom: 0; }
.question-summary__heading { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.question-summary__heading h3 { margin: 0; font-size: 16px; }
.question-summary__heading span { flex: none; color: var(--ui-text-muted); font-size: 14px; }
.choice-summary { display: grid; grid-template-columns: 190px minmax(0, 1fr); align-items: center; gap: 30px; }
.pie-chart { width: 180px; aspect-ratio: 1; border-radius: 50%; box-shadow: inset 0 0 0 1px #0001; }
.pie-legend { display: grid; gap: 12px; }
.pie-legend__row { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; align-items: center; gap: 10px; color: var(--ui-text-muted); font-size: 14px; }
.pie-legend__row i { width: 10px; height: 10px; border-radius: 50%; }
.pie-legend__row b { color: var(--ui-text); font-weight: 700; }
.choice-note { margin: 4px 0 0; color: var(--ui-warning); font-size: 14px; line-height: 1.6; }
.scale-summary > p { margin-bottom: 16px; color: var(--ui-text-muted); font-size: 14px; }
.scale-summary > p b { margin-left: 5px; color: var(--ui-accent); font-size: 18px; }
.raw-answer-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.raw-answer-list li { padding: 8px 12px; border-radius: var(--ui-radius); background: var(--ui-canvas); color: var(--ui-text-muted); font-size: 14px; line-height: 1.6; }
.responses-layout { display: grid; grid-template-columns: minmax(215px, 280px) minmax(0, 1fr); align-items: start; gap: 18px; }
.response-list { display: grid; overflow: hidden; }
.response-list__header { display: grid; gap: 8px; padding: 16px 18px; border-bottom: 1px solid var(--ui-divider); }
.response-list__header label { font-size: 14px; font-weight: 750; }
.response-list__header input { width: 100%; min-height: 40px; padding: 8px 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); color: inherit; font: inherit; font-size: 14px; }
.response-list__header input:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 1px; }
.response-list__header small, .response-list__empty { color: var(--ui-text-muted); font-size: 14px; }
.response-list__empty { margin: 0; padding: 16px 18px; }
.response-list__entries { max-height: 65vh; overflow-y: auto; }
.response-list__item { display: grid; gap: 4px; width: 100%; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--ui-divider); background: var(--ui-panel); color: var(--ui-text); text-align: left; cursor: pointer; }
.response-list__item:last-child { border-bottom: 0; }
.response-list__item:hover { background: var(--ui-canvas); }
.response-list__item--active { border-left: 3px solid var(--ui-accent); padding-left: 13px; background: var(--ui-accent-soft); }
.response-list__item strong { font-size: 14px; overflow-wrap: anywhere; }
.response-list__item small { color: var(--ui-text-muted); font-size: 14px; }
.response-detail { min-height: 310px; padding: 28px 30px; }
.response-detail__header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding-bottom: 22px; border-bottom: 1px solid var(--ui-divider); }
.response-detail__header h2 { margin-bottom: 6px; font-size: 18px; overflow-wrap: anywhere; }
.status-pill { flex: none; padding: 6px 10px; border-radius: var(--ui-radius-pill); background: var(--ui-success-soft); color: var(--ui-success); font-size: 14px; font-weight: 700; }
.answer-blocks { display: grid; gap: 22px; padding-top: 24px; }
.answer-block { overflow: hidden; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); }
.answer-block > header { padding: 15px 18px; border-bottom: 1px solid var(--ui-divider); background: var(--ui-accent-soft); }
.answer-block > header span { color: var(--ui-accent); font-size: 14px; font-weight: 700; letter-spacing: .08em; }
.answer-block > header h3 { margin: 5px 0 0; font-size: 15px; }
.answer-list { margin: 0; }
.answer-item { padding: 18px; border-bottom: 1px solid var(--ui-divider); }
.answer-item:last-child { border-bottom: 0; }
.answer-item dt { margin-bottom: 8px; color: var(--ui-text-muted); font-size: 14px; font-weight: 650; }
.answer-item dd { margin: 0; color: var(--ui-text); font-size: 15px; line-height: 1.6; overflow-wrap: anywhere; white-space: pre-wrap; }
.empty-answers { padding-top: 24px; color: var(--ui-text-muted); font-size: 14px; }
@media (max-width: 720px) {
  .responses-topbar { gap: 12px; min-height: 56px; padding: 0 16px; }
  .responses-main { width: min(100% - 28px, 560px); padding-top: 24px; }
  .view-switch { display: flex; width: 100%; }
  .view-switch button { flex: 1; min-height: 44px; }
  .responses-layout { grid-template-columns: minmax(0, 1fr); }
  .response-list__entries { max-height: 230px; }
  .response-detail { padding: 20px 16px; }
  .block-summary > header, .question-summary { padding: 18px 16px; }
  .outcome-heading { align-items: start; flex-direction: column; gap: 8px; }
  .assessment-badge, .raw-answer-list li, .block-summary h2, .question-summary__heading h3,
  .pie-legend__row > span, .answer-block h3, .answer-item dt { overflow-wrap: anywhere; }
  .choice-summary { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pie-chart { width: 160px; margin: 0 auto; }
}
</style>
