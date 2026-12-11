#!/usr/bin/env python3
"""列出新版原始碼裡缺繁體中文翻譯的英文 key。

用法（在 repo 根目錄）：
    python3 scripts/check-missing-zh-tw.py [--output missing-translations.md]

原理：
- 從 src/**/*.tsx 抽取 JSX 文字節點與 title/placeholder/aria-label，
  再抽取程式碼裡所有 t("...") 的呼叫參數（這些就是已接上 i18n 的 key）。
- 與 src/locales/zh-TW.json 的 key 比對，列出「有在畫面上、但字典裡沒有」的 key。
- 缺翻譯的 key 不會讓程式破版：i18n.t() 會自動 fallback 回英文原文顯示，
  這份清單只是供人工補翻用；不要假裝機器能全自動翻好。
- 同時列出字典裡已無人使用的 key（上游刪掉的字串），供清理參考。

結束碼：有缺翻譯時回傳 1（方便 GitHub Actions 判斷），否則回傳 0。
只用 Python 標準函式庫，不需安裝任何套件，不呼叫任何付費 API。
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCALE = ROOT / "src" / "locales" / "zh-TW.json"

JSX_TEXT_RE = re.compile(r">([^<>{}\n]{2,}?)<")
ATTR_RE = re.compile(r'(?:title|placeholder|aria-label|ariaLabel|alt)=["\']([^"\']{2,120})["\']')
T_CALL_RE = re.compile(r'\bt\(\s*"((?:[^"\\]|\\.)*)"')

# 明顯不是 UI 文字的東西：程式碼、路徑、副檔名、環境變數、純數字/符號
SKIP_RE = re.compile(
    r"^(?:[A-Z_]{3,}=[^\s]*|\S+\.(dll|asi|exe|json|ini|bin|csv|log|md)|\S+\\[^\s]*"
    r"|https?://\S+|%[A-Z_]+%|v\d+\.\d+.*|\d+[%x]|.*&&.*|.*\|\|.*)$"
)


def is_ui_text(s: str) -> bool:
    s = s.strip()
    if len(s) < 2 or len(s) > 200:
        return False
    if not re.search(r"[A-Za-z]{2,}", s):
        return False
    if SKIP_RE.match(s):
        return False
    if re.search(r"[=;{}()\[\]]", s):
        return False
    # 排除程式片段：開頭不是字母、含 < > $ # --、副檔名、路徑、指令旗標
    if not s[0].isalpha():
        return False
    if re.search(r"[<>$#]|--|\\|\.dll|\.asi|\.exe|\.json|\.ini", s, re.I):
        return False
    if re.search(r"\b(v\d+\.\d+|LARP_|VICTORY_|MINIVI_|DXGI_|D3D12)", s):
        return False
    return True


def extract() -> set[str]:
    found: set[str] = set()
    for path in sorted((ROOT / "src").rglob("*.tsx")):
        if path.name in ("i18n-context.tsx",):
            continue
        text = path.read_text(encoding="utf-8")
        for m in JSX_TEXT_RE.finditer(text):
            s = html.unescape(re.sub(r"\s+", " ", m.group(1)).strip())
            if is_ui_text(s):
                found.add(s)
        for m in ATTR_RE.finditer(text):
            s = html.unescape(m.group(1).strip())
            if is_ui_text(s):
                found.add(s)
        for m in T_CALL_RE.finditer(text):
            found.add(json.loads(f'"{m.group(1)}"'))
    return found


def main() -> int:
    out_path = None
    args = sys.argv[1:]
    if "--output" in args:
        out_path = Path(args[args.index("--output") + 1])

    dictionary = json.loads(LOCALE.read_text(encoding="utf-8"))
    used = extract()
    missing = sorted(s for s in used if s not in dictionary)
    unused = sorted(k for k in dictionary if k not in used)

    print(f"畫面上 / t() 使用中的英文 key：{len(used)} 個")
    print(f"zh-TW.json 已翻譯：{len(dictionary)} 個")
    print(f"缺翻譯（會先以英文顯示）：{len(missing)} 個")
    print(f"已翻譯但尚未接上 t()（多為 Toast／動態訊息／JS 字串，仍顯示英文）：{len(unused)} 個")
    for s in missing:
        print(f"  MISSING: {s}")
    for s in unused:
        print(f"  UNUSED: {s}")

    if out_path:
        lines = ["# 缺翻譯清單（自動產生，請人工補翻）\n"]
        lines.append(
            "以下英文 key 在新版畫面上有出現，但 `src/locales/zh-TW.json` 裡還沒有對應的繁體中文。\n"
            "在補翻之前，這些字串會先以英文顯示，不會破版。補翻方式：把翻譯加進該 JSON 檔，\n"
            "再跑 `python3 scripts/apply-zh-tw.py` 重新套用、重新編譯即可。\n"
        )
        if missing:
            lines.append("## 缺翻譯\n")
            lines += [f"- {s}\n" for s in missing]
        else:
            lines.append("沒有缺翻譯，全部字串都已有繁體中文。\n")
        if unused:
            lines.append("\n## 已翻譯但尚未接上 t() 的 key\n")
            lines.append("這些字串已有繁中翻譯，但程式碼裡仍是 JS 字串而非 t() 呼叫，所以畫面仍顯示英文；\n要讓它們顯示中文，需再把對應的程式碼改成 t()（見 README_ZH-TW.md「覆蓋範圍」一節）。\n")
            lines += [f"- {s}\n" for s in unused]
        out_path.write_text("".join(lines), encoding="utf-8")
        print(f"已寫出：{out_path}")

    return 1 if missing else 0


if __name__ == "__main__":
    raise SystemExit(main())
