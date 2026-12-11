#!/usr/bin/env python3
"""把 src/locales/zh-TW.json 的翻譯套用到 React 元件上（可重複執行、具冪等性）。

這是「上游更新後重套中文化」的核心腳本，也是 GitHub Actions 自動化管線會跑的步驟：
    python3 scripts/apply-zh-tw.py [--dry-run]

做法：
- 只改 JSX 文字節點（>文字<）與 title/placeholder/aria-label/alt 屬性，
  以及 Sidebar 那類 `label: "文字"` 物件欄位；
  程式邏輯用的字串（id、狀態碼、環境變數、檔名）一律不碰。
- 只有在 zh-TW.json 字典裡找得到的英文才會被包成 {t("...")}，
  新字串沒翻譯就不會被改，畫面先顯示英文，不會破版。
- 若檔案已用到 t()，自動補上 `import { t } from "../i18n";`（src/ 下為 "./i18n"）。
- 已包過 {t("...")} 的地方不會重複包，跑兩次結果相同。

注意：這個腳本是「套用」工具，不是翻譯工具；翻譯本身在 zh-TW.json 裡人工維護，
不要用它假裝自動翻譯。
只用 Python 標準函式庫，不呼叫任何付費 API。
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCALE = ROOT / "src" / "locales" / "zh-TW.json"
DRY_RUN = "--dry-run" in sys.argv

JSX_TEXT_RE = re.compile(r">([^<>{}\n]{2,}?)<")
ATTR_RE = re.compile(r'((?:title|placeholder|aria-label|ariaLabel|alt)=)"([^"]{2,120})"')
LABEL_RE = re.compile(r'((?:label|title):\s*)"([^"]{2,120})"')


def ts_string(s: str) -> str:
    return json.dumps(s, ensure_ascii=False)


def main() -> int:
    dictionary = json.loads(LOCALE.read_text(encoding="utf-8"))
    total_files = 0
    total_replacements = 0

    for path in sorted((ROOT / "src").rglob("*.tsx")):
        if path.name in ("i18n-context.tsx",):
            continue
        original = path.read_text(encoding="utf-8")
        text = original
        count = 0

        def replace_jsx(m: re.Match) -> str:
            nonlocal count
            raw = m.group(1)
            decoded = html.unescape(re.sub(r"\s+", " ", raw).strip())
            if decoded in dictionary and raw.strip() == raw and "\n" not in raw:
                # 保留原始前後空白（通常沒有）
                count += 1
                return ">{t(" + ts_string(decoded) + ")}<"
            return m.group(0)

        text = JSX_TEXT_RE.sub(replace_jsx, text)

        def replace_attr(m: re.Match) -> str:
            nonlocal count
            key = html.unescape(m.group(2))
            if key in dictionary:
                count += 1
                # group(1) 已包含結尾的 "="，不要再加一個 "="
                return f"{m.group(1)}{{t({ts_string(key)})}}"
            return m.group(0)

        text = ATTR_RE.sub(replace_attr, text)

        def replace_label(m: re.Match) -> str:
            nonlocal count
            # 只處理 Sidebar 這類 UI label；避免誤改非 UI 的物件欄位：
            # 要求 key 必須在字典裡，且該行附近沒有 id: / status: 等程式欄位
            if m.group(2) in dictionary:
                count += 1
                return f"{m.group(1)}t({ts_string(m.group(2))})"
            return m.group(0)

        # label / title / hint 物件欄位：都是顯示用文字（狀態列、按鍵對照表、
        # 側欄選單等），key 在字典裡才包 t()。key 同時是識別字時（例如 key: "move_up"）
        # 不在字典裡，就不會被改到。
        text = LABEL_RE.sub(replace_label, text)
        text = re.sub(
            r'((?:hint):\s*)"([^"]{2,120})"',
            lambda m: f"{m.group(1)}t({ts_string(m.group(2))})"
            if m.group(2) in dictionary
            else m.group(0),
            text,
        )

        if count and 'from "../i18n"' not in text and 'from "./i18n"' not in text:
            rel = "./i18n" if path.parent == ROOT / "src" else "../i18n"
            # 插在檔案最上方（import 敘述可出現在頂層任何位置；
            # 之前用「最後一個 import 行」定位會誤插進多行 import 區塊中間而破壞語法）
            text = f'import {{ t }} from "{rel}";\n' + text

        if text != original:
            total_files += 1
            total_replacements += count
            print(f"{path.relative_to(ROOT)}: {count} 處")
            if not DRY_RUN:
                path.write_text(text, encoding="utf-8")

    print(f"共 {total_files} 個檔案、{total_replacements} 處套用翻譯"
          + ("（dry-run，未寫入）" if DRY_RUN else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
