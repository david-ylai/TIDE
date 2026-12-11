# V4 手機試玩

使用者已授權把 V4 的瀏覽器建置公開到 [獨立的 GitHub Pages](https://david-ylai.github.io/idlearmy-v4-playtest/)。這是手機瀏覽器版，非原生 App；可使用行動網路，不必讓開發機持續執行。

- 公開首頁與本機 `?version=4` 只列 A、B、D、E；預設 A、Phase A.2（移速較 A.1 加 5%）、模擬 1×，可切回 Phase A.1 原版。版本按鈕用同一場景重開：正在播放時從頭播放，暫停或未開始時回到戰前；切換後恢復 1×。接戰標記放在可選的「AI 診斷」。
- [本機開發入口](http://127.0.0.1:5177/?version=4&sandbox=dev) 才有歷史場景、開發場景、單步、快進至結算、士官指令與重播匯出。歷史直連請加上 `sandbox=dev`，例如 `?version=4&sandbox=dev&preset=frontageB`。正式建置不會因為帶了此參數就顯示開發介面。
- [獨立發布流程](https://github.com/david-ylai/idlearmy-v4-playtest/actions)：每小時核對 `david-ylai/TIDE` 的 `nightly/idlearmy-v4-v01`，SHA 有變才建置並部署。需即時交付時，可在該儲存庫手動執行 `Publish IDLEARMY V4 playtest`，再驗證公開頁。Vite 的 base 是 `/idlearmy-v4-playtest/`，不更動原 `TIDE` Pages 或其發布環境。
- 每次交付比對 [已發布 SHA](https://david-ylai.github.io/idlearmy-v4-playtest/playtest-build.json)、來源分支及遊戲狀態欄；Phase A.2 規則是 `v4-engagement-two-rank-1`，A.1 原版是 `v4-engagement-pressure-1`。狀態欄 SHA 由實際建置的 checkout 寫入，不是發布儲存庫的 workflow SHA。A.2 等速場景（如 `?version=4&sandbox=dev&preset=twoRankAEqual`）只在開發入口與短場測試使用。
- 發布前，以觸控瀏覽器檢查 320×568、390×844、568×320；發布後以公開網址執行同一煙霧測試：將 `IDLEARMY_URL` 設為試玩網址、`IDLEARMY_EXPECTED_SHA` 設為來源 SHA，執行 `node scripts/audit-idlearmy-mobile.mjs`。模擬尺寸不等同手機真機；使用者仍負責人工觀感驗收。
- `D:\IDLEARMY` 本機人工驗收使用 `http://127.0.0.1:5177/?version=4`；局域網路只作備援，不需要用它開啟公開手機版。

## 切換下一階段

每次宣布人工驗收的新階段，先替換 `src/idlearmy/data/manual-review.ts` 的 `manualReview` 白名單（第一筆是預設場景），並更新手機煙霧測試和對照的同配置測例。主要介面只讀這份清單，不列出完整場景目錄，所以移出白名單的歷史場景自動退出，而開發入口、程式和歷史證據仍保留。發布後只交付上述固定公開首頁，不另發散到多個階段網址。

本次為 V4 Sandbox 操作與發布調整，不修改戰鬥規則、Phase A 的歷史技術證據或驗收狀態，不開始 Phase B。
