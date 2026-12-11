
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  getFinancialProxies,
  getFinancialProxyCatalog,
  getPendingFinancialProxies,
  reviewFinancialProxy,
  deleteFinancialProxy,
  proxyReviewLabels,
  type FinancialProxy
} from "../api/financialProxy.api";
import ProxyProposalDialog from "../components/ProxyProposalDialog.vue";
import { formatExchangeRate } from "../exchangeRate";
import { formatProxyMonth } from "../format";
import { useAuth } from "@/modules/auth/composables/useAuth";
import { PROJECT_REVIEWER_ROLES } from "@/modules/auth/constants";
import { useDeleteConfirm } from "@/shared/composables/useDeleteConfirm";
import DeleteConfirmDialog from "@/shared/components/DeleteConfirmDialog.vue";
import { formatDecimal } from "@/shared/utils/format";

const { deleteDialog, askDelete, answerDelete } = useDeleteConfirm();
const { user } = useAuth();
const route = useRoute();
const router = useRouter();
const canReview = computed(() => PROJECT_REVIEWER_ROLES.includes(user.value?.role ?? ""));
type ProxyTab = "catalog" | "mine" | "review";
const tab = computed<ProxyTab>(() => {
  if (route.query.tab === "mine") return "mine";
  if (route.query.tab === "review" && canReview.value) return "review";
  return "catalog";
});
const loaders = {
  catalog: getFinancialProxyCatalog,
  mine: getFinancialProxies,
  review: getPendingFinancialProxies
};
const tabDescriptions: Record<ProxyTab, string> = {
  catalog: "已通過審核的財務代理變數，登入後即可查閱及用於 SROI。",
  mine: "查看已送出的申請和審核進度。",
  review: "審核使用者送出的財務代理變數。"
};
const emptyMessages: Record<ProxyTab, string> = {
  catalog: "目前沒有已通過的財務代理變數",
  mine: "目前尚無財務代理變數申請",
  review: "目前沒有待審核的申請"
};

const proxies = ref<FinancialProxy[]>([]);
const search = ref("");
const showProposal = ref(false);
const proposal = ref<FinancialProxy>();
const error = ref("");
const loading = ref(false);
const deletingId = ref<string | null>(null);
const reviewingId = ref<string | null>(null);
const reviewMessage = ref("");
let requestId = 0;

const filteredProxies = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return keyword
    ? proxies.value.filter((item) =>
        item.name.toLowerCase().includes(keyword) ||
        item.note.toLowerCase().includes(keyword) ||
        item.currency.toLowerCase().includes(keyword),
      )
    : proxies.value;
});

async function loadProxies() {
  const id = ++requestId;
  loading.value = true;
  error.value = "";
  try {
    const next = await loaders[tab.value]();
    if (id === requestId) proxies.value = next;
  } catch (err) {
    if (id === requestId) error.value = err instanceof Error ? err.message : "資料載入失敗";
  } finally {
    if (id === requestId) loading.value = false;
  }
}
watch(tab, () => {
  proxies.value = [];
  search.value = "";
  reviewMessage.value = "";
  void loadProxies();
}, { immediate: true });

function changeTab(next: ProxyTab) {
  if (tab.value === next) return;
  void router.push({ name: "proxy-variables", query: next === "catalog" ? {} : { tab: next } });
}

function openProposal(item?: FinancialProxy) {
  proposal.value = item;
  showProposal.value = true;
}

async function decide(item: FinancialProxy, approved: boolean) {
  if (reviewingId.value !== null) return;
  reviewingId.value = item.proxy_id;
  reviewMessage.value = "";
  error.value = "";
  try {
    await reviewFinancialProxy(item.proxy_id, approved);
    if (tab.value === "review") {
      proxies.value = proxies.value.filter((row) => row.proxy_id !== item.proxy_id);
      reviewMessage.value = `「${item.name}」${approved ? "已通過審核" : "已退回"}。`;
    }
  } catch (err) {
    await loadProxies();
    error.value = err instanceof Error ? err.message : "審核失敗";
  } finally {
    reviewingId.value = null;
  }
}
async function deleteProxy(item: FinancialProxy) {
  if (deletingId.value) return;
  const action = item.review_status === "pending" ? "撤回" : "刪除";
  const confirmed = await askDelete({
    title: `${action}財務代理變數`,
    message: `確定要${action}「${item.name}」嗎？此動作無法復原。`
  });
  if (!confirmed) return;
  deletingId.value = item.proxy_id;
  error.value = "";
  try {
    await deleteFinancialProxy(item.proxy_id);
    await loadProxies();
  } catch (err) {
    error.value = err instanceof Error ? err.message : "刪除失敗";
  } finally {
    deletingId.value = null;
  }
}
</script>

