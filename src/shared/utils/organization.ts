export interface OrganizationOption {
  value: string;
  count: number;
}

// 依出現次數由多到少排序，次數相同照名稱；空白的略過
export const rankOrganizations = (values: Iterable<string | null | undefined>): OrganizationOption[] => {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const value = raw?.trim();
    if (!value) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant"))
    .map(([value, count]) => ({ value, count }));
};
