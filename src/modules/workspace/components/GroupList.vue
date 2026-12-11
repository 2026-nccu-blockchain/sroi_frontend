<script setup lang="ts">
import { computed, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";

import { GROUP_BUCKET_LABELS, GROUP_BUCKETS } from "@/modules/workspace/constants";
import type { Group, GroupBucketKey, GroupBuckets } from "@/modules/workspace/types/workspace.types";
import DateConditionFilter from "@/shared/components/DateConditionFilter.vue";
import { formatTaipeiDate, toDateValue } from "@/shared/utils/date";
import { emptyDateFilters, matchesDateFilters, pickDateFilters, type DateFilters } from "@/shared/utils/dateFilter";
import { fullTextTitle, previewTitle, truncateText } from "@/shared/utils/format";

const props = withDefaults(
  defineProps<{
    groups: GroupBuckets;
    title: string;
    eyebrow?: string;
    // 回傳 null 表示這一列不能點
    linkTo: (group: Group, bucket: GroupBucketKey) => RouteLocationRaw | null;
    canCreate?: boolean;
    // 哪些分頁的最右邊要顯示刪除按鈕
    deletableBuckets?: GroupBucketKey[];
  }>(),
  { eyebrow: "工作區", canCreate: false, deletableBuckets: () => [] }
);

const emit = defineEmits<{ delete: [group: Group] }>();

// 父層可以用 v-model:tab 綁到網址，不綁就只存在元件內
const activeTab = defineModel<GroupBucketKey>("tab", { default: "verified" });

// 列表一定完整顯示最早加入的兩位組長（名字不截斷，太長就在欄位內橫向捲動），其他用「…」表示；搜尋時全部組長都會比對
const VISIBLE_LEADER_COUNT = 2;

// 搜尋條件：輸入中的是 draft，按下搜尋才套用到 applied；切換分頁時保留
// 時間條件是 "YYYY-MM-DD"（台灣時間）
interface GroupFilters extends DateFilters {
  name: string;
  leader: string;
}
const emptyFilters = (): GroupFilters => ({ name: "", leader: "", ...emptyDateFilters() });
const draft = ref(emptyFilters());
const applied = ref(emptyFilters());
const handleSearch = (): void => {
  applied.value = { ...draft.value };
};

// 時間條件交給 DateConditionFilter 編輯，改完寫回 draft
const draftDates = computed<DateFilters>({
  get: () => pickDateFilters(draft.value),
  set: (dates) => {
    draft.value = { ...draft.value, ...dates };
  }
});

const includesText = (value: string | null | undefined, keyword: string): boolean =>
  Boolean(value?.toLowerCase().includes(keyword.toLowerCase()));


const matches = (group: Group): boolean => {
  const name = applied.value.name.trim();
  const leader = applied.value.leader.trim();
  return (
    (!name || includesText(group.title, name)) &&
    (!leader || (group.leaders ?? []).some((user) => includesText(user.name, leader))) &&
    // 時間以台灣時間的日期比對，和專案搜尋相同規則
    matchesDateFilters(toDateValue(group.begin), toDateValue(group.end), applied.value)
  );
};

const showReason = computed(() => activeTab.value === "unverified");
const showAction = computed(() => props.deletableBuckets.includes(activeTab.value));

const rows = computed(() =>
  props.groups[activeTab.value]
    .filter(matches)
    .map((group) => ({ group, to: props.linkTo(group, activeTab.value) }))
);

// 超過兩位才需要滑鼠提示列出全部組長
const leaderNames = (group: Group): string | undefined => {
  const leaders = group.leaders ?? [];
  return leaders.length > VISIBLE_LEADER_COUNT ? leaders.map((user) => user.name).join("、") : undefined;
};
const leaderSummary = (group: Group): string => {
  const leaders = group.leaders ?? [];
  if (!leaders.length) return "—";
  const shown = leaders
    .slice(0, VISIBLE_LEADER_COUNT)
    .map((user) => user.name)
    .join("、");
  return leaders.length > VISIBLE_LEADER_COUNT ? `${shown}…` : shown;
};
</script>

<template>
  <section class="groups list-page">
    <div class="groups__intro list-intro">
      <div>
        <p class="groups__eyebrow list-context">{{ eyebrow }}</p>
        <h1 class="list-title">{{ title }}</h1>
      </div>
      <RouterLink v-if="canCreate" class="list-create" to="/workspace/groups/new">
        <span>＋</span> 新增群組
      </RouterLink>
    </div>

    <div class="tab-bar" role="tablist">
      <button
        v-for="key in GROUP_BUCKETS"
        :key="key"
        type="button"
        class="tab-bar__item"
        :class="{ 'tab-bar__item--active': activeTab === key }"
        role="tab"
        :aria-selected="activeTab === key"
        @click="activeTab = key"
      >
        {{ GROUP_BUCKET_LABELS[key] }}
        <span class="tab-bar__count">{{ groups[key].length }}</span>
      </button>
    </div>

    <form class="search-bar" role="search" :aria-label="`搜尋${title}`" @submit.prevent="handleSearch">
      <input v-model="draft.name" class="search-bar__input list-input" type="text" placeholder="群組名稱" aria-label="群組名稱" />
      <input v-model="draft.leader" class="search-bar__input list-input" type="text" placeholder="組長名稱" aria-label="組長名稱" />
      <DateConditionFilter v-model="draftDates" type="date" />
      <button class="search-bar__submit list-search" type="submit">搜尋</button>
    </form>

    <div
      class="group-list record-list"
      :class="{ 'group-list--with-reason': showReason, 'group-list--with-action': showAction }"
    >
      <div class="group-list__header record-head" aria-hidden="true">
        <span>群組名稱</span>
        <span>組長</span>
        <span>群組描述</span>
        <span v-if="showReason">不同意原因</span>
        <span class="group-list__period">期間</span>
        <span v-if="showAction" class="record-action-head">操作</span>
      </div>

      <article v-for="{ group, to } in rows" :key="group.group_id" class="group-row record-row">
        <div class="record-main">
          <RouterLink v-if="to" class="group-row__title record-name record-cell" :to="to" :title="fullTextTitle(group.title)">
            {{ truncateText(group.title) }}
          </RouterLink>
          <span v-else class="group-row__title record-name record-cell" :title="fullTextTitle(group.title)">
            {{ truncateText(group.title) }}
          </span>
        </div>
        <span data-label="組長" class="group-row__leaders record-cell" :title="leaderNames(group)">{{ leaderSummary(group) }}</span>
        <span class="record-cell" data-label="群組描述" :title="previewTitle(group.desc)">{{ truncateText(group.desc) }}</span>
        <span v-if="showReason" data-label="不同意原因" class="reason record-cell" :title="fullTextTitle(group.reason)">
          {{ group.reason ? truncateText(group.reason) : "—" }}
        </span>
        <span data-label="期間" class="group-list__period record-cell record-wide">{{ formatTaipeiDate(group.begin) }} — {{ formatTaipeiDate(group.end) }}</span>
        <div v-if="showAction" class="group-row__action record-actions">
          <button class="record-delete" type="button" @click="emit('delete', group)">刪除</button>
        </div>
      </article>

      <p v-if="rows.length === 0" class="group-list__empty record-empty">找不到符合的群組。</p>
    </div>
  </section>
</template>

<style scoped>
.tab-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.tab-bar__item { min-height: 38px; padding: 7px 12px; border: 1px solid var(--ui-border); background: var(--ui-panel); color: var(--ui-text); font: inherit; font-size: 14px; font-weight: 700; }
.tab-bar__item--active { border-color: var(--ui-action); background: var(--ui-action); color: #fff; }
.tab-bar__count { margin-inline-start: 4px; font-weight: 500; }
.search-bar { display: grid; grid-template-columns: minmax(110px, 1.2fr) repeat(2, minmax(110px, 1fr)) auto; gap: 8px; }
.group-list { --group-metadata: minmax(0, 1fr) minmax(0, 1fr); --record-columns: minmax(0, 1.6fr) var(--group-metadata) 190px; }
.group-list--with-reason { --group-metadata: repeat(3, minmax(0, 1fr)); }
.group-list--with-action { --record-columns: minmax(0, 1.6fr) var(--group-metadata) 190px 90px; }
.group-row__leaders { overflow-x: auto; scrollbar-width: thin; }
.reason { color: var(--ui-danger); }

@container (max-width: 640px) {
  .search-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .search-bar__submit, .search-bar > .date-filter { grid-column: 1 / -1; }
  .search-bar :deep(.date-filter__panel) {
    position: static;
    width: auto;
    min-width: 0;
    max-width: none;
    margin-top: -1px;
  }
}

@container (max-width: 520px) {
  .tab-bar__item { min-height: 44px; }
}
</style>
