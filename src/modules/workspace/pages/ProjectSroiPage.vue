<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute } from "vue-router";

import {
  getFinancialProxyOptions,
  type FinancialProxyOption
} from "@/modules/proxy-variables/api/financialProxy.api";
import ProxyProposalDialog from "@/modules/proxy-variables/components/ProxyProposalDialog.vue";
import FinancialProxySelect from "@/modules/proxy-variables/components/FinancialProxySelect.vue";
import { formatExchangeRate } from "@/modules/proxy-variables/exchangeRate";
import {
  getProject,
  getStakeholderSROI,
  saveStakeholderSROI
} from "@/modules/workspace/api/workspace.api";
import ConfirmDialog from "@/modules/workspace/components/ConfirmDialog.vue";
import ExchangeMonthPicker from "@/modules/workspace/components/ExchangeMonthPicker.vue";
import { projectReturnQuery } from "@/modules/workspace/composables/useProjectFilters";
import { isProjectClosed, toProjectErrorMessage } from "@/modules/workspace/constants";
import { useProjectStore } from "@/modules/workspace/store/project.store";
import type {
  GroupRole,
  OutcomeValuation,
  StakeholderSROI,
  StakeholderSROIPayload
} from "@/modules/workspace/types/workspace.types";
import { useUnsavedChanges } from "@/shared/composables/useUnsavedChanges";
import { formatDecimal } from "@/shared/utils/format";

const route = useRoute();
const projectStore = useProjectStore();
const projectId = computed(() => String(route.params.projectId ?? ""));
const stakeholderId = computed(() => String(route.params.stakeholderId ?? ""));
const phaseQuery = computed(() => projectReturnQuery(route.query));
// 從管理員所有專案進來
const fromAdmin = computed(() => route.query.from === "admin");
// 從管理員的群組頁進來
const fromAdminGroup = computed(() => route.query.from === "admin-group");
// 從共用資料庫（含審核專案分頁）進來
const fromReview = computed(() => route.query.from === "review");
const fromDatabase = computed(() => route.query.from === "database" || fromReview.value);
const projectEditLink = computed(() => ({
  name: "project-edit",
  params: { projectId: projectId.value },
  query: { ...phaseQuery.value, tab: "stakeholders" }
}));
const loadFailed = ref(false);
const backLink = computed(() => {
  if (!loadFailed.value) return projectEditLink.value;
  if (fromAdmin.value) {
    const { from: _from, ...query } = phaseQuery.value;
    return { name: "admin-projects", query };
  }
  if (fromAdminGroup.value) return { name: "admin-groups" };
  if (fromReview.value) return { name: "dashboard", query: { tab: "review" } };
  return fromDatabase.value ? { name: "dashboard" } : { name: "my-projects", query: phaseQuery.value };
});
const myRole = ref<GroupRole>("leader");
const closed = ref(false);
// 檢視者或專案已結案都只能查看
const readOnly = computed(() => myRole.value === "viewer" || closed.value);
const loading = ref(true);
const saving = ref(false);
const error = ref("");
const savedMessage = ref("");
const stakeholder = ref<StakeholderSROI | null>(null);
const financialProxies = ref<FinancialProxyOption[]>([]);
const showProxyProposal = ref(false);
const refreshingProxies = ref(false);
const proxyMessage = ref("");
const proxyError = ref("");
const quoteRequests = reactive(new Map<string, symbol>());
const quoteErrors = reactive(new Map<string, string>());
const ratesRefreshed = ref(false);
const savedSnapshot = ref("");

const finite = (value: number, fallback = 0): number =>
  Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, finite(value)));
const proxyById = computed(() =>
  new Map(financialProxies.value.map((proxy) => [proxy.proxy_id, proxy]))
);

