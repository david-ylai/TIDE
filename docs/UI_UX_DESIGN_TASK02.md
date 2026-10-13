# Task 02 UI / UX 設計

## 參考原則

本版參考 Art of War: Legions 的中央軍團焦點、TABS 的部署／戰鬥責任分離，以及 UEBS 的大軍團鏡頭容納方式。只採用資訊層級與操作原則，不複製任何圖片、角色、商標或圖示。

Tidefront 的識別為深色中世紀奇幻 HUD、黃銅重點色、米白文字、深綠戰場與繁體中文。程式化角色、地形和技能效果均由專案自行繪製。

## 色彩與字體

| 用途 | 色彩 |
| --- | --- |
| 深色底 | `#07100f` |
| 強調面板 | `#172522` |
| 主要文字 | `#f3f0df` |
| 黃銅／主要操作 | `#e2bd5c` |
| 我方 | `#65c7e8` |
| 敵方 | `#e36e62` |
| 英雄／技能 | `#b58bed` |

字體採 `system-ui, "Noto Sans TC", "Microsoft JhengHei", sans-serif`。標題與數字用重量建立層級，不使用負字距或依 viewport 連續放大字級。

## Game Shell

```text
+-------------------------------------------------------------+
| Canvas: terrain + armies + effects                           |
| +----------------------- top HUD --------------------------+ |
| | stage | player morale / VS / enemy morale | speed/pause | |
| +----------------------------------------------------------+ |
| [player summary]                       [enemy summary]        |
|                                                               |
|                     battlefield                               |
|                                                               |
|       [hero HP + Q skill] [formation status] [camera]         |
+-------------------------------------------------------------+
```

Canvas 占滿 `game-shell`，所有 UI 使用 absolute overlay；浮動摘要可收合且不改變 Canvas 尺寸。正式模式只有玩家需要的資訊，Debug 另層顯示。

## 各畫面

### 主選單

- 標題與程式化戰場背景為第一視覺焦點。
- 僅顯示新戰役、繼續、版本與存檔提示。
- 無存檔時繼續按鈕 disabled；技術資料只在 Debug overlay。

### 英雄選擇

- 三張大型 Hero Card 並列，內含輪廓、定位、被動、技能、適配兵種與風格。
- 單擊卡片只改預覽；按「選擇此英雄」才透過 Controller 確認。

### 關卡情報

- 以 dossier 顯示 active Stage 的章節、地形、敵軍、估計兵力、首領、建議與獎勵。
- 不混用 Performance Stage；raw ID 僅 Debug 可見。

### 戰前準備

- Canvas 顯示敵我列陣預覽；下方 dock 顯示英雄、總兵力、四個 Formation Card 與開始戰鬥。
- 切換陣型會重新計算 formation slots 並平滑移動，不只改按鈕顏色。

### 戰鬥

- 上方 HUD 只保留關卡、士氣、兵力、倍速、暫停與設定。
- 左右軍勢摘要是 overlay drawer；下方只保留英雄技能、陣型狀態與鏡頭重置。
- 戰鬥中不提供無成本陣型切換，避免顯示尚未完整實作的操作。

### 結果與招募

- Result 是保留戰場背景的勝敗 Modal，摘要優先，詳細資料可展開。
- Recruitment Card 提供 x1、x10、x50、x100 與最大招募，更新後立即反映總軍力。

## 按鈕狀態

- Normal：深綠表面、清楚邊框。
- Hover：邊框與亮度提高。
- Active：1 px 下壓回饋。
- Selected：黃銅邊框及選取標記。
- Disabled：降低 opacity 並停用 pointer 操作。
- Primary：黃銅實色、底部陰影；只用於流程主操作。

## 1366 x 768

- HUD 單列；底部 dock 在 viewport 內。
- Canvas 仍為全視窗，世界鏡頭使用約 820 px 中央安全寬度，左右空間供 overlay 使用。
- Debug overlay 左下顯示時不改變 layout；正式模式預設隱藏。
- `html/body/#app` 均為 100% 且 `overflow: hidden`，無 body 捲動。

## 1920 x 1080

- Canvas 依 viewport 提高解析度，世界畫面維持上下推進比例，不把軍隊橫向拉散。
- HUD 與 dock 受 max-width 約束並置中；左右留給背景與可收合摘要。
- Camera 依 living bounds 自動 fit，不用 CSS 拉伸世界。

## 窄螢幕

- `< 768px` 收斂次要欄位、隱藏長標籤，速度鍵以兩列 compact control 呈現。
- 上方 HUD、中央戰場與下方操作仍在同一 viewport；底部按鈕不離開安全區。

## Debug 規則

- 只可由 `?debug=1`、F3 或 Performance Lab 開啟。
- 顯示 FPS、render/sim time、logical/alive/rendered、LOD、FX 與測試情境。
- 正式 UI 不顯示工程 ID、CountAuditor 字樣、memory 或 draw-call 資訊。

