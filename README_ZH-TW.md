# MiniXS Launcher 繁體中文版（zh-TW）

> 基於上游 **Androtim/MiniXS-Launcher v0.2.17**（commit `5c81ea2`，分支 `zh-tw-v0.2.17`）
> 對應 MiniXS v2.1.1。授權 GPL-3.0-or-later，與上游相同。
> 這不是官方版，是社群繁中翻譯版；遊戲本體的語言仍由遊戲本身決定。

## 結論先說

- **已完成**：完整繁中翻譯字典（1,725 條）、真正的 i18n 架構、設定頁語言切換（預設繁中，可切回英文）、前端編譯驗證通過。
- **未完成**：**沒有產出 Windows 中文版 exe**。這台 Linux VM 上沒有 Rust、無法跑 Tauri Windows 建置，也沒有 GitHub 帳號可以跑 Actions。Windows exe 必須在 Windows 上編（下面有步驟），或在 GitHub fork 上跑自動化管線產生。
- **不要用啟動器內建的「檢查更新／自動更新」**：它指向官方英文 release，會把中文版蓋回英文版（見「自動更新」一節）。

## 翻譯覆蓋範圍（誠實版）

| 項目 | 數量 | 說明 |
|---|---|---|
| 翻譯字典 `src/locales/zh-TW.json` | 1,725 條 | 英文原文 → 繁體中文，台灣用語 |
| 已接上 `t()` 的畫面字串（JSX／屬性／label） | 616 個 key，缺翻譯 0 個 | 主畫面、側欄、設定、模組、存檔、Lab Runs、紀錄、回饋、對話框等，`npm run build` 通過，中文已出現在建置產物 `dist/assets/*.js` 中 |
| 字典裡有翻譯、但程式碼仍是 JS 字串、尚未接上 `t()` | 約 1,109 條 | 多為 Toast 提示、動態／錯誤訊息、更新日誌等，**這些在畫面上目前仍顯示英文**。要全翻需逐處把 JS 字串改成 `t()`，不在本次範圍內；字典已備好，接線後即可顯示中文 |
| 專有名詞 | 保留英文 | MiniXS、DLSS、FSR、FG、HW-RT、DXR、VRAM、RAM、GPU、PortWatch Lab、Series X／S、PresentMon、CapFrameX、Agility SDK 等 |
| 同一英文、多種意思 | 已知限制 | 例如 `Open` 在按鈕是「開啟」，在回饋狀態是「未處理」，英文作 key 的設計無法區分，統一譯為「開啟」；`Lab Runs` 在側欄是「實驗室測試」，在內頁標題同字串亦同譯 |

驗證方式：`python3 scripts/check-missing-zh-tw.py`（見下）。

## 改了哪些檔案

**新增（中文版自己的檔案，上游沒有）：**

| 檔案 | 用途 |
|---|---|
| `src/locales/zh-TW.json` | 唯一翻譯檔。key 是英文原文，value 是繁中。新增字串只加這裡，不要把中文散寫進元件 |
| `src/locales/en.json` | 英文原文清單（由 zh-TW.json 的 key 產生），供更新時比對用 |
| `src/i18n.ts` | i18n 核心：`t()`、語言狀態（預設 `zh-TW`）、localStorage 記憶（key `minixs-language`）、插值 `{name}`、缺翻譯自動 fallback 回英文 |
| `src/i18n-context.tsx` | React Context：`LanguageProvider`，語言一切換就整樹重渲染 |
| `scripts/apply-zh-tw.py` | 把字典套用到元件的腳本（JSX 文字、title／placeholder／aria-label、`label:`／`hint:`），可重複執行、具冪等性 |
| `scripts/check-missing-zh-tw.py` | 列出新版畫面上有出現、但字典裡缺翻譯的 key；缺翻譯時結束碼為 1 |
| `.github/workflows/auto-zh-tw.yml` | 自動更新管線（見「自動更新」一節） |

**修改：**

| 檔案 | 改動 |
|---|---|
| `src/main.tsx` | 外層包上 `LanguageProvider` |
| `src/components/SettingsView.tsx` | 最上方新增「語言」區塊（繁體中文／English 下拉選單，立即生效）；另有 121 處字串改走 `t()` |
| 其餘 19 個 `src/**/*.tsx` | 字串改走 `t("...")`，共約 619 處（`scripts/apply-zh-tw.py` 套用，人工抽查過 diff，無邏輯改動；另含 `src/utils/memoryEstimate.ts` 的 VRAM／RAM 預算狀態文字 12 處，見下） |