const applyFinancialProxy = (outcome: OutcomeValuation, proxy?: FinancialProxyOption, useQuote = true): void => {
  outcome.financial_proxy_name = proxy?.name ?? null;
  outcome.financial_proxy_note = proxy?.note ?? null;
  outcome.financial_proxy_value = useQuote && proxy?.value_twd != null ? Number(proxy.value_twd) : null;
  outcome.financial_proxy_amount = proxy?.value ?? null;
  outcome.financial_proxy_currency = proxy?.currency ?? null;
  outcome.exchange_rate = useQuote ? proxy?.exchange_rate ?? null : null;
  outcome.exchange_rate_date = useQuote ? proxy?.exchange_rate_date ?? null : null;
};

const updateOutcomeMonth = async (outcome: OutcomeValuation, month: string | null): Promise<void> => {
  if (readOnly.value || saving.value) return;
  const id = outcome.outcome_id;
  quoteRequests.delete(id);
  quoteErrors.delete(id);
  const proxy = outcome.financial_proxy_id ? proxyById.value.get(outcome.financial_proxy_id) : undefined;
  const defaultMonth = proxy?.default_exchange_rate_month ?? null;
  const selectedMonth = proxy && proxy.currency !== "TWD" ? month ?? defaultMonth : null;
  outcome.exchange_rate_month = selectedMonth;
  const needsQuote = selectedMonth !== null && selectedMonth !== defaultMonth;
  applyFinancialProxy(outcome, proxy, !needsQuote);
  ratesRefreshed.value = true;
  if (!proxy || !needsQuote) return;
  const request = Symbol();
  quoteRequests.set(id, request);
  try {
    const datedOptions = await getFinancialProxyOptions(selectedMonth);
    if (quoteRequests.get(id) !== request) return;
    const datedProxy = datedOptions.find((item) => item.proxy_id === proxy.proxy_id);
    if (datedProxy) applyFinancialProxy(outcome, datedProxy);
    else quoteErrors.set(id, "這筆財務代理變數已無法選用。");
  } catch (caught) {
    if (quoteRequests.get(id) === request) {
      quoteErrors.set(id, caught instanceof Error ? caught.message : "無法查詢月平均匯率。");
    }
  } finally {
    if (quoteRequests.get(id) === request) quoteRequests.delete(id);
  }
};

const selectFinancialProxy = (outcome: OutcomeValuation, id: string | null): void => {
  if (readOnly.value || saving.value) return;
  outcome.financial_proxy_id = id;
  void updateOutcomeMonth(outcome, null);
};

const outcomeValue = (outcome: OutcomeValuation): number | null => {
  if (!outcome.is_included) return 0;
  if (outcome.financial_proxy_value === null) return null;
  let annualValue = Math.max(0, finite(outcome.quantity))
    * finite(outcome.financial_proxy_value)
    * (1 - clamp(outcome.deadweight_rate, 0, 1))
    * (1 - clamp(outcome.attribution_rate, 0, 1))
    * (1 - clamp(outcome.displacement_rate, 0, 1));
  const years = Math.round(clamp(outcome.duration_years, 1, 20));
  const dropoff = clamp(outcome.dropoff_rate, 0, 1);
  let total = 0;
  for (let year = 0; year < years; year += 1) {
    total += annualValue;
    annualValue *= 1 - dropoff;
  }
  return Math.sign(total) * Math.round(Math.abs(total) * 100) / 100;
};

