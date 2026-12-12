# V4 手機試玩

使用者已授權把 V4 的瀏覽器建置公開到 [獨立的 GitHub Pages](https://david-ylai.github.io/idlearmy-v4-playtest/)。這是手機瀏覽器版，非原生 App；可使用行動網路，不必讓開發機持續執行。

- 公開首頁與本機 `?version=4` 只列單方陣、原始 25 強兵對 75 弱兵、原始多方陣支援及精銳連續突破。預設單方陣、B.5、140% 攻速及模擬 1×；切回 B.4 後仍為 140%，部署與其他輸入完全相同。正在播放時從頭播放，暫停或未開始時回到戰前；模擬倍速復位 1×。
- 方向、閒置恢復的獨立變因及士官／窄橋不列於主頁；例如 `?version=4&sandbox=dev&preset=b5:elite:recovery` 為接戰恢復變因、`b5:officer:play` 在第 65 tick 執行擊倒士官測試指令。
- [本機開發入口](http://127.0.0.1:5177/?version=4&sandbox=dev) 才有歷史場景、開發場景、單步、快進至結算、士官指令與重播匯出。歷史直連請加上 `sandbox=dev`，例如 `?version=4&sandbox=dev&preset=frontageB`。正式建置不會因為帶了此參數就顯示開發介面。
- [獨立發布流程](https://github.com/david-ylai/idlearmy-v4-playtest/actions)：每小時核對 `david-ylai/TIDE` 的 `nightly/idlearmy-v4-v01`，SHA 有變才建置並部署。需即時交付時，可在該儲存庫手動執行 `Publish IDLEARMY V4 playtest`，再驗證公開頁。Vite 的 base 是 `/idlearmy-v4-playtest/`，不更動原 `TIDE` Pages 或其發布環境。
- 每次交付比對 [已發布 SHA](https://david-ylai.github.io/idlearmy-v4-playtest/playtest-build.json)、來源分支及遊戲狀態欄；B.5 用 `v4-engagement-continuous-frontage-1`／`prototype-v42-b5-continuous-140`，B.4 用 `v4-engagement-shared-frontage-1`。狀態欄同時區分武器攻速與畫面播放倍率；SHA 來自實際建置的來源 checkout。
- 發布前，以觸控瀏覽器檢查 320×568、390×844、568×320；發布後以公開網址執行同一煙霧測試：將 `IDLEARMY_URL` 設為試玩網址、`IDLEARMY_EXPECTED_SHA` 設為來源 SHA，執行 `node scripts/audit-idlearmy-mobile.mjs`。模擬尺寸不等同手機真機；使用者仍負責人工觀感驗收。
- `D:\IDLEARMY` 本機人工驗收使用 `http://127.0.0.1:5177/?version=4`；局域網路只作備援，不需要用它開啟公開手機版。

## 切換下一階段

每次宣布人工驗收的新階段，先替換 `src/idlearmy/data/manual-review.ts` 的 `manualReview` 白名單（第一筆是預設場景），並更新手機煙霧測試和對照的同配置測例。主要介面只讀這份清單，不列出完整場景目錄，所以移出白名單的歷史場景自動退出，而開發入口、程式和歷史證據仍保留。發布後只交付上述固定公開首頁，不另發散到多個階段網址。

自動操作檢查不代表人工戰鬥觀感通過。
