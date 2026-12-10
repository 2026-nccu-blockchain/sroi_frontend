<script setup lang="ts" generic="T extends ProjectListItem">
import { computed, ref, watch } from "vue";
import type { RouteLocationRaw } from "vue-router";

import ProjectPhaseBadge from "@/modules/workspace/components/ProjectPhaseBadge.vue";
import ProjectPhaseSelect from "@/modules/workspace/components/ProjectPhaseSelect.vue";
import {
  emptyProjectFilters,
  filtersToQuery,
  hasProjectFilters,
  matchesProjectFilters
} from "@/modules/workspace/composables/useProjectFilters";
import { getProjectPhase } from "@/modules/workspace/constants";
import type { ProjectFilters, ProjectListItem } from "@/modules/workspace/types/workspace.types";
import DateConditionFilter from "@/shared/components/DateConditionFilter.vue";
import { pickDateFilters, type DateFilters } from "@/shared/utils/dateFilter";
import OrganizationCombobox from "@/shared/components/OrganizationCombobox.vue";
import { formatProjectPeriod } from "@/shared/utils/date";
import { fullTextTitle, truncateText } from "@/shared/utils/format";
import { rankOrganizations, type OrganizationOption } from "@/shared/utils/organization";

// 我的專案、群組專案、管理員所有專案共用；權限由父層判斷後傳進來
const props = withDefaults(
  defineProps<{
    projects: T[];
    loading?: boolean;
    error?: string;
    title?: string;
    // 給 null 就不顯示
    eyebrow?: string | null;
    // 群組頁裡已經有群組名稱當 h1，列表標題改用 h2
    headingTag?: "h1" | "h2";
    // 不給就不顯示新增按鈕
    createTo?: RouteLocationRaw;
    createLabel?: string;
    canDelete?: (project: T) => boolean;
    // 完全沒有專案時的提示
    emptyText?: string;
    // 顯示「擁有者」欄與擁有者搜尋（個人・建立者／群組・群組名），管理員所有專案用
    showOwner?: boolean;
    // 進入專案時額外帶的網址參數，例如 { from: "admin" }
    linkQuery?: Record<string, string>;
    // 伺服器模式：父層傳進來的已經是篩選、分頁後的結果，搜尋條件由父層（v-model:filters）拿去查
    serverSide?: boolean;
    // 伺服器模式下由父層提供所屬單位選項；不給就從 projects 算
    organizationOptions?: OrganizationOption[];
  }>(),
  {
    title: "我的專案",
    eyebrow: "工作區",
    headingTag: "h1",
    createLabel: "新增專案",
    canDelete: () => true,
    emptyText: "找不到符合的專案。",
    showOwner: false,
    linkQuery: () => ({}),
    serverSide: false,
    organizationOptions: undefined
  }
);

defineEmits<{
  delete: [project: T];
}>();

// 套用中的搜尋條件；父層用 v-model:filters 綁到網址
const filters = defineModel<ProjectFilters>("filters", { default: emptyProjectFilters });

// 搜尋列輸入中的條件，按下搜尋才套用
const cloneFilters = (value: ProjectFilters): ProjectFilters => ({ ...value, phases: [...value.phases] });
const draft = ref(cloneFilters(filters.value));
// 網址變動（例如瀏覽器上一頁）時同步回搜尋列
watch(filters, (value) => {
  draft.value = cloneFilters(value);
});
// 時間條件交給 DateConditionFilter 編輯，改完寫回 draft
const draftDates = computed<DateFilters>({
  get: () => pickDateFilters(draft.value),
  set: (dates) => {
    draft.value = { ...draft.value, ...dates };
  }
});

const handleSearch = (): void => {
  filters.value = cloneFilters(draft.value);
};

const organizationOptions = computed(
  () => props.organizationOptions ?? rankOrganizations(props.projects.map((project) => project.organization))
);

// 每個專案的狀態只算一次，列表、篩選共用
const rows = computed(() => {
  const now = new Date();
  return props.projects.map((project) => ({ project, phase: getProjectPhase(project, now) }));
});

const filteredRows = computed(() =>
  props.serverSide
    ? rows.value
    : rows.value.filter(({ project, phase }) => matchesProjectFilters(project, phase, filters.value))
);

const hasFilters = computed(() => hasProjectFilters(filters.value));

const ownerLabel = (project: T): string =>
  project.group_id ? `群組・${project.group_title ?? "（群組已刪除）"}` : `個人・${project.creator_name ?? "—"}`;

// 群組專案的草稿只有建立者看得到，標示出來；其他情況不顯示
const isGroupDraft = (project: T): boolean => Boolean(project.group_id && project.is_draft);

// 進入專案時帶著目前的搜尋條件，返回時才回得來
const projectLink = (project: T): RouteLocationRaw => ({
  name: "project-edit",
  params: { projectId: project.project_id },
  query: { ...props.linkQuery, ...filtersToQuery(filters.value) }
});
</script>

