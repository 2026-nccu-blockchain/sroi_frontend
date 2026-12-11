export { formatDecimal as formatExchangeRate } from "@/shared/utils/format";

const taipeiMonthFormatter = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "numeric"
});

export const lastCompletedExchangeMonth = (): string => {
  const parts = taipeiMonthFormatter.formatToParts();
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
};
