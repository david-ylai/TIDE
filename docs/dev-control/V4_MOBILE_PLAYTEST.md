# V4 手機試玩

使用者已授權把 V4 的瀏覽器建置公開到 [獨立的 GitHub Pages](https://david-ylai.github.io/idlearmy-v4-playtest/)。這是手機瀏覽器版，非原生 App；可使用行動網路，不必讓開發機持續執行。

- 本期預設一陣寬橋、1×／140%。「C.3.10 正式橋寬」提供一陣騎兵、兩陣盾槍騎、四陣並行；不與不同幾何的 K6 共用新版／舊版按鈕。M1 及弓兵等既有對照保留。原 K6 及三陣寬驗證可由開發入口開啟（`preset=c39:K6R:latest`、`preset=bridge:B3`）。
- 未列於當期白名單的變因及士官測試保留在開發入口；例如 `?version=4&sandbox=dev&preset=b5:elite:recovery` 為接戰恢復變因、`b5:officer:play` 在第 65 tick 執行擊倒士官測試指令。
- [本機開發入口](http://127.0.0.1:5177/?version=4&sandbox=dev) 才有歷史場景、開發場景、單步、快進至結算、士官指令與重播匯出。歷史直連請加上 `sandbox=dev`，例如 `?version=4&sandbox=dev&preset=frontageB`。正式建置不會因為帶了此參數就顯示開發介面。
- [獨立發布流程](https://github.com/david-ylai/idlearmy-v4-playtest/actions)：每小時核對 `david-ylai/TIDE` 的 `nightly/idlearmy-v4-v01`，SHA 有變才建置並部署。需即時交付時，可在該儲存庫手動執行 `Publish IDLEARMY V4 playtest`，再驗證公開頁。Vite 的 base 是 `/idlearmy-v4-playtest/`，不更動原 `TIDE` Pages 或其發布環境。
- 每次交付比對 [發布資訊](https://david-ylai.github.io/idlearmy-v4-playtest/playtest-build.json)、來源分支及頁面名稱與 SHA。新橋用 `v4-engagement-formation-bridges-1`；M1 仍用 `v4-engagement-mounted-routing-1`，對照為 `v4-engagement-mounted-footprint-1`。
- 發布前後以 390×844 觸控視窗跑煙霧測試：將 `IDLEARMY_URL` 設為試玩網址、`IDLEARMY_EXPECTED_SHA` 設為來源 SHA，執行 `node scripts/audit-idlearmy-mobile.mjs`。重大介面改動加設 `IDLEARMY_SMOKE_ALL_VIEWPORTS=1` 納入 320×568 與 568×320。模擬尺寸不等同手機真機，仍須人工試玩。
- `D:\IDLEARMY` 本機人工驗收使用 `http://127.0.0.1:5177/?version=4`；局域網路只作備援，不需要用它開啟公開手機版。

## 切換下一階段

新交付版名稱格式 `YYMMDDHHmm`，使用實際交付建置完成的 Asia/Taipei（UTC+8）時間，例如 2026-12-13 10:40 為 `2612131040`。建置成功後凍結 [playtest-release.json](playtest-release.json) 的名稱、完整完成時間、規則版本與簡短摘要；相同版本重部署讀同一筆紀錄，不採當次 CI 時間，不追溯改名。發布工作流程以同一筆紀錄和 checkout 產生 `playtest-build.json`，包含 `playtestVersion`、`completedAt`、`commit`、`branch`、`rulesVersion`；頁首顯示試玩版，版本比較優先顯示時間戳與摘要。交付報告開頭先列名稱和主要修改。時間戳不替代階段、正式 Task ID、規則版本或 Git SHA。

每次宣布人工驗收的新階段，先替換 `src/idlearmy/data/manual-review.ts` 的 `manualReview` 白名單（第一筆是預設場景），並更新手機煙霧測試和對照的同配置測例。主要介面只讀這份清單，不列出完整場景目錄，所以移出白名單的歷史場景自動退出，而開發入口、程式和歷史證據仍保留。發布後只交付上述固定公開首頁，不另發散到多個階段網址。

自動操作檢查不代表人工戰鬥觀感通過。
