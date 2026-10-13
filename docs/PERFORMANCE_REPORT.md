# Performance Report

## 目前狀態

已建立 performance lab 入口按鈕「效能測試 800 vs 800」，會建立敵我各 800 名混合兵種。測試使用獨立暫存 Campaign 與 Stage，不修改玩家 roster、關卡進度或存檔。

## 尚未完成實機數據

本環境目前 Node/browser runtime 多次回報存取被拒，尚無可靠 FPS 實測截圖。

## 已驗證項目

- Renderer test 已透過 CanvasRenderer 實際走訪敵我各 800 名士兵，確認 SoldierStore 與 rendered count 均為 1,600。
- LOD 0 至 LOD 4 分別以 100、101、301、801、2,001 人驗證，LOD 切換不改變繪製人數。
- 正式素材尚未導入，以上測試全部使用程式化角色。
- SoldierStore unit test 已建立 2,000 人並驗證動態擴充不丟資料。
- 目前尚未取得真實瀏覽器 FPS，因此不可宣稱 800 vs 800 FPS 達標。

## 一人一顯示確認

- `SoldierStore` 建立每名士兵。
- `CanvasRenderer.getRenderedSoldierCount()` 回報本幀逐名繪製數。
- `CountAuditor` 比對 group alive、store alive、renderer count。
- SpriteAtlas 載入失敗時改用 ProceduralUnitRenderer，不會降低人數。

## 下一步

- 在可執行瀏覽器環境測 100v100、400v400、800v800、1000v1000、2500v2500。
- 若 2500v2500 未達 30 FPS，評估 WebGLRenderer，但不得降低士兵顯示數。