<template>
  <section class="proxy-variables">
    <header class="toolbar">
      <div class="intro">
        <p v-if="tab === 'catalog'" class="list-context">共用資料庫</p>
        <h1>財務代理變數</h1>
        <p class="description">{{ tabDescriptions[tab] }}</p>
      </div>
      <button v-if="tab !== 'review'" type="button" class="primary-button" @click="openProposal()">＋ 新增財務代理變數</button>
    </header>

    <div class="collection-controls">
      <nav class="review-tabs" aria-label="財務代理變數清單">
        <button type="button" :aria-pressed="tab === 'catalog'" @click="changeTab('catalog')">已通過審核</button>
        <button type="button" :aria-pressed="tab === 'mine'" @click="changeTab('mine')">我的申請</button>
        <button v-if="canReview" type="button" :aria-pressed="tab === 'review'" @click="changeTab('review')">待審核</button>
      </nav>

      <div class="collection-filter">
        <div class="search-bar" role="search" aria-label="財務代理變數清單">
          <input
            v-model="search"
            type="search"
            aria-label="搜尋財務代理變數"
            placeholder="搜尋名稱、幣別或備註"
          />
          <button type="button" class="secondary-button" :disabled="loading || reviewingId !== null" @click="loadProxies">重新整理</button>
        </div>
        <span class="collection-count" role="status">共 {{ filteredProxies.length }} 筆</span>
      </div>
    </div>

    <p v-if="loading" class="local-hint">正在載入資料...</p>
    <p v-if="reviewMessage" class="local-hint" role="status">{{ reviewMessage }}</p>
    <p v-if="error" class="error-message" role="alert">{{ error }}</p>

    <div class="table-wrapper">
      <table role="table" :class="{ 'table--with-review': tab !== 'catalog' }">
        <thead>
          <tr>
            <th scope="col" class="name-heading">名稱</th>
            <th scope="col" class="value-heading">原幣金額</th>
            <th scope="col" class="rate-heading">資料年月／預設匯率</th>
            <th scope="col">備註</th>
            <th v-if="tab !== 'catalog'" scope="col" class="status-heading">狀態</th>
            <th v-if="tab !== 'catalog'" scope="col" class="actions-heading">操作</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="item in filteredProxies" :key="item.proxy_id">
            <td class="name-cell">{{ item.name }}</td>
            <td class="value-cell" data-label="原幣金額"><span>{{ item.currency }} {{ formatDecimal(item.value) }}</span></td>
            <td class="rate-cell" data-label="資料年月">
              <span class="rate-details">
                <span>{{ formatProxyMonth(item.default_exchange_rate_month) || "—" }}</span>
                <span v-if="item.currency !== 'TWD' && item.default_exchange_rate" class="rate-value">{{ formatExchangeRate(item.default_exchange_rate) }} TWD</span>
              </span>
            </td>
            <td class="note-cell" data-label="備註"><span>{{ item.note || "—" }}</span></td>
            <td v-if="tab !== 'catalog'" data-label="狀態"><span class="review-status" :data-status="item.review_status">{{ proxyReviewLabels[item.review_status] }}</span></td>
            <td v-if="tab !== 'catalog'" class="actions-cell">
              <template v-if="tab === 'review'">
                <button type="button" class="text-button" :disabled="reviewingId !== null" @click="decide(item, true)">通過</button>
                <button type="button" class="text-button danger" :disabled="reviewingId !== null" @click="decide(item, false)">退回</button>
              </template>
              <template v-else>
                <button v-if="item.review_status === 'rejected'" type="button" class="text-button" @click="openProposal(item)">修改並送審</button>
                <button type="button" class="text-button danger" :disabled="deletingId !== null" @click="deleteProxy(item)">
                  {{ item.review_status === "pending" ? "撤回" : "刪除" }}
                </button>
              </template>
            </td>
          </tr>

          <tr v-if="!loading && !error && filteredProxies.length === 0">
            <td :colspan="tab === 'catalog' ? 4 : 6" class="empty-state">
              {{ search ? "找不到符合條件的財務代理變數" : emptyMessages[tab] }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ProxyProposalDialog
      v-if="showProposal"
      :proposal="proposal"
      @close="showProposal = false"
      @submitted="loadProxies"
    />
    <DeleteConfirmDialog v-bind="deleteDialog" @confirm="answerDelete(true)" @cancel="answerDelete(false)" />
  </section>
</template>

<style scoped>
.proxy-variables {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  container-type: inline-size;
  color: var(--ui-text);
  font-size: 17px;
  line-height: 1.55;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px 24px;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--ui-border);
}

h1 {
  margin: 0;
  font-weight: 800;
  line-height: 1.15;
}

.description {
  max-width: 35em;
  margin: 10px 0 0;
  color: var(--ui-text-muted);
  line-height: 1.65;
}

