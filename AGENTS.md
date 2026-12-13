# Tidefront V2 Agent Rules

1. 不得破壞一人一顯示：一名邏輯士兵必須有一名實際繪製士兵。
2. 不得用圖示、數字、雲霧或軍團方塊代表多人。
3. LOD 只能降低單兵繪製細節，不得減少士兵數量。
4. UI 不得直接修改 game state，必須經由 `GameController` action。
5. Renderer 不得計算傷害或改變戰鬥數值。
6. Data 檔不得包含 `apply()` 或直接修改 state 的函式。
7. 不得建立新的 God Object。
8. Selector、數值與文字不得散落，應集中在 data 或 UI module。
9. 所有新功能必須補測試。
10. 修改戰鬥數值必須集中於 `src/data/balance.ts` 或純資料。
11. 修改存檔結構必須增加 migration。
12. 所有關卡必須通過 smoke test。
13. 不得刪除 `legacy_v1/`。
14. 不得以降低顯示人數解決效能。
15. 完成前必須執行 `npm run typecheck`、`npm run lint`、`npm run test`、`npm run build`。
16. 正式角色素材只能透過 `src/data/unit-visuals.ts` 與 SpriteAtlas 接入，不得在 renderer 硬編碼路徑。
17. 素材替換不得修改 BattleEngine 或 SoldierStore，載入失敗必須保留程式化角色 fallback。

## IDLEARMY V4.X 開發與驗收

以下適用於 V4.X 開發總控；原有玩法、版本、儲存及渲染限制不變。專案檔案與執行工作目錄均使用 `D:\IDLEARMY`，不向舊副本寫入。

1. 依序讀取正式設計紀錄、`MASTER_CHECKLIST.md`、`DEV_STATUS.json`、`REVIEW_REPORT.md` 與最新外部驗收紀錄，再讀 `NEXT_TASK.md`。
2. 確認授權 Task ID、原始規格、依賴與實際程式狀態。R001～R174 是正式開發順序；清單核定不等於個別節點的規格定案、驗收通過或開發授權。遇到 `DRAFT`、未確認規格、衝突或缺依賴，只標記阻礙與原因，不自行猜規則。
3. 在授權範圍內實作並保存可重現的局部測試、程式位置與證據。第 12、15 條的全關／全套檢查集中於正式遊戲階段驗收；僅管理工具修改時跑管理工具短測試，不啟動戰役、壓測或部署。
4. ChatGPT 在對話中提供的明確驗收結論，經使用者轉交確認，即可按原結論登錄到 `DEV_STATUS.json`。保留來源、日期、受審 commit、結論、測試證據及舊歷史；Codex 不得自行判定正式通過。ChatGPT 已通過並提供下一階段指令時直接執行，不另索取開工授權。使用者明確授權的批次依程式依賴開發，保留各節點證據，不在批次內要求額外外部回執。
5. 一般程式更新不取消既有驗收。若實質改動已驗收行為，在該節點的問題欄及驗收報告標明受影響子條件、檔案及改動，交由 ChatGPT 決定是否複驗。停止自動失效與影響分析工具的擴充。
6. 完成每項已授權任務後，提交並推送該任務的變更至指定開發分支，優先使用既有 remote 及 `nightly/idlearmy-v4-v01`。同步有關的清單、狀態、驗收報告、管理工具及可分享證據；不得提交使用者無關的修改、合併 `main`、發布 Release 或 Force Push。以遠端分支 SHA 核對同步，回報 Repository URL、Branch、Commit SHA 及結果。
7. JSON 回執、digest 或匯入程序均不是開工條件。既有 JSON 與 digest 只作歷史或選用的驗證方式保留，不用管理提交替換原受審基準。
8. 每次交付人工試玩，應同時提供桌機 `127.0.0.1` 網址、桌機與手機同網段可用的實際 IPv4 完整網址及其 QR Code，並核對目前規則版本與正確場景。區網試玩用 `npm run dev -- --host 0.0.0.0 --port 5177 --strictPort`；Windows 僅允許受信任的私人網路及本地同網段存取 TCP 5177，不開放公開網路或網際網路。每次交付重新確認 IPv4 及可連線狀態；若未能由另一台裝置實測，務必區分本機確認與手機端確認。當次 IPv4、QR Code 與本機防火牆紀錄不提交到儲存庫。
9. V4 手機人工試玩使用獨立的 [GitHub Pages](https://david-ylai.github.io/idlearmy-v4-playtest/)，可用 Wi-Fi 或行動網路，不依賴桌機。每次交付只在主介面列出 `manual-review.ts` 核定的當期場景，舊場景保留給本機開發入口。交付單一公開首頁前，驗證能開始戰鬥並核對部署 SHA、場景及規則版本；不可用舊部署代替本次試玩版本。發布及檢查流程見 [V4 手機試玩](docs/dev-control/V4_MOBILE_PLAYTEST.md)，不得覆蓋 V3 網站。
10. 新手機試玩版以實際交付建置完成的 Asia/Taipei（UTC+8）時間命名，格式 `YYMMDDHHmm`。凍結當次完成時間與名稱；同版重部署不改名，歷史版不追溯改名。頁首顯示載入的試玩版，版本比較優先顯示時間戳與簡短摘要；`playtest-build.json` 必含名稱、完成時間、Git SHA、Branch、Rules Version。交付報告開頭列名稱及主要修改。保留階段、正式 Task ID、規則版本與 Git 歷史。
