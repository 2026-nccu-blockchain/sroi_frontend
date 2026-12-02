import { ref } from "vue";

import { getPendingEnrollments } from "@/modules/admin/api/admin.api";

// 側邊欄「在學驗證」的待審人數；所有頁面共用同一份，審核後呼叫 refresh 更新
const count = ref(0);
let loading: Promise<void> | null = null;

// 同時有多個地方要更新時只發一次請求；失敗就維持原本的數字，不影響頁面
const refresh = (): Promise<void> => {
  loading ??= getPendingEnrollments()
    .then((response) => {
      count.value = response.users.length;
    })
    .catch(() => undefined)
    .finally(() => {
      loading = null;
    });
  return loading;
};

const setCount = (value: number): void => {
  count.value = value;
};

export const usePendingEnrollmentCount = () => ({ count, refresh, setCount });