**沒動的東西**：上傳的原始 exe 原檔（未修改、未上傳到任何第三方）、`src-tauri/` 的 Rust 程式碼、遊戲本體。

**補充修正（四組翻譯員回報後）**：`src/utils/memoryEstimate.ts` 的 VRAM／RAM 預算狀態文字（「充裕／吃緊／超過 DXGI VRAM 預算／低於 16 GB 最低需求」等 10 條）原本不在任何翻譯分工的檔案範圍內、也未被 `.tsx` 套用腳本覆蓋，已補進字典並改走 `t()`，重新編譯驗證通過，中文已出現在建置產物中。

## 在 Windows 上編譯中文版（給 Gao 的步驟）

需求：Windows 10／11、Node.js 22、Rust stable（`rustup`）、Git。

```powershell
git clone <你的中文版 fork 或這份原始碼> MiniXS-Launcher-zh-TW
cd MiniXS-Launcher-zh-TW
git checkout zh-tw-v0.2.17
npm install
npm run build          # 前端編譯驗證（Linux 上已驗證通過）
npx tauri build        # 產出 Windows 安裝檔與 portable exe
```

產物在 `src-tauri/target/release/bundle/`（`nsis/` 安裝檔、`msi/`、`portable/` 或對應目錄，依上游 `release.yml` 而定）。
編好後先在測試環境開一次，確認側欄與主畫面是中文、設定頁有「語言」選項，再取代舊版。

> 注意：不要直接用中文版去按「檢查更新」裝回官方版（見下）。

## 切換語言

設定頁（Settings）最上方 → 語言 → 選「繁體中文（台灣）」或「English」，立即生效，下次啟動仍保留。
預設就是繁體中文，不用設定也會是中文。

## 之後官方更新怎麼辦（手動流程）

核心原則：**翻譯只活在 `src/locales/zh-TW.json` 一個檔案，程式碼只引用 key**，所以更新時只要保留這個檔、補翻新增的 key。

1. 拉取上游新版：`git remote add upstream https://github.com/Androtim/MiniXS-Launcher.git`（只需一次），`git fetch upstream <新 tag，例如 v0.2.18>`。
2. 開新分支並切到上游 tag，但**保留中文版自己的檔案**：`src/locales/zh-TW.json`、`src/i18n.ts`、`src/i18n-context.tsx`、`scripts/`、`README_ZH-TW.md`、`.github/workflows/auto-zh-tw.yml`。
3. 重套翻譯：`python scripts/apply-zh-tw.py`（只會套字典裡已有的翻譯，新字串不會被亂改）。
4. 找出新增／變更的英文 key：`python scripts/check-missing-zh-tw.py --output missing-translations.md`。它會列出畫面上有出現、但字典裡沒有的 key，並在有缺翻譯時回傳結束碼 1。
5. 補翻：把翻譯加進 `src/locales/zh-TW.json`（key 用完整英文原文，value 用繁中），再跑一次 `apply-zh-tw.py`。
6. 重新編譯：`npm run build`，再 `npx tauri build`。
7. **不要用官方內建自動更新**：啟動器內建更新檢查指向官方英文 release（`src-tauri/src/updater.rs` 的 `LAUNCHER_LATEST_RELEASE_API`／`LAUNCHER_RELEASES_DOWNLOAD_BASE`，目前是 `Androtim/MiniXS-Launcher`），按下去會下載回英文官方版。要裝中文版，請一律裝上面編好的中文建置版。

下次更新時，把新版號告訴 Muse，Muse 可以按上面流程幫你重套、補翻、驗證編譯。

## 自動更新（自動化管線）

`.github/workflows/auto-zh-tw.yml` 已備好，但**在這台 Linux VM 上沒有實際跑通過**（沒有 GitHub 帳號／fork 可推，無法驗證 Actions 執行結果）。

### 需要 Gao 提供什麼才能啟用

