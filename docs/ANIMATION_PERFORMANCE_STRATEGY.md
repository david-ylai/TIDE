# Task 02A 動畫效能策略

## 不變量

1. 一名存活士兵對應一筆 `SoldierStore` row 與一次 render dispatch。
2. LOD、畫質與效能模式不得減少邏輯或顯示士兵。
3. 動畫不建立 per-soldier timer、DOM 或閉包更新器。
4. 畫質只改視覺細節、前線名額、粒子與 pooled projectile 上限，不改 damage payload、release tick 或 impact tick。

## 資料配置

動畫狀態使用 `Uint8Array`、`Uint16Array`、`Uint32Array` 與 `Float32Array`。800 對 800 的 Task 02A 動畫狀態估算為 `152.0 KB`，不含既有位置與瀏覽器 Canvas 記憶體。

姿勢由 64 點 lookup table 預先建立。Renderer 根據畫質與 LOD 將 phase 映射到 8 至 64 個有效樣本，避免每名士兵每幀執行複雜 IK 或配置物件。

## 前線分級

`FrontlineSystem` 每個 group 只挑選 deterministic 視覺攻擊者：

- 低：每組近戰最多 36，弓兵最多 48。
- 中：每組近戰最多 72，弓兵最多 96。
- 高：每組近戰最多 120，弓兵最多 160。

未被挑選的士兵仍顯示並依 formation 移動，只是不建立完整 attack action。中、高畫質會把正在攻擊的前線士兵暫升到 LOD 1，攻擊完成後自然回到全軍基礎 LOD。

## 畫質差異

| 設定 | LOD offset | Pose samples | Projectile cap | FX cap | 其他 |
|---|---:|---:|---:|---:|---|
| 低 | +1 | 16 | 72 | 48 | 不做前線 LOD 提升；陰影與軌跡限 LOD 0。 |
| 中 | 0 | 32 | 180 | 90 | 預設；被選中的前線攻擊者升到 LOD 1。 |
| 高 | -1 | 64 | 280 | 140 | 全軍較細、前線 LOD 1、更多軌跡與陰影。 |

## 物件重用

箭矢與 hit/death/skill effects 經 `visual-object-pool.ts` 原地重用與 compact。超過畫質上限時淘汰較舊的視覺物件，不影響 AttackEvent 或傷害。陣列移除採 in-place write index，不在每幀建立新的 projectile/effect 陣列。

## Performance Lab

Debug 模式提供 100、400、800、1,000、2,500 對等規模，以及待機、行軍、前線、齊射、混合五種動畫負載。Overlay 顯示 logical、alive、rendered、LOD、完整/簡化動畫、前線數、箭矢、FX、FPS、render、animation、simulation 與動畫記憶體估算。

## 實測基準

環境：Codex in-app Chromium，1440x900，4x，短樣本，2026-07-17。數字是實測，不代表所有硬體。

| 800 vs 800 | Logical opening | Rendered opening | First-contact average FPS | Sample current FPS | LOD | Full frontline sample |
|---|---:|---:|---:|---:|---:|---:|
| 低 | 1,600 | 1,600 | 56 | 55 | 4 | 低 LOD 語意動畫 |
| 中 | 1,600 | 1,600 | 49 | 36 | 3，攻擊者升 1 | 293 |
| 高 | 1,600 | 1,600 | 36 | 34 | 2，攻擊者升 1 | 373 |

中畫質達成平均 45 以上，測試期間沒有長時間低於 30；低畫質達成平均 50 以上。`min` 包含場景啟動與自動化截圖停頓，因此不當作 1% low。仍需在目標桌機做 60 秒以上的 p95、1% low、JS heap 與 Canvas raster 長測。

## 後續選項

5,000 名逐人 Canvas 仍是 O(N) 並會降低 FPS。後續可先加入 dirty-region/OffscreenCanvas 實測，再評估 WebGL instancing；不得以隱藏士兵或一圖多人取代一人一顯示。
