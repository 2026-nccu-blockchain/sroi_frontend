export const titleCase = (value: string): string => {
  return value
    .split(" ")
    .map((part: string) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
};

export const formatFileSize = (size: number): string =>
  size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(size / 1024)} KB`;

const decimalFormatter = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 3 });

export const formatDecimal = (value: number | string): string => decimalFormatter.format(Number(value));

// 列表欄位統一的最大字數
export const LIST_TEXT_MAX = 10;

// 超過 max 個字就截斷加「…」；用 Array.from 逐字計算，中英文、emoji 都算一個字
export const truncateText = (text: string | null | undefined, max = LIST_TEXT_MAX): string => {
  const chars = Array.from(text ?? "");
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : chars.join("");
};

// 長文字（例如描述）的滑鼠提示：有被截斷才顯示，但最多顯示 previewMax 個字，超過一樣接「…」
export const LIST_TITLE_PREVIEW_MAX = 50;
export const previewTitle = (
  text: string | null | undefined,
  max = LIST_TEXT_MAX,
  previewMax = LIST_TITLE_PREVIEW_MAX
): string | undefined => (Array.from(text ?? "").length > max ? truncateText(text, previewMax) : undefined);

// 有被截斷才回傳完整文字當作滑鼠提示，沒截斷就不顯示提示
export const fullTextTitle = (text: string | null | undefined, max = LIST_TEXT_MAX): string | undefined =>
  Array.from(text ?? "").length > max ? (text ?? "") : undefined;
