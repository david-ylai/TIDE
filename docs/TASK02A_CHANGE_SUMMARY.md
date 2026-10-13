# Task 02A 修改摘要

版本目標：Tidefront V2 v2.2.1

## 完成內容

- 新增 fixed-tick `AttackEvent` 與 `AttackAnimationSystem`，damage 從排程時移至 impact tick。
- SoldierStore 新增 action/state/tick/phase/variant/facing/target/frontline/trigger TypedArray。
- 刀兵、槍盾兵、弓箭手分別具備揮砍、收矛直刺、舉弓拉弦與放箭姿勢。
- 弓箭在 release tick 生成 pooled projectile，在飛行後 impact tick 才結算。
- 新增 FrontlineSystem 視覺攻擊者分級、低中高畫質與 LOD 0 至 4 武器語意。
- 新增 projectile/effect object pool、畫質 cap 與 Performance Lab 五種動畫模式。
- 英雄普攻接入共用武器姿勢與 fixed-tick action target；技能與數值不變。
- 新增 8 個 Task 02A 專用測試，完整套件為 29 files / 81 tests。

## 保留事項

- Task 01 戰役、傷亡、招募、存檔與 15 關資料未改。
- Task 02 全視窗 UI、鏡頭、Formation 與戰鬥 presentation 未改。
- 800 vs 800 仍為 1,600 個 SoldierStore row 與逐人 render，不以一圖多人替代。
- 未導入正式 PNG；SpriteAtlas fallback 架構保持可替換。
