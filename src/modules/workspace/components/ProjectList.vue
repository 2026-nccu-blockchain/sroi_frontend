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
import DateInput from "@/shared/components/DateInput.vue";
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
  <section class="projects">
    <div class="projects__intro">
      <div>
        <p v-if="eyebrow" class="projects__eyebrow">{{ eyebrow }}</p>
        <component :is="headingTag" class="projects__title">{{ title }}</component>
      </div>
      <RouterLink v-if="createTo" class="button button--primary" :to="createTo">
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
      <input v-model="draft.name" class="search-bar__input" type="text" placeholder="專案名稱" aria-label="專案名稱" />
      <OrganizationCombobox v-model="draft.organization" :options="organizationOptions" placeholder="所屬單位" />
      <input
        v-if="showOwner"
        v-model="draft.owner"
        class="search-bar__input"
        type="text"
        placeholder="擁有者（姓名或群組）"
        aria-label="擁有者"
      />
      <div
        class="search-bar__dates"
        title="只填起始：開始月份在這個月之後；只填結束：結束月份在這個月之前；兩個都填：期間有重疊就算"
      >
        <DateInput v-model="draft.monthFrom" type="month" class="search-bar__date" placeholder="起始年月" />
        <span aria-hidden="true">～</span>
        <DateInput
          v-model="draft.monthTo"
          type="month"
          class="search-bar__date"
          :min="draft.monthFrom || undefined"
          placeholder="結束年月"
        />
      </div>
      <ProjectPhaseSelect v-model="draft.phases" />
      <button class="search-bar__submit" type="submit">搜尋</button>
    </form>

    <p v-if="error" class="state-message state-message--error">{{ error }}</p>
    <p v-if="loading" class="state-message">專案載入中…</p>

    <div v-else class="project-list" :class="{ 'project-list--with-owner': showOwner }">
      <div class="project-list__header" aria-hidden="true">
        <span>專案名稱</span>
        <span>所屬單位</span>
        <span v-if="showOwner">擁有者</span>
        <span>專案期間</span>
        <span>專案狀態</span>
        <span>操作</span>
      </div>

      <article v-for="{ project, phase } in filteredRows" :key="project.project_id" class="project-row">
        <div class="project-name-cell">
          <RouterLink class="project-row__title" :to="projectLink(project)" :title="fullTextTitle(project.name)">
            {{ truncateText(project.name) }}
          </RouterLink>
          <small v-if="isGroupDraft(project)" class="project-row__status">草稿・僅自己可見</small>
        </div>
        <span data-label="所屬單位" :title="fullTextTitle(project.organization)">{{ truncateText(project.organization) }}</span>
        <span v-if="showOwner" data-label="擁有者" class="project-row__owner">
          <span :title="fullTextTitle(ownerLabel(project))">{{ truncateText(ownerLabel(project)) }}</span>
          <small v-if="project.group_id && project.creator_name" :title="fullTextTitle(project.creator_name)">
            建立者：{{ truncateText(project.creator_name) }}
          </small>
        </span>
        <span data-label="專案期間">{{ formatProjectPeriod(project.begin, project.end) }}</span>
        <span data-label="專案狀態">
          <ProjectPhaseBadge :phase="phase" />
        </span>
        <div class="project-row__actions">
          <button v-if="canDelete(project)" class="delete-button" type="button" @click="$emit('delete', project)">刪除</button>
        </div>
      </article>

      <p v-if="filteredRows.length === 0" class="project-list__empty">
        {{ projects.length === 0 && !hasFilters ? emptyText : "找不到符合的專案。" }}
      </p>
    </div>

    <!-- 列表下方的內容，例如分頁器 -->
    <slot name="after-list" />
  </section>
</template>

<style scoped>
/* 依元件本身寬度切換版面，放在群組頁較窄的主欄裡也不會擠壞 */
.projects {
  display: grid;
  gap: 22px;
  container-type: inline-size;
}

.projects__intro {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
}

.projects__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

.projects__title {
  margin: 0;
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.04em;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 10px 18px;
  border: 1px solid #000;
  color: #000;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.button--primary {
  background: #000;
  color: #fff;
}

.button--primary:hover {
  background: #fff;
  color: #000;
}

