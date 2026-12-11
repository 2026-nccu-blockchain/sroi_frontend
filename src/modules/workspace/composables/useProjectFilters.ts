import { computed, type WritableComputedRef } from "vue";
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from "vue-router";

import { PROJECT_PHASES } from "@/modules/workspace/constants";
import type { ProjectFilters, ProjectListItem, ProjectPhase } from "@/modules/workspace/types/workspace.types";
import { toMonthValue } from "@/shared/utils/date";
import { emptyDateFilters, matchesDateFilters, type DateFilters } from "@/shared/utils/dateFilter";

// 搜尋條件在網址上的參數名稱；phase 可以重複（複選）
// since、until 是舊版的時間參數，讀取時轉成新條件，寫回網址時會被清掉
const FILTER_QUERY_KEYS = ["name", "org", "owner", "begin", "end", "active_from", "active_to", "since", "until", "phase"];
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

// 從列表進入專案時帶的來源參數；在專案頁、SROI 頁之間來回都要保留，返回時才回得去
const RETURN_FROMS = ["database", "review", "admin", "admin-group"];

export const emptyProjectFilters = (): ProjectFilters => ({
  name: "",
  organization: "",
  owner: "",
  ...emptyDateFilters(),
  phases: []
});

export const isProjectPhase = (value: unknown): value is ProjectPhase =>
  typeof value === "string" && (PROJECT_PHASES as string[]).includes(value);

const queryText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const queryMonth = (value: unknown): string => {
  const text = queryText(value);
  return MONTH_PATTERN.test(text) ? text : "";
};

// 舊版網址只有 since、until：只給 since 是之後開始、只給 until 是之前結束、兩個都給是期間有重疊
const dateFiltersFromQuery = (query: LocationQuery): DateFilters => {
  const dates = {
    beginFrom: queryMonth(query.begin),
    endTo: queryMonth(query.end),
    activeFrom: queryMonth(query.active_from),
    activeTo: queryMonth(query.active_to)
  };
  if (Object.values(dates).some(Boolean)) return dates;
  const since = queryMonth(query.since);
  const until = queryMonth(query.until);
  if (since && until) return { ...dates, activeFrom: since, activeTo: until };
  return { ...dates, beginFrom: since, endTo: until };
};

export const filtersFromQuery = (query: LocationQuery): ProjectFilters => {
  const picked = ([] as unknown[]).concat(query.phase ?? []).filter(isProjectPhase);
  return {
    name: queryText(query.name),
    organization: queryText(query.org),
    owner: queryText(query.owner),
    ...dateFiltersFromQuery(query),
    // 去掉重複並照固定順序排
    phases: PROJECT_PHASES.filter((phase) => picked.includes(phase))
  };
};

// 空的條件不放進網址
export const filtersToQuery = (filters: ProjectFilters): LocationQueryRaw => {
  const query: LocationQueryRaw = {};
  const pairs: [string, string][] = [
    ["name", filters.name],
    ["org", filters.organization],
    ["owner", filters.owner],
    ["begin", filters.beginFrom],
    ["end", filters.endTo],
    ["active_from", filters.activeFrom],
    ["active_to", filters.activeTo]
  ];
  for (const [key, value] of pairs) if (value.trim()) query[key] = value.trim();
  if (filters.phases.length) query.phase = [...filters.phases];
  return query;
};

export const hasProjectFilters = (filters: ProjectFilters): boolean => Object.keys(filtersToQuery(filters)).length > 0;

const includesText = (value: string | null | undefined, keyword: string): boolean =>
  Boolean(value?.toLowerCase().includes(keyword.toLowerCase()));


// 前端篩選用（我的專案、群組專案）；管理員所有專案由後端 list_all_projects 用同樣的規則篩選，改規則時兩邊都要改
export const matchesProjectFilters = (
  project: ProjectListItem,
  phase: ProjectPhase,
  filters: ProjectFilters
): boolean => {
  const name = filters.name.trim();
  const organization = filters.organization.trim();
  const owner = filters.owner.trim();
  return (
    (!name || includesText(project.name, name)) &&
    (!organization || includesText(project.organization, organization)) &&
    (!owner || includesText(project.creator_name, owner) || includesText(project.group_title, owner)) &&
    // 時間以台灣時間的月份比對
    matchesDateFilters(toMonthValue(project.begin), toMonthValue(project.end), filters) &&
    (!filters.phases.length || filters.phases.includes(phase))
  );
};

export const projectReturnQuery = (query: LocationQuery): LocationQueryRaw => {
  const keep = (key: string): Record<string, string> => {
    const value = query[key];
    return typeof value === "string" && value ? { [key]: value } : {};
  };
  return {
    ...filtersToQuery(filtersFromQuery(query)),
    ...(typeof query.from === "string" && RETURN_FROMS.includes(query.from) ? { from: query.from } : {}),
    // 管理員所有專案的個人／群組分頁、頁碼
    ...(query.from === "admin" ? { ...keep("scope"), ...keep("page") } : {})
  };
};

// 搜尋條件存在網址，從專案頁返回、重新整理都會保留；條件一變就回到第 1 頁
export const useProjectFilters = (): WritableComputedRef<ProjectFilters> => {
  const route = useRoute();
  const router = useRouter();

  return computed({
    get: () => filtersFromQuery(route.query),
    set: (filters) => {
      const rest = Object.fromEntries(
        Object.entries(route.query).filter(([key]) => key !== "page" && !FILTER_QUERY_KEYS.includes(key))
      );
      void router.replace({ query: { ...rest, ...filtersToQuery(filters) } });
    }
  });
};
