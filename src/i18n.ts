// MiniXS Launcher — 繁體中文 i18n 核心
//
// 設計原則（可持續更新）：
// 1. 所有翻譯集中在單一檔案 src/locales/zh-TW.json，key 就是英文原文，
//    value 是繁體中文。程式碼裡不散落中文，新增字串時只要在該 JSON 補一筆。
// 2. 上游更新後若出現新英文 key，t() 會自動 fallback 回英文原文顯示，
//    不會破版、不會出現空白，之後再補翻即可。
// 3. 預設語言 zh-TW，使用者可在 Settings → 語言 切換為 English，
//    選擇存在 localStorage（key: minixs-language），重開仍有效。
// 4. t() 是純函式、讀取模組層級的 currentLanguage；語言切換時由
//    LanguageProvider（src/i18n-context.tsx）觸發整棵 React 樹重新渲染，
//    所以各元件直接 import { t } 就能用，不必每個元件都掛 hook。
import zhTW from "./locales/zh-TW.json";

export type Language = "zh-TW" | "en";

export const LANGUAGES: { id: Language; label: string; nativeLabel: string }[] = [
  { id: "zh-TW", label: "Traditional Chinese", nativeLabel: "繁體中文（台灣）" },
  { id: "en", label: "English", nativeLabel: "English" },
];

export const DEFAULT_LANGUAGE: Language = "zh-TW";
const STORAGE_KEY = "minixs-language";

const DICT: Record<string, string> = zhTW as Record<string, string>;

function loadInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "zh-TW" || saved === "en") return saved;
  } catch {
    // localStorage 不可用時（例如測試環境）直接用預設
  }
  return DEFAULT_LANGUAGE;
}

let currentLanguage: Language =
  typeof window === "undefined" ? DEFAULT_LANGUAGE : loadInitialLanguage();

const listeners = new Set<() => void>();

export function getLanguage(): Language {
  return currentLanguage;
}

export function setLanguage(lang: Language): void {
  if (lang !== "zh-TW" && lang !== "en") return;
  currentLanguage = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // 忽略寫入失敗
  }
  listeners.forEach((fn) => fn());
}

export function onLanguageChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 插值：t("Hello {name}", { name: "Gao" })；也支援字典裡 ${var} 形式的 key，
 *  例如 t("${selectedGpu.name} does not support...", { "selectedGpu.name": "RTX 5080" })。
 *  先換 ${var} 再換 {var}，避免 ${var} 換完留下殘留的 $。 */
export function t(source: string, vars?: Record<string, string | number>): string {
  let out = source;
  if (currentLanguage === "zh-TW") {
    out = DICT[source] ?? source;
  }
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.split(`\${${k}}`).join(String(v));
      out = out.split(`{${k}}`).join(String(v));
    }
  }
  return out;
}

/** 工具：給更新檢查腳本用 — 列出目前字典裡的 key 數量 */
export function zhTwKeyCount(): number {
  return Object.keys(DICT).length;
}
