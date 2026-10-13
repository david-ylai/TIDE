# V1 Audit

## 實際檔案

- `index.html`：V1 根入口，包含 HUD、battle canvas、hero modal、prep dock、result modal。
- `styles.css`：V1 全部 layout、RWD、卡片與戰場樣式。
- `src/main.js`：DOM 查找、按鈕事件、建立 `TidefrontGame`。
- `src/game.js`：V1 大型 class，包含狀態、戰鬥、AI、碰撞、繪圖、招募、升級與 UI render。
- `src/config/*.js`：英雄、兵種、敵人、地形、章節、升級資料。
- `src/dashboard.js`：舊 dashboard 相關檔案，未作為 V2 入口。

## V1 可移植內容

- 三名英雄：戰士、弓箭手、法師。
- 三種玩家兵種：刀兵、槍盾兵、弓箭手。
- 敵人概念：普通、快速、重甲、遠程、首領。
- 三章十五關名稱與戰術目標。
- 地形概念：平原、狹道、沼澤、森林、高地、雙路。
- 陣型概念：標準、盾牆、護弓。
- 暫停、倍速、準備/戰鬥/結算流程。

## V1 主要問題

- `src/game.js` 是 God Object。
- 使用 `window.GameConfig`。
- data config 中存在執行函式，例如 upgrade apply。
- UI、Renderer、BattleState 互相耦合。
- 個體 AI 對大量士兵不適合擴充到數百/數千。
- 沒有 typed-array 士兵資料結構。
- 沒有 CountAuditor。
- 沒有固定時間步進測試。

## 封存

V1 已完整複製到 `legacy_v1/`，可獨立開啟 `legacy_v1/index.html`。
