import type { FinancialProxy } from "./api/financialProxy.api";

const legacyMonthSuffix = /(?:\s*[（(][1-9]\d{3}[-/](?:0?[1-9]|1[0-2])[）)]|\s+[1-9]\d{3}[-/](?:0?[1-9]|1[0-2]))$/;

export const formatProxyMonth = (month: string | null | undefined): string => month?.replace("-", "/") ?? "";

export function formatProxyName(proxy: Pick<FinancialProxy, "name" | "default_exchange_rate_month">): string {
  const name = proxy.name.trim();
  const month = formatProxyMonth(proxy.default_exchange_rate_month);
  if (!month) return name;

  // 舊資料的名稱可能手動填過年月，顯示時統一使用欄位裡的資料年月。
  return `${name.replace(legacyMonthSuffix, "")}（${month}）`;
}