/* 名稱、單位、狀態可以縮到 90px，年月固定寬度，群組頁較窄的主欄也能排成一列 */
.search-bar {
  display: grid;
  grid-template-columns: minmax(90px, 1.2fr) minmax(90px, 1fr) auto minmax(90px, 1fr) auto;
  gap: 8px;
}

.search-bar--with-owner {
  grid-template-columns: minmax(90px, 1.2fr) minmax(90px, 1fr) minmax(90px, 1fr) auto minmax(90px, 1fr) auto;
}

/* .search-bar__date 是 DateInput 的外層，框線畫在外層，裡面的輸入框本身無框 */
.search-bar__input,
.search-bar__date {
  box-sizing: border-box;
  min-width: 0;
  min-height: 38px;
  border: 1px solid #000;
  padding: 0 10px;
  background: #fff;
  color: #000;
  font: inherit;
  font-size: 14px;
  outline: none;
}

.search-bar__input:focus,
.search-bar__date:focus-within {
  box-shadow: inset 0 0 0 1px #000;
}

.search-bar__dates {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.search-bar__date {
  flex: none;
  width: 116px;
}

.search-bar__submit {
  min-height: 38px;
  border: 1px solid #000;
  padding: 0 20px;
  background: #000;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.search-bar__submit:hover {
  background: #fff;
  color: #000;
}

.project-list {
  border-top: 2px solid #000;
}

.project-list__header,
.project-row {
  display: grid;
  grid-template-columns: minmax(190px, 1.6fr) minmax(140px, 1fr) 150px 100px 110px;
  gap: 20px;
  align-items: center;
}

.project-list__header {
  min-height: 45px;
  border-bottom: 1px solid #000;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.project-list--with-owner .project-list__header,
.project-list--with-owner .project-row {
  grid-template-columns: minmax(190px, 1.6fr) minmax(130px, 1fr) minmax(140px, 1fr) 150px 100px 110px;
}

.project-row__owner {
  display: grid;
  gap: 4px;
}

.project-row__owner small {
  color: #666;
  font-size: 13px;
}

.project-list__header span:last-child {
  text-align: right;
}

.project-row {
  /* 固定高度、不換行，每一列高度一樣；窄版疊成多行時改回 auto */
  height: 82px;
  border-bottom: 1px solid #000;
  font-size: 14px;
  white-space: nowrap;
}

.project-row__title {
  display: block;
  color: #000;
  font-size: 17px;
  font-weight: 650;
  text-decoration: none;
}

.project-row__status {
  display: block;
  margin-top: 5px;
  color: #666;
  font-size: 14px;
  text-transform: uppercase;
}

.project-name-cell { display: grid; gap: 5px; }

.project-row__actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.delete-button {
  border: 1px solid #c00;
  padding: 6px 14px;
  background: #fff;
  color: #c00;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.delete-button:hover {
  background: #c00;
  color: #fff;
}

.state-message { margin: 0; padding: 14px 0; color: #555; }
.state-message--error { color: #a12626; }

.project-list__empty {
  margin: 0;
  padding: 40px 0;
  border-bottom: 1px solid #000;
  color: #555;
}

/* 太窄排不下一列時改成兩欄，年月和搜尋按鈕各佔一整列 */
@container (max-width: 760px) {
  .search-bar--with-owner {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .search-bar--with-owner .search-bar__dates,
  .search-bar--with-owner .search-bar__submit {
    grid-column: 1 / -1;
  }

  .search-bar--with-owner .search-bar__date {
    flex: 1;
    width: auto;
  }
}

@container (max-width: 640px) {
  .search-bar {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .search-bar__dates,
  .search-bar__submit {
    grid-column: 1 / -1;
  }

  .search-bar__date {
    flex: 1;
    width: auto;
  }
}

@container (max-width: 800px) {
  .project-list__header {
    display: none;
  }

  .project-row {
    height: auto;
    grid-template-columns: 1fr auto;
    gap: 12px 20px;
    padding: 22px 0;
  }

  /* 權重要和上面的 --with-owner 一樣，否則窄版會沿用六欄 */
  .project-list--with-owner .project-row {
    grid-template-columns: 1fr auto;
  }

  .project-name-cell {
    grid-column: 1 / -1;
  }

  .project-row > span::before {
    content: attr(data-label) " — ";
    color: #777;
  }
}

@container (max-width: 520px) {
  .projects__intro {
    align-items: stretch;
    flex-direction: column;
  }

  .button {
    width: 100%;
  }
}
</style>
