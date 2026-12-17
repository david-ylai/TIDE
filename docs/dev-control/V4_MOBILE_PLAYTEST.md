# V4 手機試玩

使用者已授權把 V4 的瀏覽器建置公開到 [獨立的 GitHub Pages](https://david-ylai.github.io/idlearmy-v4-playtest/)。這是手機瀏覽器版，非原生 App；可使用行動網路，不必讓開發機持續執行。

## 本期：V4.3 F～H 2612171548

[手機橫向入口](https://david-ylai.github.io/idlearmy-v4-playtest/?build=2612171548) 預設草原王國。地圖標示暫底，節點直接進入布陣。請在同一瀏覽器與網站玩，試玩存檔不跨裝置；舊版存檔不遷移。
以獨立瀏覽器環境執行 scripts/audit-idlearmy-mobile.mjs；IDLEARMY_TEN=1 加測手機十關養成實戰。維持 v4-army-deployment-1。

## 歷史：V4.3 D＋E 2612170943

v4-army-deployment-1 不變。M01～03 V0.9 原地表、V0.6 介面、真實戰報，待人工試玩。

## 歷史：V4.3 D＋E 2612170150

v4-army-deployment-1。橫向操作：軍團 → 出征 → M01～03 驗證場 → 部署 → 開戰 → 戰報／重挑。場景與戰報僅在本頁工作階段保留。未接入指定原型資產。開發模式 ?version=4&plain-test 保留 C.2。

## 歷史：V4.3 C.2 軍團 2612162108

主入口軍團管理，規則 `v4-army-quality-playtest-1`。固定平原、自動部署、1×；同頁保留軍團，重新載入另起試玩。歷史入口 `?version=4&review=b1`。煙霧檢查含橫向手機、桌機、實際開戰規則及 B.1 回歸。

## 歷史：V4.3 B.1 修正 2612140208

維持 T1～T5 五場、1×／140%，最新版規則 `v4-role-tactics-reengage-1`。比較鈕切換 2612140142 原 B／`v4-role-tactics-playtest-1`，保留同兵力、部署、屬性及種子。試驗一的全域方向修正因 T2 回歸未採用，歷史規則／證據不刪除；本次僅送審騎兵鄰線修正，不代表正式節點通過。發布後核對 playtest-build.json、頁面 SHA 及實際規則，再對公開頁執行目前的手機煙霧腳本。

## 歷史：V4.3 Phase B 候選 2612140142

公開主介面只列 T1～T5 五場：五兵種職責、多陣分派、盾槍協同、正面後排側翼及突破支援。預設 1×／140%，規則 `v4-role-tactics-playtest-1`；同場 Phase A 基準為 `v4-archetypes-playtest-1`／2612132233，兵力、部署、種子與屬性相同。M1 騎兵延後接敵仍未解決，候選不代表品質通過。Phase A 八個 U 場景在開發 registry 保留，原煙霧腳本為 `scripts/audit-idlearmy-phase-a.mjs`；正式公開煙霧腳本改驗證本期五場、版本、真實畫面與決策原因。既有獨立部署流程及下面命名契約不變，不覆蓋 V3。

## 歷史 Phase A 交付

- 本期為 V4.3 Phase A，預設劍士與盾兵、1×／140%，只列八個當期場景：方向防禦、盾槍支援、入口弓兵、合法登坡、騎兵一對三、長槍拒馬、正式一陣寬橋及五兵種共存。新版／2612132035 基準使用相同兵力、屬性、部署及種子；新版加入正式兵種 ID、資料注入及真實盾牌減傷事實，不冒稱 AI 重寫或正式配平。歷史 Phase D、橋梁與極窄 K6 保留本機開發入口（`preset=bridge:B1`、`preset=c39:K6R:latest`）；步兵與近戰人工入口仍獨立保留。
- 未列於當期白名單的變因及士官測試保留在開發入口；例如 `?version=4&sandbox=dev&preset=b5:elite:recovery` 為接戰恢復變因、`b5:officer:play` 在第 65 tick 執行擊倒士官測試指令。
- [本機開發入口](http://127.0.0.1:5177/?version=4&sandbox=dev) 才有歷史場景、開發場景、單步、快進至結算、士官指令與重播匯出。歷史直連請加上 `sandbox=dev`，例如 `?version=4&sandbox=dev&preset=frontageB`。正式建置不會因為帶了此參數就顯示開發介面。
- [獨立發布流程](https://github.com/david-ylai/idlearmy-v4-playtest/actions)：每小時核對 `david-ylai/TIDE` 的 `nightly/idlearmy-v4-v01`，SHA 有變才建置並部署。需即時交付時，可在該儲存庫手動執行 `Publish IDLEARMY V4 playtest`，再驗證公開頁。Vite 的 base 是 `/idlearmy-v4-playtest/`，不更動原 `TIDE` Pages 或其發布環境。
- 每次交付比對 [發布資訊](https://david-ylai.github.io/idlearmy-v4-playtest/playtest-build.json)、來源分支及頁面名稱與 SHA。Phase A 新版統一顯示 `v4-archetypes-playtest-1`，各場配置仍有獨立內容識別。基準沿用 `v4-engagement-mounted-routing-1`，弓兵兩場用已接受的 `v4-engagement-bow-ascent-1`，橋梁用 `v4-engagement-formation-bridges-1`；不可為統一版本名稱而改掉已接受的行為。舊 Phase D 煙霧腳本保留在 `scripts/audit-idlearmy-phase-d.mjs`。
- 發布前後以 390×844 觸控視窗跑煙霧測試：將 `IDLEARMY_URL` 設為試玩網址、`IDLEARMY_EXPECTED_SHA` 設為來源 SHA，執行 `node scripts/audit-idlearmy-mobile.mjs`。重大介面改動加設 `IDLEARMY_SMOKE_ALL_VIEWPORTS=1` 納入 320×568 與 568×320。模擬尺寸不等同手機真機，仍須人工試玩。
- `D:\IDLEARMY` 本機人工驗收使用 `http://127.0.0.1:5177/?version=4`；局域網路只作備援，不需要用它開啟公開手機版。

## 切換下一階段

新交付版名稱格式 `YYMMDDHHmm`，使用實際交付建置完成的 Asia/Taipei（UTC+8）時間，例如 2026-12-13 10:40 為 `2612131040`。建置成功後凍結 [playtest-release.json](playtest-release.json) 的名稱、完整完成時間、規則版本與簡短摘要；相同版本重部署讀同一筆紀錄，不採當次 CI 時間，不追溯改名。發布工作流程以同一筆紀錄和 checkout 產生 `playtest-build.json`，包含 `playtestVersion`、`completedAt`、`commit`、`branch`、`rulesVersion`；頁首顯示試玩版，版本比較優先顯示時間戳與摘要。交付報告開頭先列名稱和主要修改。時間戳不替代階段、正式 Task ID、規則版本或 Git SHA。

每次宣布人工驗收的新階段，先替換 `src/idlearmy/data/manual-review.ts` 的 `manualReview` 白名單（第一筆是預設場景），並更新手機煙霧測試和對照的同配置測例。主要介面只讀這份清單，不列出完整場景目錄，所以移出白名單的歷史場景自動退出，而開發入口、程式和歷史證據仍保留。發布後只交付上述固定公開首頁，不另發散到多個階段網址。

自動操作檢查不代表人工戰鬥觀感通過。