const totalSocialValue = computed(() => {
  if (!isPreview.value) return stakeholder.value?.total_social_value ?? null;
  return stakeholder.value?.outcomes.reduce((total, outcome) => total + (outcomeValue(outcome) ?? 0), 0) ?? 0;
});
const missingFinancialProxy = computed(() =>
  stakeholder.value?.outcomes.some(
    (outcome) => outcome.is_included && !outcome.financial_proxy_id
  ) ?? false
);
const missingExchangeRate = computed(() =>
  stakeholder.value?.outcomes.some(
    (outcome) => outcome.is_included && outcome.financial_proxy_id && outcome.financial_proxy_value === null
  ) ?? false
);
const missingRateMonth = computed(() =>
  stakeholder.value?.outcomes.some(
    (outcome) => outcome.is_included && outcome.financial_proxy_currency
      && outcome.financial_proxy_currency !== "TWD" && !outcome.exchange_rate_month
  ) ?? false
);
const hasIncludedOutcome = computed(() => stakeholder.value?.outcomes.some((outcome) => outcome.is_included) ?? false);
const sroiRatio = computed(() => {
  if (!stakeholder.value || !hasIncludedOutcome.value || stakeholder.value.input_cost <= 0 || missingFinancialProxy.value || missingExchangeRate.value) return null;
  if (!isPreview.value) return stakeholder.value.sroi_ratio;
  return (totalSocialValue.value ?? 0) / stakeholder.value.input_cost;
});

const formatMoney = (value: number | null): string =>
  value === null ? "—" : `NT$ ${formatDecimal(value)}`;
const displayPercentage = (rate: number): number => Number((rate * 100).toFixed(3));

const payload = (): StakeholderSROIPayload => ({
  outcomes: (stakeholder.value?.outcomes ?? []).map((outcome) => ({
    outcome_id: outcome.outcome_id,
    financial_proxy_id: outcome.financial_proxy_id || null,
    exchange_rate_month: outcome.exchange_rate_month,
    deadweight_rate: clamp(outcome.deadweight_rate, 0, 1),
    attribution_rate: clamp(outcome.attribution_rate, 0, 1),
    displacement_rate: clamp(outcome.displacement_rate, 0, 1),
    duration_years: Math.round(clamp(outcome.duration_years, 1, 20)),
    dropoff_rate: clamp(outcome.dropoff_rate, 0, 1)
  }))
});

const snapshot = (): string => JSON.stringify(payload());
const hydrate = (data: StakeholderSROI): void => {
  stakeholder.value = {
    ...data,
    input_cost: Number(data.input_cost),
    total_social_value: data.total_social_value === null ? null : Number(data.total_social_value),
    sroi_ratio: data.sroi_ratio === null ? null : Number(data.sroi_ratio),
    outcomes: data.outcomes.map((outcome) => ({
      ...outcome,
      quantity: Number(outcome.quantity),
      financial_proxy_value: outcome.financial_proxy_value === null ? null : Number(outcome.financial_proxy_value),
      deadweight_rate: Number(outcome.deadweight_rate),
      attribution_rate: Number(outcome.attribution_rate),
      displacement_rate: Number(outcome.displacement_rate),
      duration_years: Number(outcome.duration_years),
      dropoff_rate: Number(outcome.dropoff_rate),
      scale_score: outcome.scale_score === null ? null : Number(outcome.scale_score),
      calculated_value: outcome.calculated_value === null ? null : Number(outcome.calculated_value)
    }))
  };
  ratesRefreshed.value = false;
  quoteErrors.clear();
  savedSnapshot.value = snapshot();
};

const isPreview = computed(() => ratesRefreshed.value || snapshot() !== savedSnapshot.value);
const isDirty = computed(() =>
  !loadFailed.value && !readOnly.value && !loading.value && snapshot() !== savedSnapshot.value
);
const { leaveDialogOpen, answerLeave } = useUnsavedChanges(isDirty);

const refreshProxyOptions = async (): Promise<void> => {
  if (!stakeholder.value || saving.value || refreshingProxies.value) return;
  refreshingProxies.value = true;
  proxyError.value = "";
  proxyMessage.value = "";
  try {
    financialProxies.value = await getFinancialProxyOptions(null);
    proxyMessage.value = "已更新可選的財務代理變數。";
  } catch (caught) {
    proxyError.value = caught instanceof Error ? caught.message : "無法更新財務代理變數。";
  } finally {
    refreshingProxies.value = false;
  }
};

