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
// 群組名稱、組長、描述、期間固定四欄，不同意分頁再加原因欄
const dataColumns = computed(() => 4 + Number(showReason.value));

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
  <section class="groups">
    <div class="groups__intro">
      <div>
        <p class="groups__eyebrow">{{ eyebrow }}</p>
        <h1>{{ title }}</h1>
      </div>
      <RouterLink v-if="canCreate" class="button button--primary" to="/workspace/groups/new">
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
      <input v-model="draft.name" class="search-bar__input" type="text" placeholder="群組名稱" aria-label="群組名稱" />
      <input v-model="draft.leader" class="search-bar__input" type="text" placeholder="組長名稱" aria-label="組長名稱" />
      <DateConditionFilter v-model="draftDates" type="date" />
      <button class="search-bar__submit" type="submit">搜尋</button>
    </form>

    <div
      class="group-list"
      :class="{ 'group-list--with-reason': showReason, 'group-list--with-action': showAction }"
      :style="{ '--data-columns': dataColumns }"
    >
      <div class="group-list__header" aria-hidden="true">
        <span>群組名稱</span>
        <span>組長</span>
        <span>群組描述</span>
        <span v-if="showReason">不同意原因</span>
        <span class="group-list__period">期間</span>
        <span v-if="showAction" />
      </div>

      <article v-for="{ group, to } in rows" :key="group.group_id" class="group-row">
        <RouterLink v-if="to" class="group-row__title" :to="to" :title="fullTextTitle(group.title)">
          {{ truncateText(group.title) }}
        </RouterLink>
        <span v-else class="group-row__title group-row__title--static" :title="fullTextTitle(group.title)">
          {{ truncateText(group.title) }}
        </span>
        <span data-label="組長" class="group-row__leaders" :title="leaderNames(group)">{{ leaderSummary(group) }}</span>
        <span data-label="群組描述" :title="previewTitle(group.desc)">{{ truncateText(group.desc) }}</span>
        <span v-if="showReason" data-label="不同意原因" class="reason" :title="fullTextTitle(group.reason)">
          {{ group.reason ? truncateText(group.reason) : "—" }}
        </span>
        <span data-label="期間" class="group-list__period">{{ formatTaipeiDate(group.begin) }} — {{ formatTaipeiDate(group.end) }}</span>
        <div v-if="showAction" class="group-row__action">
          <button class="button button--danger" type="button" @click="emit('delete', group)">刪除</button>
        </div>
      </article>

      <p v-if="rows.length === 0" class="group-list__empty">找不到符合的群組。</p>
    </div>
  </section>
</template>

<style scoped>
.groups {
  display: grid;
  gap: 22px;
}

.groups__intro {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
}

.groups__eyebrow {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.15em;
}

h1 {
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

.tab-bar {
  display: flex;
  gap: 8px;
}

.tab-bar__item {
  border: 1px solid #000;
  padding: 8px 16px;
  background: transparent;
  color: #000;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.tab-bar__item--active {
  background: #000;
  color: #fff;
}

.tab-bar__count {
  margin-left: 6px;
  font-size: 14px;
  opacity: 0.7;
}

.search-bar {
  display: grid;
  grid-template-columns: minmax(120px, 1.2fr) minmax(120px, 1fr) minmax(120px, 1fr) auto;
  gap: 8px;
}

.search-bar__input {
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

.search-bar__input:focus {
  box-shadow: inset 0 0 0 1px #000;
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

.reason {
  color: #c00;
}

.group-list {
  border-top: 2px solid #000;
}

/* 欄數由 --data-columns 決定（建立者、不同意原因是選配欄位）；刪除按鈕另佔一欄 auto */
.group-list__header,
.group-row {
  display: grid;
  grid-template-columns: repeat(var(--data-columns, 3), minmax(140px, 1fr));
  gap: 20px;
  align-items: center;
}

/* 放在 min-width 裡，才不會蓋掉手機版的 1fr auto */
@media (min-width: 841px) {
  .group-list--with-action .group-list__header,
  .group-list--with-action .group-row {
    grid-template-columns: repeat(var(--data-columns, 3), minmax(140px, 1fr)) auto;
  }
}

.group-list__header {
  min-height: 45px;
  border-bottom: 1px solid #000;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.group-list__period {
  text-align: right;
}

/* 固定高度、不換行，每一列高度一樣；手機版疊成多行時改回 auto */
.group-row {
  height: 56px;
  border-bottom: 1px solid #000;
  font-size: 14px;
  white-space: nowrap;
}

.group-row__title {
  border: 0;
  padding: 0;
  background: transparent;
  color: #000;
  font: inherit;
  font-size: 17px;
  font-weight: 650;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.group-row__title:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.group-row__title--static,
.group-row__title--static:hover {
  text-decoration: none;
  cursor: default;
}

/* 組長名字不截斷，超過欄寬就在欄位內橫向捲動，不撐開整列 */
.group-row__leaders {
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: thin;
}

.group-row__action {
  justify-self: end;
}

.button--danger {
  min-height: 36px;
  padding: 6px 14px;
  border-color: #c00;
  background: #fff;
  color: #c00;
}

.button--danger:hover {
  background: #c00;
  color: #fff;
}

.group-list__empty {
  margin: 0;
  padding: 24px 0;
  border-bottom: 1px solid #000;
  color: #555;
}

@media (max-width: 840px) {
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

  .group-list__header {
    display: none;
  }

  /* 兩欄平分寬度，內容太長時不撐出畫面：組長欄橫向捲動，其他欄用「…」 */
  .group-row {
    height: auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 16px;
    padding: 14px 0;
  }

  .group-row > span:not(.group-row__leaders):not(.group-row__title) {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* 期間較長，獨佔一列才不會被截斷 */
  .group-row > .group-list__period {
    grid-column: 1 / -1;
    text-align: left;
  }

  .group-row__title {
    grid-column: 1 / -1;
  }

  .group-row > span::before {
    content: attr(data-label) " — ";
    color: #777;
  }
}
</style>
