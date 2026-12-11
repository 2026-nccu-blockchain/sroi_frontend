import type { StakeholderDraft } from "../types/workspace.types";

export const totalCostsTwd = (costs: StakeholderDraft["costs"]): number | null => {
  let total = 0;
  for (const cost of costs) {
    if (cost.currency !== "TWD" && cost.exchange_rate === null) return null;
    total += cost.price * cost.quantity * Number(cost.exchange_rate ?? 1);
  }
  return total;
};