const save = async (): Promise<void> => {
  if (readOnly.value || !stakeholder.value || saving.value || quoteRequests.size || refreshingProxies.value) return;
  saving.value = true;
  error.value = "";
  savedMessage.value = "";
  try {
    const saved = await saveStakeholderSROI(projectId.value, stakeholderId.value, payload());
    hydrate(saved);
    savedMessage.value = `「${saved.stakeholder_name}」的 SROI 資料已儲存`;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "無法儲存 SROI 資料";
  } finally {
    saving.value = false;
  }
};

onMounted(async () => {
  loading.value = true;
  try {
    const cached = projectStore.projects.find((item) => item.project_id === projectId.value);
    const [sroi, project, proxies] = await Promise.all([
      getStakeholderSROI(projectId.value, stakeholderId.value),
      cached ? Promise.resolve(cached) : getProject(projectId.value),
      getFinancialProxyOptions(null)
    ]);
    myRole.value = project.my_role ?? "leader";
    closed.value = isProjectClosed(project);
    financialProxies.value = proxies;
    hydrate(sroi);
  } catch (caught) {
    error.value = toProjectErrorMessage(caught, "無法載入此利害關係人的 SROI 資料");
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="sroi-page">
    <header class="page-header">
      <div>
        <RouterLink class="back-link" :to="backLink">{{ !loadFailed ? "← 返回利害關係人" : fromDatabase ? "← 返回共用資料庫" : "← 返回我的專案" }}</RouterLink>
        <p class="eyebrow">利害關係人 SROI</p>
        <h1>{{ stakeholder ? `${stakeholder.stakeholder_name}・SROI 計算` : "SROI 計算" }}</h1>
        <p v-if="stakeholder" class="project-name">{{ stakeholder.project_name }}</p>
      </div>
      <div v-if="!loadFailed" class="page-header__actions">
        <span v-if="isDirty" class="dirty-hint">有未儲存的修改</span>
        <button v-if="!readOnly" class="primary-button" type="button" :disabled="loading || saving || quoteRequests.size > 0 || refreshingProxies" @click="save">
          {{ saving ? "儲存中…" : "儲存這位利害關係人的 SROI" }}
        </button>
      </div>
    </header>

    <ConfirmDialog
      :open="leaveDialogOpen"
      title="尚未儲存"
      message="SROI 資料有修改還沒儲存，離開後會遺失。確定要離開嗎？"
      confirm-text="離開"
      danger
      @confirm="answerLeave(true)"
      @cancel="answerLeave(false)"
    />
    <ProxyProposalDialog
      v-if="showProxyProposal"
      @close="showProxyProposal = false"
      @submitted="proxyMessage = '財務代理變數已送出，等待審核。'"
    />

    <p v-if="error" class="message message--error">{{ error }}</p>
    <p v-if="savedMessage" class="message message--success">{{ savedMessage }}</p>
    <p v-if="loading" class="state-card">正在載入 SROI 資料…</p>

    <template v-else-if="stakeholder && !loadFailed">
      <p v-if="closed" class="message">此專案已結案，只能查看 SROI 計算結果。</p>
      <p v-else-if="readOnly" class="message">你在這個群組是檢視者，只能查看 SROI 計算結果。</p>
      <fieldset class="plain-fieldset" :disabled="readOnly">
        <section class="summary-grid">
          <article class="summary-card summary-card--ratio">
            <span>{{ stakeholder.stakeholder_name }} 的 SROI</span>
            <strong>{{ sroiRatio === null ? "—" : `${formatDecimal(sroiRatio)} : 1` }}</strong>
            <p v-if="sroiRatio !== null">每投入 1 元，暫估產生 {{ formatDecimal(sroiRatio) }} 元社會價值。</p>
            <p v-else-if="!hasIncludedOutcome">目前沒有量表題達標的成果。</p>
            <p v-else-if="stakeholder.input_cost <= 0">請先在此利害關係人中新增成本。</p>
            <p v-else-if="missingFinancialProxy">請先為每項納入的成果選擇財務代理變數。</p>
            <p v-else-if="missingRateMonth">請為納入的外幣代理變數選擇匯率年月。</p>
            <p v-else-if="missingExchangeRate">{{ quoteRequests.size ? "正在查詢月平均匯率。" : "所選月份的匯率暫無資料。" }}</p>
            <p v-else>尚無可採計的成果價值。</p>
          </article>
          <article class="summary-card">
            <span>成果總價值</span>
            <strong>{{ !hasIncludedOutcome ? "—" : missingFinancialProxy ? "待選擇代理變數" : missingRateMonth ? "待選擇匯率年月" : missingExchangeRate ? "待取得匯率" : formatMoney(totalSocialValue) }}</strong>
          </article>
          <article class="summary-card">
            <span>此利害關係人的投入成本</span>
            <strong>{{ formatMoney(stakeholder.input_cost) }}</strong>
            <RouterLink v-if="!readOnly" class="cost-link" :to="projectEditLink">回利害關係人修改成本 →</RouterLink>
          </article>
        </section>

        <section class="explanation">
          <strong>單一利害關係人計算</strong>
          <p>成果只要有一題量表的平均分數達到該題中點，就會納入 SROI。採計數量由有效填答人數自動帶入，同一人在同一成果只算一次。</p>
        </section>

        <div v-if="!readOnly && stakeholder.outcomes.length" class="proxy-toolbar">
          <div>
            <p v-if="proxyMessage" role="status">{{ proxyMessage }}</p>
            <p v-if="proxyError" class="proxy-error" role="alert">{{ proxyError }}</p>
          </div>
          <button type="button" class="proxy-action" :disabled="refreshingProxies || saving" @click="refreshProxyOptions">
            {{ refreshingProxies ? "更新中…" : "更新代理變數選項" }}
          </button>
        </div>

        <section v-if="stakeholder.outcomes.length" class="outcome-list">
          <article v-for="outcome in stakeholder.outcomes" :key="outcome.outcome_id" class="outcome-card">
            <header>
              <div>
                <p class="eyebrow">成果 {{ String(outcome.position + 1).padStart(2, "0") }}</p>
                <h2>#{{ outcome.outcome_name }}</h2>
              </div>
              <div class="outcome-status">
                <span :class="['evidence-badge', outcome.is_included ? 'evidence-badge--eligible' : outcome.scale_answer_count ? 'evidence-badge--below' : '']">
                  {{ outcome.is_included ? `已納入 · ${outcome.scale_passing_question_count} 題達標` : outcome.scale_answer_count ? "尚未達標" : "尚無量表資料" }}
                </span>
                <small>{{ outcome.scale_answer_count }} 筆量表回答</small>
              </div>
            </header>
            <div class="valuation-grid">
              <div class="valuation-field outcome-quantity">
                <span class="valuation-heading">採計人數（中位數）</span>
                <strong>{{ outcome.quantity.toLocaleString("zh-TW", { maximumFractionDigits: 0 }) }} 人</strong>
                <small>依問卷有效填答自動計算</small>
              </div>
              <div class="valuation-field proxy-field">
                <div class="valuation-heading proxy-field__heading">
                  <label :id="`proxy-${outcome.outcome_id}-label`" :for="`proxy-${outcome.outcome_id}`">財務代理變數</label>
                  <button v-if="!readOnly" type="button" class="proxy-action" @click="showProxyProposal = true">＋ 新增並送審</button>
                </div>
                <div class="proxy-choice">
                  <FinancialProxySelect
                    :id="`proxy-${outcome.outcome_id}`"
                    :model-value="outcome.financial_proxy_id"
                    :options="financialProxies"
                    :disabled="readOnly || saving"
                    @update:model-value="selectFinancialProxy(outcome, $event)"
                  />
                  <ExchangeMonthPicker
                    v-if="outcome.financial_proxy_currency && outcome.financial_proxy_currency !== 'TWD'"
                    class="proxy-choice__calendar"
                    :month="outcome.exchange_rate_month"
                    :default-month="outcome.financial_proxy_id ? proxyById.get(outcome.financial_proxy_id)?.default_exchange_rate_month : null"
                    :disabled="readOnly || saving"
                    @select="updateOutcomeMonth(outcome, $event)"
                  />
                </div>
                <div class="proxy-field__details">
                  <small v-if="outcome.financial_proxy_id">
                    {{ outcome.financial_proxy_currency }} {{ formatDecimal(outcome.financial_proxy_amount ?? 0) }}
                    <template v-if="outcome.financial_proxy_currency !== 'TWD'">
                      <template v-if="outcome.exchange_rate">
                        ≈ {{ formatMoney(outcome.financial_proxy_value) }}<br />
                        1 {{ outcome.financial_proxy_currency }} ≈ {{ formatExchangeRate(outcome.exchange_rate) }} TWD（{{ outcome.exchange_rate_month }} 月平均）
                      </template>
                      <template v-else-if="quoteRequests.has(outcome.outcome_id)">・正在查詢月平均匯率</template>
                      <template v-else-if="!quoteErrors.has(outcome.outcome_id)">・{{ outcome.exchange_rate_month ? "所選月份匯率暫無資料" : "請選擇匯率年月" }}</template>
                    </template>
                    <template v-if="outcome.financial_proxy_note"><br />{{ outcome.financial_proxy_note }}</template>
                  </small>
                  <small v-else>金額由財務代理變數資料庫帶入，不另外手動輸入。</small>
                  <small v-if="quoteErrors.has(outcome.outcome_id)" class="proxy-error" role="alert">{{ quoteErrors.get(outcome.outcome_id) }}</small>
                </div>
              </div>
              <label class="valuation-field">
                <span class="valuation-heading">持續年數</span>
                <input v-model.number="outcome.duration_years" type="number" min="1" max="20" step="1" />
              </label>
            </div>
            <fieldset class="sensitivity-panel">
              <legend>調整係數設定（敏感度分析）</legend>
              <p>輸入 0–100%，系統會立即試算調整後的成果價值。</p>
              <div class="sensitivity-grid">
                <label>淨損<input :value="displayPercentage(outcome.deadweight_rate)" type="number" min="0" max="100" step="0.1" @input="outcome.deadweight_rate = clamp(Number(($event.target as HTMLInputElement).value) / 100, 0, 1)" /><small>%</small></label>
                <label>歸因<input :value="displayPercentage(outcome.attribution_rate)" type="number" min="0" max="100" step="0.1" @input="outcome.attribution_rate = clamp(Number(($event.target as HTMLInputElement).value) / 100, 0, 1)" /><small>%</small></label>
                <label>移轉<input :value="displayPercentage(outcome.displacement_rate)" type="number" min="0" max="100" step="0.1" @input="outcome.displacement_rate = clamp(Number(($event.target as HTMLInputElement).value) / 100, 0, 1)" /><small>%</small></label>
                <label>衰減<input :value="displayPercentage(outcome.dropoff_rate)" type="number" min="0" max="100" step="0.1" @input="outcome.dropoff_rate = clamp(Number(($event.target as HTMLInputElement).value) / 100, 0, 1)" /><small>%</small></label>
              </div>
            </fieldset>
            <footer>
              <span>這項成果暫估價值</span>
              <strong v-if="!outcome.is_included">尚未納入 SROI</strong>
              <strong v-else-if="!outcome.financial_proxy_id">待選擇財務代理變數</strong>
              <strong v-else-if="outcome.financial_proxy_value === null">{{ outcome.exchange_rate_month ? "待取得匯率" : "待選擇匯率年月" }}</strong>
              <strong v-else>{{ formatMoney(isPreview ? outcomeValue(outcome) : outcome.calculated_value) }}</strong>
            </footer>
          </article>
        </section>
        <section v-else class="state-card empty-state">
          <h2>尚未初列成果</h2>
          <p>請先回到利害關係人編輯成果，再進行 SROI 計算。</p>
        </section>
      </fieldset>
    </template>
  </section>
</template>

<style scoped>
.plain-fieldset { display: contents; min-width: 0; margin: 0; padding: 0; border: 0; }
.sroi-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; color: #111; overflow-wrap: anywhere; }
.page-header { display: flex; align-items: end; justify-content: space-between; gap: 24px; padding-bottom: 22px; border-bottom: 2px solid #111; }
.page-header__actions { display: flex; align-items: center; gap: 10px; }
.back-link { display: inline-block; margin-bottom: 22px; color: #555; font-size: 14px; text-decoration: none; }
.eyebrow { margin: 0 0 7px; color: #111; font-size: 14px; font-weight: 800; letter-spacing: .14em; }
.project-name { margin: 8px 0 0; color: #666; font-size: 14px; }
h1, h2, p { margin: 0; }
h1 { font-size: 24px; letter-spacing: -.05em; }
h2 { font-size: 18px; }
.dirty-hint { color: #444; font-size: 14px; font-weight: 700; }
.primary-button { min-height: 42px; border: 1px solid #111; padding: 9px 18px; background: #111; color: #fff; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.primary-button:disabled { cursor: not-allowed; opacity: .55; }
.message, .state-card { padding: 14px 16px; border: 1px solid #bbb; background: #fff; }
.message--error { border-color: #333; color: #111; }
.message--success { border-color: #777; color: #222; }
.summary-grid { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 14px; }
.summary-card { display: grid; align-content: space-between; min-height: 128px; gap: 10px; padding: 20px; border: 1px solid #ccc; background: #fff; }
.summary-card span { color: #555; font-size: 14px; font-weight: 750; }
.summary-card strong { font-size: 24px; letter-spacing: -.04em; }
.summary-card p { color: #555; font-size: 14px; line-height: 1.6; }
.summary-card--ratio { background: #111; color: #fff; }
.summary-card--ratio span, .summary-card--ratio p { color: #eee; }
.cost-link { color: #111; font-size: 14px; font-weight: 750; text-decoration: underline; text-underline-offset: 3px; }
.explanation { display: grid; grid-template-columns: 220px 1fr; gap: 22px; padding: 17px 20px; border-left: 4px solid #111; background: #f4f4f4; }
.explanation strong { font-size: 14px; }
.explanation p { color: #555; font-size: 14px; line-height: 1.7; }
.outcome-list { display: grid; gap: 18px; }
.outcome-card { display: grid; gap: 20px; padding: 24px; border: 1px solid #ccc; background: #fff; }
.outcome-card > header { display: flex; align-items: start; justify-content: space-between; gap: 20px; padding-bottom: 17px; border-bottom: 1px solid #ddd; }
.outcome-status { display: grid; justify-items: end; gap: 5px; }
.outcome-status small { color: #666; font-size: 14px; }
.evidence-badge { padding: 5px 9px; border-radius: 999px; background: #eee; color: #555; font-size: 14px; font-weight: 750; }
.evidence-badge--eligible { background: #222; color: #fff; }
.evidence-badge--below { border: 1px solid #888; background: #fff; color: #333; }
.valuation-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr) minmax(0, 1fr); gap: 7px 15px; transition: opacity .15s ease; }
.valuation-field { display: grid; grid-row: span 3; grid-template-rows: subgrid; min-width: 0; }
.valuation-heading { display: flex; align-items: center; }
.valuation-heading, .sensitivity-grid label { color: #444; font-size: 14px; font-weight: 750; }
.outcome-quantity strong { align-self: center; font-size: 18px; }
.outcome-quantity small { color: #666; font-size: 14px; }
.valuation-grid input, .sensitivity-grid input { width: 100%; min-width: 0; border: 1px solid #bbb; padding: 10px; background: #fff; color: #111; font: inherit; font-size: 14px; outline: none; }
.valuation-field > input { min-height: 42px; }
.valuation-grid input:focus, .sensitivity-grid input:focus { border-color: #111; box-shadow: 0 0 0 2px #ddd; }
.proxy-field small { color: #666; font-weight: 400; line-height: 1.5; }
.proxy-field__details { display: grid; align-content: start; gap: 7px; overflow-wrap: anywhere; }
.proxy-choice { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; min-width: 0; border: 1px solid #bbb; background: #fff; }
.proxy-choice:focus-within { border-color: #111; box-shadow: 0 0 0 2px #ddd; }
.proxy-choice__calendar { border-inline-start: 1px solid #ddd; }
.proxy-choice__calendar.month-readonly { padding: 0 8px; font-size: 14px; }
.proxy-choice__calendar :deep(summary) { border: 0; border-radius: 0; }
.proxy-choice__calendar :deep(summary:focus-visible) { outline-offset: -3px; }
.proxy-choice__calendar :deep(.month-picker__panel) { right: 0; left: auto; }
.proxy-toolbar, .proxy-field__heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 16px; }
.proxy-toolbar p { font-size: 14px; color: #444; }
.proxy-toolbar .proxy-error, .proxy-field .proxy-error { color: #a12424; }
.proxy-action { border: 1px solid #bbb; border-radius: 6px; padding: 5px 9px; background: #fff; color: #111; font: inherit; font-size: 14px; cursor: pointer; }
.proxy-action:disabled { opacity: .55; cursor: not-allowed; }
.sensitivity-panel { display: grid; gap: 12px; margin: 0; border: 1px solid #ccc; padding: 16px; background: #f7f7f7; transition: opacity .15s ease; }
.sensitivity-panel:disabled { opacity: .4; }
.sensitivity-panel legend { padding: 0 8px; color: #111; font-size: 14px; font-weight: 800; }
.sensitivity-panel > p { color: #666; font-size: 14px; line-height: 1.5; }
.sensitivity-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.sensitivity-grid label { position: relative; display: grid; gap: 7px; }
.sensitivity-grid label small { position: absolute; right: 10px; bottom: 11px; color: #666; font-size: 14px; }
.sensitivity-grid input { padding-right: 27px; }
.outcome-card footer { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding-top: 16px; border-top: 1px solid #ddd; }
.outcome-card footer span { color: #555; font-size: 14px; }
.outcome-card footer strong { color: #111; font-size: 18px; }
.empty-state { display: grid; justify-items: center; gap: 9px; padding: 48px; text-align: center; }
.empty-state p { color: #555; font-size: 14px; }
@media (max-width: 1050px) {
  .summary-grid { grid-template-columns: repeat(2, 1fr); }
  .valuation-grid { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); }
  .outcome-quantity { grid-column: 1 / -1; margin-bottom: 8px; }
  .sensitivity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .sroi-page { gap: 16px; }
  .page-header, .outcome-card > header, .outcome-card footer { align-items: stretch; flex-direction: column; gap: 12px; }
  .page-header__actions { flex-direction: column; align-items: stretch; }
  .page-header__actions button, .proxy-action { min-height: 44px; }
  .back-link { margin-bottom: 14px; }
  .summary-grid, .sensitivity-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .summary-card { min-height: 0; padding: 12px; gap: 8px; }
  .summary-card strong { font-size: 18px; }
  .summary-card--ratio { grid-column: 1 / -1; padding: 16px; }
  .summary-card--ratio strong { font-size: 26px; }
  .valuation-grid, .explanation { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .valuation-field { grid-row: auto; grid-template-rows: none; gap: 7px; }
  .outcome-quantity { margin-bottom: 0; }
  .valuation-field > input, .proxy-choice { min-height: 44px; }
  .outcome-card { min-width: 0; padding: 16px; gap: 16px; }
  .outcome-status { justify-items: start; }
  .sensitivity-panel { min-width: 0; padding: 12px; }
}
</style>
