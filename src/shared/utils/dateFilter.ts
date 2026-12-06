// 列表共用的時間條件：值是 "YYYY-MM" 或 "YYYY-MM-DD"（台灣時間），空字串代表不填
// 開始時間、結束時間、執行期間是三個分開的條件，符合任一個就算（含當月／當天）
export interface DateFilters {
  // 開始在這之後
  beginFrom: string;
  // 結束在這之前
  endTo: string;
  // 期間和 activeFrom～activeTo 有重疊；只填一邊就是另一邊不限
  activeFrom: string;
  activeTo: string;
}

export const emptyDateFilters = (): DateFilters => ({ beginFrom: "", endTo: "", activeFrom: "", activeTo: "" });

export const pickDateFilters = ({ beginFrom, endTo, activeFrom, activeTo }: DateFilters): DateFilters => ({
  beginFrom,
  endTo,
  activeFrom,
  activeTo
});

// begin、end 要先轉成和條件相同的格式（月份或日期），字串比較才正確
// 管理員所有專案由後端 list_all_projects 用同樣的規則篩選，改規則時兩邊都要改
export const matchesDateFilters = (begin: string, end: string, filters: DateFilters): boolean => {
  const { beginFrom, endTo, activeFrom, activeTo } = filters;
  const hasActive = Boolean(activeFrom || activeTo);
  if (!beginFrom && !endTo && !hasActive) return true;
  return (
    (Boolean(beginFrom) && begin >= beginFrom) ||
    (Boolean(endTo) && end <= endTo) ||
    (hasActive && (!activeFrom || end >= activeFrom) && (!activeTo || begin <= activeTo))
  );
};
