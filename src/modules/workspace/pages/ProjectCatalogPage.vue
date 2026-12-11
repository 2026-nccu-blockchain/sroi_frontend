<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

import { PROJECT_REVIEWER_ROLES } from "@/modules/auth/constants";
import { useAuthStore } from "@/modules/auth/store/auth.store";
import { getPublishedProjects, getReviewingProjects } from "@/modules/workspace/api/workspace.api";
import ProjectPhaseBadge from "@/modules/workspace/components/ProjectPhaseBadge.vue";
import type { WorkspaceProject } from "@/modules/workspace/types/workspace.types";
import { formatProjectPeriod } from "@/shared/utils/date";

// 共用資料庫列出已發布至資料庫的專案（所有人的），不走「我的專案」的快取
// 資料庫編輯者、管理員多一個「審核專案」分頁，列出所有審核中的專案；分頁存在網址的 ?tab=review
type CatalogTab = "published" | "review";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const canReview = computed(() => PROJECT_REVIEWER_ROLES.includes(authStore.user?.role ?? ""));

const activeTab = computed<CatalogTab>({
  get: () => (canReview.value && route.query.tab === "review" ? "review" : "published"),
  set: (tab) => {
    void router.replace({ query: tab === "review" ? { tab } : {} });
  }
});

const projects = ref<WorkspaceProject[]>([]);
const loading = ref(true);
const error = ref("");
const search = ref("");
let requestSeq = 0;

const listTitle = computed(() => activeTab.value === "review" ? "審核中專案" : "已發布專案");
const dateFormatter = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium" });
const projectDate = (project: WorkspaceProject): string | null | undefined =>
  activeTab.value === "review" ? project.review_requested_at : project.published_at;
const formatDate = (value: string | null | undefined): string =>
  value && Number.isFinite(Date.parse(value)) ? dateFormatter.format(new Date(value)) : "—";

const filteredProjects = computed(() => {
  const query = search.value.trim().toLowerCase();
  return query ? projects.value.filter((project) =>
    [project.name, project.organization, project.creator_name, ...project.outcomes.map((outcome) => outcome.name)]
      .some((value) => value?.toLowerCase().includes(query))
  ) : projects.value;
});

const projectLink = (project: WorkspaceProject) => ({
  name: "project-edit",
  params: { projectId: project.project_id },
  query: { from: activeTab.value === "review" ? "review" : "database" }
});

const load = async (tab: CatalogTab): Promise<void> => {
  const seq = ++requestSeq;
  loading.value = true;
  error.value = "";
  projects.value = [];
  search.value = "";
  try {
    const result = tab === "review" ? await getReviewingProjects() : await getPublishedProjects();
    if (seq === requestSeq) projects.value = result;
  } catch (caught) {
    if (seq === requestSeq) {
      const fallback = tab === "review" ? "無法載入審核中的專案" : "無法載入已發布的專案";
      error.value = caught instanceof Error ? caught.message : fallback;
    }
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
};

watch(activeTab, (tab) => void load(tab), { immediate: true });
</script>

<template>
  <section class="list-page">
    <header class="list-intro">
      <div>
        <p class="list-context">{{ activeTab === "review" ? "專案審核" : "共用資料庫" }}</p>
        <h1 class="list-title">專案資料庫</h1>
      </div>
      <input
        v-if="projects.length"
        v-model="search"
        class="list-input catalog-search"
        type="search"
        aria-label="搜尋專案資料庫"
        placeholder="搜尋名稱、單位、作者或成果"
      />
    </header>

    <nav v-if="canReview" class="catalog-tabs" aria-label="專案資料庫分頁">
      <button type="button" :aria-current="activeTab === 'published' ? 'page' : undefined" @click="activeTab = 'published'">已發布專案</button>
      <button type="button" :aria-current="activeTab === 'review' ? 'page' : undefined" @click="activeTab = 'review'">審核專案</button>
    </nav>

    <p v-if="loading" class="catalog-notice" role="status">專案載入中…</p>
    <p v-else-if="error" class="catalog-notice catalog-notice--error" role="alert">{{ error }}</p>
    <div v-else class="record-list catalog-list" :aria-label="listTitle">
      <div class="record-head" aria-hidden="true">
        <span>專案名稱</span><span>作者</span><span>所屬單位</span><span>專案期間</span><span>狀態與日期</span>
      </div>
      <article v-for="project in filteredProjects" :key="project.project_id" class="record-row catalog-row">
        <div class="record-main">
          <RouterLink class="record-name" :to="projectLink(project)">{{ project.name }}</RouterLink>
          <div v-if="project.outcomes.length" class="outcome-tags" aria-label="成果初列">
            <span v-for="outcome in project.outcomes" :key="outcome.outcome_id">#{{ outcome.name }}</span>
          </div>
        </div>
        <span class="record-cell" data-label="作者">{{ project.creator_name || "—" }}</span>
        <span class="record-cell" data-label="所屬單位">{{ project.organization || "—" }}</span>
        <span class="record-cell" data-label="專案期間">{{ formatProjectPeriod(project.begin, project.end) }}</span>
        <div class="catalog-status">
          <ProjectPhaseBadge :phase="activeTab === 'review' ? 'reviewing' : 'published'" />
          <small class="catalog-status__date">{{ formatDate(projectDate(project)) }}</small>
        </div>
      </article>
      <p v-if="!filteredProjects.length" class="record-empty">
        {{ search.trim() ? "找不到符合搜尋條件的專案。" : activeTab === "review" ? "目前沒有審核中的專案。" : "目前還沒有已發布至資料庫的專案。" }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.catalog-search { width: min(100%, 340px); min-height: 44px; }
.catalog-tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.catalog-tabs button { min-height: 38px; padding: 7px 12px; border: 1px solid var(--ui-border); background: var(--ui-panel); color: var(--ui-text); font-weight: 700; }
.catalog-tabs button[aria-current] { border-color: var(--ui-action); background: var(--ui-action); color: #fff; }
.catalog-notice { margin: 0; padding: 14px 0; color: var(--ui-text-muted); }
.catalog-notice--error { color: var(--ui-danger); }
.catalog-list { --record-columns: minmax(0, 1.6fr) minmax(0, .7fr) minmax(0, 1fr) 140px 138px; }
.catalog-row { padding-block: 10px; }
.catalog-status { display: grid; justify-items: start; gap: 4px; }
.catalog-status__date { color: var(--ui-text-muted); }
.outcome-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.outcome-tags span { max-width: 100%; padding: 3px 7px; border-radius: var(--ui-radius-pill); background: var(--ui-accent-soft); color: var(--ui-accent); overflow-wrap: anywhere; }
@container (max-width: 520px) {
  .catalog-search { width: 100%; }
  .catalog-tabs button { min-height: 44px; }
}
</style>
