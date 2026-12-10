# 開發總控操作

在 PowerShell 進入 `D:\IDLEARMY`，使用現有 Node，不須安裝套件或啟動遊戲。API 不連網、不自動驗收、不發布。

```powershell
Set-Location -LiteralPath 'D:\IDLEARMY'
node scripts/dev-control.mjs check
node scripts/dev-control.mjs status
node scripts/dev-control.mjs dashboard
Invoke-Item -LiteralPath .\DEV_DASHBOARD.html
node scripts/dev-control.mjs export baseline
node scripts/dev-control.mjs export management
node scripts/dev-control.mjs export task R001
node scripts/dev-control.mjs export phase 'PHASE 01'
node scripts/dev-control.mjs history R001
```

儀表板生成後可直接離線開啟；每次資料更新後重跑生成，不維護另一份進度。正式基準頁以 174 為分母各自計算實作、測試及驗收比率；DRAFT 模式不計正式比率。測試通過數只計 `PASSED`，不將人工驗收或不適用混入測試通過率。

## 來源與狀態

`MASTER_CHECKLIST.md` JSON 區塊是節點與依賴的唯一輸入。使用者已核定採這份重建清單為正式步驟，決議與來源版本一併記錄。工具持續完整驗證 174 筆有序節點與原文及 SHA-256。個別設計規格仍須另行確認，正式步驟不等於任務授權。

`DEV_STATUS.json` 是實作、測試及獨立外部驗收的唯一狀態來源。每筆記 `id/name`、`implementation/testing`、`reviews.CHATGPT/MANUAL`、`criteria`（子 ID、測試狀態、備註、證據路徑）、`files`（路徑、symbols、可選 line）、`testRuns`（command、result、evidence）、`evidence`、`version`（label、Git commit 或尚未實作時 null）、`updatedAt`、`issues/fixes/specConflicts`。依賴由清單合併顯示而不另外複寫。

候選盤點 `files` 指實際發現的位置或已明示的舊版參考／預留插入點，並非聲稱本次有改那些程式。既有測例路徑不等於實際執行結果；才開始匯入的遊戲節點全為 `NOT_TESTED`，並在已知問題保存歷史線索。

## 對話驗收

- 使用者轉交並確認 ChatGPT 的驗收結論後，直接在 `DEV_STATUS.json` 追加歷史紀錄（`sourceType: "CONVERSATION"`、`confirmedBy: "USER"`），保留來源、日期、審核人、受審 commit、結果、對應子條件及原始測試證據，再更新該通道狀態與儀表板。沒有外部結論不得自行登錄通過。
- 不要求 JSON、digest 或 `allowNext`。明確通過並附帶下一階段指令可直接執行；獲批准的批次依原依賴順序開發，各自記錄證據，不另設批次內外部閘門。
- 一般來源更新不會自動使正式驗收失效。實質改動已驗收行為時，在受影響節點的 `issues` 與 `REVIEW_REPORT.md` 記錄子條件、改動及程式或證據位置，讓 ChatGPT 決定是否複驗。保留歷史結果。

## 選用檔案驗收

- 匯出寫至 `review_output/dev-control/`。`baseline` 含完整正式基準與狀態；`candidate` 保留供仍是 DRAFT 的工作區使用；`management` 僅管理工具；`task/phase` 限節點宣告的程式、證據及 Git 差異，可用 `--base <commit>` 指明差異起點。未追蹤程式以明列的內容附上。
- 指定內容限定文字、大小及工作區內明列路徑，拒絕越界、連結、二進位和可辨識的敏感值。偵測不是密碼稽核，分享前仍須人工查看文字、差異、附件及歷程。
- 取得外部結果後依 `REVIEW_REPORT.md` 的格式放在專案內，例如 `docs/dev-control/review-results/actual-review.json`，執行：

```powershell
node scripts/dev-control.mjs import-review docs/dev-control/review-results/actual-review.json --confirm-external
```

工具會比對登錄版號、受審 Git 基準、規格、明列檔案與證據的 SHA-256；DRAFT 不允許匯入正式通過。預設受審 commit 必須等於 HEAD。R001 明列 `NON_MANAGEMENT_V1`：受審 commit 必須為當前 HEAD 的祖先；只有明列的管理路徑可在本機或後續管理提交變更，其餘已追蹤來源、暫存區及非忽略的未追蹤檔案須與基準一致。即使證據位於管理路徑，規格、子條件、測試清單、明列原始碼及證據仍綁定 digest。

若選用舊式 JSON 匯入，檔案仍須引用原始資料包的 `label`、`commit`、`digest`。這不是開工條件，只核對正在匯入的檔案，不重新判定已接納的外部驗收。原 `revalidate` 指令只顯示說明，不改狀態。

## 影子試行

保留 `impact` 供選用的唯讀診斷，不再擴充或在儀表板生成時自動執行，不影響正式狀態及開工。
