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
4. 僅更新實作與測試狀態，驗收分 ChatGPT 與人工獨立記錄。不得自行設定 `APPROVED`；只有具來源與版本證據的外部結論才可匯入。
5. 檢查一致性與受影響的既有驗收，必要時標記 `REVALIDATION_REQUIRED`，保留歷史。匯出最小範圍資料包；未取得必要的外部回執及下一節點的明確授權，不得開工。
6. 完成每項已授權任務後，提交並推送該任務的變更至指定開發分支，優先使用既有 remote 及 `nightly/idlearmy-v4-v01`。同步有關的清單、狀態、驗收報告、管理工具及可分享證據；不得提交使用者無關的修改、合併 `main`、發布 Release 或 Force Push。以遠端分支 SHA 核對同步，回報 Repository URL、Branch、Commit SHA 及結果。
7. 驗收綁定受審程式 commit 與規格、程式位置及證據的 digest，不以管理提交替換受審基準。工具只依明列範圍容許管理檔案變動，其他內容變更仍須核對或重審；沒有指定 scoped 規則時仍要求 HEAD 相符。
