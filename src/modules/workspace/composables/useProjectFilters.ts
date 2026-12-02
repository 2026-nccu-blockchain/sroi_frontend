import { computed, type WritableComputedRef } from "vue";
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from "vue-router";

import { PROJECT_PHASES } from "@/modules/workspace/constants";
import type { ProjectFilters, ProjectListItem, ProjectPhase } from "@/modules/workspace/types/workspace.types";
import { toMonthValue } from "@/shared/utils/date";

// 搜尋條件在網址上的參數名稱；phase 可以重複（複選）
const FILTER_QUERY_KEYS = ["name", "org", "owner", "since", "until", "phase"];
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

// 從列表進入專案時帶的來源參數；在專案頁、SROI 頁之間來回都要保留，返回時才回得去
const RETURN_FROMS = ["database", "review", "admin", "admin-group"];

export const emptyProjectFilters = (): ProjectFilters => ({
  name: "",
  organization: "",
  owner: "",
  monthFrom: "",
  monthTo: "",
  phases: []
});

export const isProjectPhase = (value: unknown): value is ProjectPhase =>
  typeof value === "string" && (PROJECT_PHASES as string[]).includes(value);

const queryText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const queryMonth = (value: unknown): string => {
  const text = queryText(value);
  return MONTH_PATTERN.test(text) ? text : "";
};

export const filtersFromQuery = (query: LocationQuery): ProjectFilters => {
  const picked = ([] as unknown[]).concat(query.phase ?? []).filter(isProjectPhase);
  return {
    name: queryText(query.name),
    organization: queryText(query.org),
    owner: queryText(query.owner),
    monthFrom: queryMonth(query.since),
    monthTo: queryMonth(query.until),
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
    ["since", filters.monthFrom],
    ["until", filters.monthTo]
  ];
  for (const [key, value] of pairs) if (value.trim()) query[key] = value.trim();
  if (filters.phases.length) query.phase = [...filters.phases];
  return query;
};

export const hasProjectFilters = (filters: ProjectFilters): boolean => Object.keys(filtersToQuery(filters)).length > 0;

const includesText = (value: string | null | undefined, keyword: string): boolean =>
  Boolean(value?.toLowerCase().includes(keyword.toLowerCase()));

// 時間（台灣時間的月份）：只填起始＝開始月份在這個月之後；只填結束＝結束月份在這個月之前；都填＝期間有重疊
const matchesPeriod = (project: ProjectListItem, from: string, to: string): boolean => {
  if (!from && !to) return true;
  const begin = toMonthValue(project.begin);
  const end = toMonthValue(project.end);
  if (from && to) return begin <= to && end >= from;
  return from ? begin >= from : end <= to;
};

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
    matchesPeriod(project, filters.monthFrom, filters.monthTo) &&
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
