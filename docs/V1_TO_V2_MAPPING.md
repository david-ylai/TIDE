# V1 to V2 Mapping

| V1 檔案 | V2 模組 | 狀態 |
| --- | --- | --- |
| `src/config/heroes.js` | `src/data/heroes.ts` | 已移植概念與中文名稱 |
| `src/config/units.js` | `src/data/troops.ts` | 已移植三兵種 |
| `src/config/enemies.js` | `src/data/enemies.ts` | 已移植敵軍類型概念 |
| `src/config/terrains.js` | `src/data/terrains.ts` | 已移植地形效果為純資料 |
| `src/config/chapters.js` | `src/data/stages.ts` | 已移植三章十五關 |
| `src/config/upgrades.js` | `src/data/upgrades.ts` | 已移植為純資料，移除 apply 函式 |
| `src/game.js` 狀態 | `src/app/*` | 已拆 Campaign/UI/Battle 概念 |
| `src/game.js` 戰鬥 | `src/battle/*` | 已建立軍團式原型 |
| `src/game.js` 繪圖 | `src/rendering/*` | 已建立 CanvasRenderer |
| `src/game.js` 招募 | `src/army/recruitment-system.ts` | 已建立批次招募 |
| V1 UI | `src/ui/screen-manager.ts` | 已建立可執行 V2 UI 原型 |

## 尚未完整移植

- V1 英雄技能的完整視覺與數值效果。
- V1 每個地形的精細畫面裝飾。
- V1 死亡十字架特效，V2 目前著重一人一顯示與戰損統計。