.collection-controls { display: grid; gap: 16px; }
.review-tabs { display: flex; flex-wrap: wrap; gap: 8px; }

.primary-button, .secondary-button, .review-tabs button {
  min-height: 46px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 8px 14px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 16px;
  font-weight: 700;
}

.primary-button {
  flex: none;
  padding-inline: 18px;
}

.primary-button, .review-tabs button[aria-pressed="true"] {
  border-color: var(--ui-action);
  background: var(--ui-action);
  color: #fff;
}

.primary-button:hover:not(:disabled), .review-tabs button[aria-pressed="true"]:hover {
  background: var(--ui-action-hover);
}

.secondary-button:hover:not(:disabled), .review-tabs button[aria-pressed="false"]:hover {
  background: var(--ui-accent-soft);
}

.proxy-variables button:disabled { opacity: .55; cursor: not-allowed; }

.proxy-variables :is(button, input):focus-visible {
  outline: 2px solid var(--ui-action);
  outline-offset: 2px;
}

.collection-filter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 20px;
}

.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(100%, 540px);
}

.search-bar input {
  width: 100%;
  min-width: 0;
  min-height: 46px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  padding: 8px 12px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  font-size: 16px;
}

.search-bar input::placeholder { color: var(--ui-text-muted); }
.search-bar button { flex: none; }

.collection-count {
  margin-inline-start: auto;
  color: var(--ui-text-muted);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.table-wrapper {
  min-width: 0;
  overflow-x: auto;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
}

table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  text-align: left;
}

th, td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--ui-divider);
  font-size: 16px;
  vertical-align: middle;
}

th {
  background: var(--ui-accent-soft);
  color: var(--ui-text);
  font-weight: 700;
}

tbody tr:last-child td { border-bottom: 0; }

.name-heading { width: 26%; }
.value-heading { width: 16%; }
.rate-heading { width: 25%; }
.table--with-review .name-heading { width: 20%; }
.table--with-review .rate-heading { width: 22%; }
.status-heading { width: 12%; }
.actions-heading { width: 16%; }

.name-cell, .note-cell, .value-cell, .rate-cell { overflow-wrap: anywhere; }
.name-cell { font-size: 18px; font-weight: 750; }
.value-cell, .rate-cell { font-variant-numeric: tabular-nums; }
.value-cell { font-size: 17px; font-weight: 650; }
.rate-details { display: flex; flex-wrap: wrap; gap: 2px 10px; }
.rate-value, .note-cell { color: var(--ui-text-muted); }
.actions-heading, .actions-cell { text-align: right; }

.text-button {
  min-height: 44px;
  border: 0;
  padding: 7px 8px;
  background: transparent;
  color: var(--ui-action-hover);
  font: inherit;
  font-weight: 700;
  white-space: nowrap;
}

.text-button:hover:not(:disabled) { background: var(--ui-accent-soft); }
.danger, .error-message { color: var(--ui-danger); }

.empty-state {
  padding: 36px 12px;
  color: var(--ui-text-muted);
  text-align: center;
}

.local-hint, .error-message { margin: 0; font-size: 16px; }
.local-hint { color: var(--ui-text-muted); }

.review-status {
  display: inline-block;
  white-space: nowrap;
  border-radius: var(--ui-radius-pill);
  padding: 4px 10px;
  background: var(--ui-warning-soft);
  color: var(--ui-warning);
  font-size: 15px;
  font-weight: 700;
}

.review-status[data-status="approved"] { background: var(--ui-accent-soft); color: var(--ui-action-hover); }
.review-status[data-status="rejected"] { background: var(--ui-danger-soft); color: var(--ui-danger); }

@container (max-width: 940px) {
  th, td { padding-inline: 12px; }
}

@container (max-width: 760px) {
  .table-wrapper { overflow: visible; border: 0; background: transparent; }
  table { display: block; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  tbody { display: grid; gap: 12px; }
  tbody tr { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
  td { min-width: 0; padding: 0; border: 0; overflow-wrap: anywhere; }
  td[data-label] { display: grid; grid-template-columns: 5em minmax(0, 1fr); align-items: start; gap: 8px; }
  td[data-label]::before { content: attr(data-label); color: var(--ui-text-muted); font-size: 15px; font-weight: 650; }
  .name-cell { padding-bottom: 9px; border-bottom: 1px solid var(--ui-divider); }
  .review-status { justify-self: start; }
  .actions-cell { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
  .empty-state { padding: 10px 0; }
}

@container (max-width: 560px) {
  .toolbar { align-items: stretch; flex-direction: column; }
  .primary-button { align-self: start; }
}

@container (max-width: 340px) {
  .review-tabs { gap: 6px; }
  .review-tabs button { padding-inline: 9px; }
}
</style>

