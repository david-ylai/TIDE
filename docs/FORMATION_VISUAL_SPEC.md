# Formation Visual Specification

## 目標

每名士兵保有自己的 formation slot、stable visual offset、位置、死亡與補位。排列函式接受任意人數，不以 700 人特例硬編碼，也不以圖示代表多人。

## 排列公式

`calculateFormationLayout(count, width, spacingX, spacingY, shape)`：

- `capacity = floor(width / spacingX)`，至少 1。
- 1 至 36 人：`ceil(sqrt(count * 2.2))` 人／排。
- 37 至 160 人：`ceil(sqrt(count * 2.5))` 人／排。
- 161 人以上：`clamp(round(count / 14), 24, 60)` 人／排。
- 盾牆乘 0.90、寬陣乘 1.18、護弓乘 0.96，再受 capacity 限制。
- `rows = ceil(count / perRow)`。

700 人標準陣型在寬度容許時為約 50 人／排、14 排。不同群組依兵種各自分層，形成前排、第二線與後排，而不是把全軍排成單一長列。

## 間距與穩定偏移

- 刀兵 X 14、槍盾兵 X 15、弓箭手 X 13 world units。
- Y 間距由 formation data 提供：盾牆 11、標準 13、護弓／寬陣 14。
- SeededRandom 只在建立 slot 時產生小幅偏移；每幀不重新亂數。
- 盾牆偏移最小，標準奇數排有 0.34 間距錯列，護弓邊緣依排數形成包覆深度。
- 士兵以 `min(1, dt * 5)` 平滑移至 slot，不瞬移。

## 四種陣型

| 陣型 | 戰場寬度倍率 | 視覺 | 系統效果 |
| --- | ---: | --- | --- |
| 標準 | 0.58 | 中等寬度、中等縱深、錯列 | 通用 frontage / protection 1.0 |
| 盾牆 | 0.46 | 集中而厚、前排整齊 | frontage 0.85，遠程保護 1.18 |
| 弓兵保護 | 0.62 | 刀兵包覆，弓兵額外收窄至 72% | frontage 0.95，遠程保護 1.30 |
| 寬陣型 | 0.72 | 最大正面、較低縱深 | frontage 1.15，遠程保護 0.92 |

## 兵種與英雄層次

- 槍盾兵在最前線，刀兵位於前中排，弓箭手在後排。
- 戰士英雄位於前線中央；弓箭英雄後排中央；法師中後排。
- HeroRenderer 以一般士兵約 1.46 倍尺寸繪製並加固定成本光環。

## 切換規則

- 戰前可自由切換；Controller 更新 selectedFormation 並重新套用所有群組 slot。
- formation revision 讓預覽／Renderer 知道排列已更新；單位以既有插值自然重整。
- 戰鬥中目前鎖定戰前部署，避免無成本瞬間改陣；HUD 明確顯示「戰前部署已鎖定」。

## 人數一致性

- `SoldierStore.createdCount`、alive flags 與 Renderer 逐名繪製。
- LOD 0 至 4 只切換單兵細節，slot 與人數不變。
- 800 vs 800 實測 logical 1,600、alive 1,600、rendered 1,600。