1. 一個 GitHub 帳號與 fork：把這份中文版原始碼推到你自己的 GitHub fork（例如 `Gao/MiniXS-Launcher-zh-TW`），分支 `zh-tw-v0.2.17`。
2. 在該 fork 上開啟 Actions（GitHub 預設 fork 會停用 Actions，需手動啟用）。
3. 授權：workflow 需要 `contents: write` 與 `issues: write`（檔案內已寫好），才能建分支、開 draft release、開缺翻譯 issue。
4. （可選、但要改指更新來源才真正「自動」）若希望啟動器內的「檢查更新」也指向中文版，需把 `src-tauri/src/updater.rs` 的 `LAUNCHER_LATEST_RELEASE_API`、`LAUNCHER_RELEASES_ATOM`、`LAUNCHER_RELEASES_LATEST_WEB`、`LAUNCHER_RELEASES_DOWNLOAD_BASE` 由 `Androtim/MiniXS-Launcher` 改成你的 fork。**改之前請注意**：改了之後就收不到官方的安全性更新通知，改指的 release 命名必須與官方格式一致，否則更新檢查會失敗。本次交付沒有改這四個常數，啟動器內建更新仍指向官方英文版。

### 自動化後每次更新會發生什麼

1. 每週一 03:00 UTC 定時檢查上游最新 release（也可手動 `workflow_dispatch` 指定 tag）。
2. 有新版時，自動開 `update/<tag>` 分支、取上游 tag 的原始碼，並還原中文版資產（翻譯檔、i18n、腳本、workflow、README）。
3. 自動跑 `apply-zh-tw.py` 重套翻譯、跑 `check-missing-zh-tw.py` 產出 `missing-translations.md`。
4. 跑 `npm run build`；編不過就停在這裡、不產 exe。
5. 在 `windows-latest` 上跑 `npx tauri build`，產出 Windows 中文版 exe。
6. 產物只做成 **DRAFT release（草稿，不自動公開）**，並上傳 `missing-translations.md`；若有缺翻譯，自動開一個 issue 列出清單。

### 什麼情況仍需人工

- **新字串補翻**：新增字串無法 100% 全自動翻得準，本專案也不呼叫付費翻譯 API。DRAFT 版裡的新字串先以英文 fallback 顯示、不會破版，等人工補翻後再手動發布。
- **編譯失敗**：上游改了元件結構（例如字串改成動態組合、拆句方式改變），`apply-zh-tw.py` 可能套不上或編譯失敗，需人工修。
- **上游大改版**：例如 i18n 架構、Tauri 版本、建置流程大改，workflow 與腳本需人工調整。
- **發布前測試**：DRAFT release 需人工在 Windows 上開一次、確認中文與基本功能正常，再手動按發布。

### 在 GitHub 上啟用後如何確認跑通

在 fork 上 Actions → 選 `Auto zh-TW Update` → Run workflow → 等它跑完，看到 DRAFT release 與 `missing-translations.md` artifact 產出、且 Windows exe artifact 能下載，才算跑通。若上游目前已是最新版（v0.2.17），workflow 會直接結束（沒有新版可更新），這是正常的。

## 本次驗證結果（2026-12-11，Linux VM）

- `git checkout v0.2.17`：tag 存在，與使用者 exe 的 v0.2.17 一致（commit `5c81ea2`）。
- `npx tsc --noEmit`：通過（0 錯誤）。
- `npm run build`（`tsc && vite build`）：通過，約 3.5 秒，產出 `dist/assets/index-*.js`（824 KB）；中文「開始遊戲／可以開始遊戲／語言／主控台與記錄／QA 與回饋／畫格生成」皆出現在建置產物中。
- `scripts/check-missing-zh-tw.py`：畫面／`t()` 使用中的 key 616 個，缺翻譯 0 個（字典現為 1,725 條）。
- `scripts/apply-zh-tw.py`：20 個檔案、607 處套用（可重複執行）。
- **未驗證**：Tauri Windows 建置（本機無 Rust，無法跑 `npx tauri build`）、GitHub Actions 實際執行、Windows 實機開啟測試。以上三項需在 Windows／GitHub 上完成，不要視為已完成。
- **沒有產出 Windows exe**：`dist-zh-tw/` 不存在；`dist/` 只有 Linux 上編出的前端靜態檔，不是可執行的啟動器。