<template>
  <section class="projects list-page">
    <div class="projects__intro list-intro">
      <div>
        <p v-if="eyebrow" class="projects__eyebrow list-context">{{ eyebrow }}</p>
        <component :is="headingTag" class="projects__title list-title">{{ title }}</component>
      </div>
      <RouterLink v-if="createTo" class="list-create" :to="createTo">
        <span>＋</span> {{ createLabel }}
      </RouterLink>
    </div>

    <!-- 放在搜尋列上面的額外分頁，例如管理員的個人／群組 -->
    <slot name="before-tabs" />

    <form
      class="search-bar"
      :class="{ 'search-bar--with-owner': showOwner }"
      role="search"
      :aria-label="`搜尋${title}`"
      @submit.prevent="handleSearch"
    >
      <input v-model="draft.name" class="search-bar__input list-input" type="text" placeholder="專案名稱" aria-label="專案名稱" />
      <OrganizationCombobox v-model="draft.organization" :options="organizationOptions" placeholder="所屬單位" />
      <input
        v-if="showOwner"
        v-model="draft.owner"
        class="search-bar__input list-input"
        type="text"
        placeholder="擁有者（姓名或群組）"
        aria-label="擁有者"
      />
      <DateConditionFilter v-model="draftDates" type="month" />
      <ProjectPhaseSelect v-model="draft.phases" />
      <button class="search-bar__submit list-search" type="submit">搜尋</button>
    </form>

    <p v-if="error" class="state-message state-message--error">{{ error }}</p>
    <p v-if="loading" class="state-message">專案載入中…</p>

    <div v-else class="project-list record-list" :class="{ 'project-list--with-owner': showOwner }">
      <div class="project-list__header record-head" aria-hidden="true">
        <span>專案名稱</span>
        <span>所屬單位</span>
        <span v-if="showOwner">擁有者</span>
        <span>專案期間</span>
        <span>專案狀態</span>
        <span class="record-action-head">操作</span>
      </div>

      <article v-for="{ project, phase } in filteredRows" :key="project.project_id" class="project-row record-row">
        <div class="project-name-cell record-main">
          <RouterLink class="project-row__title record-name record-cell" :to="projectLink(project)" :title="fullTextTitle(project.name)">
            {{ truncateText(project.name) }}
          </RouterLink>
          <small v-if="isGroupDraft(project)" class="project-row__status">草稿・僅自己可見</small>
        </div>
        <span class="record-cell" data-label="所屬單位" :title="fullTextTitle(project.organization)">{{ truncateText(project.organization) }}</span>
        <span v-if="showOwner" data-label="擁有者" class="project-row__owner record-cell">
          <span :title="fullTextTitle(ownerLabel(project))">{{ truncateText(ownerLabel(project)) }}</span>
          <small v-if="project.group_id && project.creator_name" :title="fullTextTitle(project.creator_name)">
            建立者：{{ truncateText(project.creator_name) }}
          </small>
        </span>
        <span class="record-cell" data-label="專案期間">{{ formatProjectPeriod(project.begin, project.end) }}</span>
        <span class="record-cell" data-label="專案狀態">
          <ProjectPhaseBadge :phase="phase" />
        </span>
        <div class="project-row__actions record-actions">
          <button v-if="canDelete(project)" class="delete-button record-delete" type="button" @click="$emit('delete', project)">刪除</button>
        </div>
      </article>

      <p v-if="filteredRows.length === 0" class="project-list__empty record-empty">
        {{ projects.length === 0 && !hasFilters ? emptyText : "找不到符合的專案。" }}
      </p>
    </div>

    <!-- 列表下方的內容，例如分頁器 -->
    <slot name="after-list" />
  </section>
</template>

<style scoped>
.search-bar { display: grid; grid-template-columns: minmax(90px, 1.2fr) repeat(3, minmax(90px, 1fr)) auto; gap: 8px; }
.search-bar--with-owner { grid-template-columns: minmax(90px, 1.2fr) repeat(4, minmax(90px, 1fr)) auto; }
.project-list { --record-columns: minmax(0, 1.6fr) minmax(0, 1fr) 140px 100px 90px; }
.project-list--with-owner { --record-columns: minmax(0, 1.6fr) repeat(2, minmax(0, 1fr)) 140px 100px 90px; }
.project-row__owner { display: grid; gap: 4px; }
.project-row__owner small, .project-row__status { color: var(--ui-text-muted); font-size: 14px; }
.state-message { margin: 0; padding: 14px 0; color: var(--ui-text-muted); }
.state-message--error { color: var(--ui-danger); }

@container (max-width: 760px) {
  .search-bar--with-owner {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .search-bar--with-owner .search-bar__submit {
    grid-column: 1 / -1;
  }

  /* 時間欄位獨佔一列，面板放進版面裡往下推，不蓋住搜尋按鈕、也不超出畫面 */
  .search-bar--with-owner > .date-filter {
    grid-column: 1 / -1;
  }

  .search-bar--with-owner :deep(.date-filter__panel) {
    position: static;
    width: auto;
    min-width: 0;
    max-width: none;
    margin-top: -1px;
  }
}

@container (max-width: 640px) {
  .search-bar {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .search-bar__submit {
    grid-column: 1 / -1;
  }

  /* 時間欄位獨佔一列，面板放進版面裡往下推，不蓋住搜尋按鈕、也不超出畫面 */
  .search-bar > .date-filter {
    grid-column: 1 / -1;
  }

  .search-bar :deep(.date-filter__panel) {
    position: static;
    width: auto;
    min-width: 0;
    max-width: none;
    margin-top: -1px;
  }
}

</style>
