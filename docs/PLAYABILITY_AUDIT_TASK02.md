# Task 02 可玩性稽核

日期：2026-07-16

## 工程檢查

- `npm run typecheck`：通過。
- `npm run lint`：通過。
- `npm run test`：21 files、73 tests 全數通過。
- `npm run audit:playability`：270 次戰役模擬，0 timeout。
- 三英雄的 balanced 與 single-troop 策略前五關完成率皆為 100%；不招募策略依設計在 1-4 最常失敗。

## 人工／瀏覽器流程

| 項目 | 結果 | 觀察 |
| --- | --- | --- |
| 第一關三英雄 | 通過 | 三張英雄卡與三種戰場技能均驗證；第一關勝率自動稽核各 100%。 |
| 100 vs 100 | 通過 | LOD 1，200 名實際繪製，前後排清楚。 |
| 400 vs 400 | 通過 | LOD 2，800 名實際繪製，軍團規模與戰線可辨。 |
| 800 vs 800 | 通過 | LOD 3，logical/alive/rendered 均 1,600。 |
| 四種陣型 | 通過 | 標準、盾牆、護弓與寬陣的 width/depth 預覽及 bounding box 不同。 |
| 戰士技能 | 通過 | 前線黃白號令光、英雄周圍 rally ring。 |
| 弓箭技能 | 通過 | 密集弧線箭雨與目標區缺口。 |
| 法師技能 | 通過 | 紫色法陣、範圍脈衝與密集敵軍傷亡。 |
| 1x 完整戰鬥 | 通過 | 列陣、行軍、齊射、接敵、壓制與結果可依序理解。 |
| 2x 完整戰鬥 | 通過 | 事件與戰線仍可閱讀。 |
| 4x 完整戰鬥 | 通過 | 用於快速驗證，事件仍顯示；不作為主要觀賞速度。 |
| 勝利流程 | 通過 | Result 顯示擊破、存活、永久陣亡、英雄傷害與招募入口。 |
| 失敗流程 | 通過 | 80 vs 600 可觸發我方潰退、英雄倒下與失敗 Result。 |
| 招募流程 | 通過 | 招募卡、倍率按鈕、總軍力與下一關流程均可操作。 |

## 可讀性檢查

- 軍隊規模：700/800 人形成多排軍陣，不再是細線或文字。
- 前後排：槍盾、刀兵、弓兵各有 role layer；英雄有 1.46 倍輪廓與光環。
- 陣型差異：四種陣型的正面寬度、縱深、錯列／包覆外形均不同。
- 優勢：HUD 兵力、士氣與地面 battleline 同步；PRESSURE 會推移戰線。
- 技能：三英雄皆有獨立 Canvas 效果，不只是倍率改動。
- 事件：只在階段或重大事件顯示，不逐擊洗版。
- UI 遮擋：1366x768 的上下 HUD 與可收合摘要沒有遮住主要接敵線。
- CountAuditor：所有 Performance Lab 擷取點均為 count ok；沒有 mismatch。

## RWD / 解析度

| 尺寸 | Body scroll | 主要操作 | 結果 |
| --- | --- | --- | --- |
| 390 x 844 | 無 | HUD、1x/2x/4x、技能與底列可見 | 通過 |
| 768 x 1024 | 無 | 準備與戰鬥控制在 viewport 內 | 通過 |
| 1024 x 768 | 無 | compact HUD / dock 可操作 | 通過 |
| 1366 x 768 | 無 | 全部主要按鈕可點 | 通過 |
| 1600 x 900 | 無可見捲軸 | Canvas 與 overlay 完整 | 通過 |
| 1920 x 1080 | 無可見捲軸 | 軍隊不因寬螢幕橫向拉散 | 通過 |
| 2560 x 1440 | 無 | HUD max-width 與自動鏡頭正常 | 通過 |

部分 in-app browser 在 fractional DPR 回報 document scrollWidth/Height 多 1 px，但 `html/body/#app` 均為 `overflow: hidden`，實際沒有可操作捲軸或內容裁切。

## Console / 錯誤

- 完整 UI 巡覽未出現 fatal 畫面、未捕捉到未處理例外。
- automated test、typecheck 與 lint 無錯誤。
- 既有 PhaseMachine illegal-transition 測試會刻意輸出一則 warning，屬測試預期。

## 已知問題

- Codex in-app browser 約 30 Hz，無法由本輪數據推論一般 60 Hz 瀏覽器的上限。
- 2,500 vs 2,500 的最低取樣 FPS 為 10，極端規模仍有明顯 frame spike。
- Performance Lab 是審核工具，不寫回戰役；正式主選單不顯示該技術資訊。
- 戰鬥中陣型切換刻意未開放，避免尚無重整成本時形成無成本操作。

## 證據

瀏覽器截圖位於 `review_output/task02/screens/`；測試與 build logs 位於 `review_output/task02/logs/`。

