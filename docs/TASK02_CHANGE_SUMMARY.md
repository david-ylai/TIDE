# Task 02 修改摘要

版本目標：Tidefront V2 v2.2.0

## 完成範圍

- 將舊有 Dashboard 式畫面替換為全視窗 `GameShell`：Canvas 為背景主舞台，HUD、浮動摘要、命令列及 Modal 疊在其上。
- 主選單、英雄選擇、關卡情報、戰前準備、戰鬥、結果與招募改為各自負責的畫面元件。
- 建立繁體中文集中字典，正式模式不顯示 raw stage、terrain、troop、count 或 timing 資訊。
- 重建 24、100、700、1,000 人可共用的軍陣排列，維持每名邏輯士兵各自繪製。
- 新增標準、盾牆、弓兵保護、寬陣型四種圖形預覽與實際排列差異。
- 新增 CameraController：自動容納兩軍、階段聚焦、平滑跟隨、滾輪縮放、拖曳平移與重置。
- 新增表現層 BattlePresentationPhase、戰線、優勢、士氣與潰敗表現，不改動核心 PhaseMachine。
- 新增三英雄技能 Canvas 特效、齊射彈道、接敵火花、死亡淡出與地形快取背景。
- 新增可收合 Debug Overlay 與 100 至 2,500 對 2,500 的 Performance Lab。
- 新增 Task 02 的 UI、Formation、Camera、Presentation 測試；完整套件共 73 項測試。

## 邊界

- 未刪除 `legacy_v1/`。
- 未變更 Task 01 的招募、戰損回寫、存檔、三英雄、十五關與核心戰役循環。
- Renderer 不決定傷害，UI 不直接修改 BattleState。
- LOD 只簡化單兵外觀，不減少 `SoldierStore` 或實際繪製人數。

## 主要模組

- `src/ui/game-shell.ts`：全視窗舞台與 overlay layers。
- `src/ui/screens/*`：各流程畫面。
- `src/ui/hud/*`：戰鬥 HUD、命令列、事件與 Debug。
- `src/army/soldier-layout.ts`：可配置軍陣槽位與穩定偏移。
- `src/rendering/camera-controller.ts`：自動／手動鏡頭。
- `src/battle/battle-presentation.ts`：表現階段、士氣、戰線與潰敗。
- `src/rendering/terrain-backdrop-cache.ts`：地形背景離屏快取。

