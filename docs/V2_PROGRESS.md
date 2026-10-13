# V2 Progress

## v2.4.1 / rout and recovery economy

- 士氣崩潰後敗方原地停止，不再沿戰場後退；0.8 秒收束後直接結算。
- 勝利軍資倍率提高至 1.3。
- 低資金戰敗時補足至少 30 金幣，可先招募增援再重試同一關。
- 戰敗招募不推進 stage，BattleResult 與補給仍維持 idempotent。
- Save schema 更新為 v4，支援 v2／v3 自動遷移。

## v2.4.0 / Task 04 complete

- 士氣改由固定上方 HUD 顯示，不再跟著士兵或世界座標移動。
- 主選單改為逐名繪製軍陣、英雄、旗幟與行軍動態的全畫面戰場。
- 由既有 BattleState 推導短暫戰況提示，沒有改動戰鬥數值、AI 或關卡資料。
- 新增地面接戰痕跡、箭矢、軍旗、格擋火花與可靜音的輕量程序化音效。
- 桌機、平板與手機均維持固定 HUD、可操作命令列與無 body 捲動版面。
- 15 關 smoke test 與 800 vs 800 一人一顯示規則持續納入驗證。

## v2.3.0 / Task 03 complete

- 玩家共同 formation anchor、兵種角色帶與 cohesion 推進：完成。
- 前排傷亡後依固定列寬重排存活 slot，後排立即補位：完成。
- 戰士、弓手、法師英雄專屬 slot 與回位 leash：完成。
- 戰鬥中標準、盾牆、護弓切換與 0.75 秒平滑重整：完成。
- 普通士兵有效耐久下修、0.36 秒倒地與逐人戰場殘留：完成。
- 所有我方戰損改為傷兵，下一場依完整 ArmyRoster 復歸：完成。
- 15 關 smoke、800 vs 800 步進與一人一顯示守恆測試：完成。

## v2.2.1 / Task 02A complete

- 刀劍、長矛、弓箭獨立程式化動作：完成。
- Fixed simulation tick release / impact / recovery：完成。
- SoldierStore 動畫 TypedArray 與 deterministic variants：完成。
- FrontlineSystem、前後排動畫分級與 LOD 0 至 4 語意：完成。
- 低、中、高畫質與 pooled projectile/effect：完成。
- Performance Lab 五種動畫模式與 100 至 2,500 對等規模：完成。
- Task 02A 8 個專用測試：完成；完整套件 29 files / 81 tests。
- 800 vs 800 一人一顯示、中低畫質參考 FPS 與瀏覽器截圖：完成。

## v2.2.0 / Task 02 complete

- 全視窗 UI、響應式 HUD、軍勢摘要與命令列：完成。
- 四種大軍陣、CameraController、BattlePresentation 與英雄技能表現：完成。
- 100 至 2,500 對等規模瀏覽器取樣與 Task 02 截圖：完成。

## v2.1.0 / Task 01 complete

- Campaign core loop：完成。
- 24 名刀兵初始 roster 與 zero-roster guard：完成。
- 每兵種傷亡、傷兵恢復、永久陣亡與跨關 roster：完成。
- 勝利 / 失敗 / retry / recruitment / next-stage flow：完成。
- 三英雄真實上場、Q 技能、冷卻、被動與倒地：完成。
- PhaseMachine pause single source of truth：完成。
- Battle 與 Campaign CountAuditor：完成。
- Save schema v3 與續玩：完成。
- 800 vs 800 一人一顯示：完成測試。
- 30x3x3 前五關可玩性 audit：完成。
- 實機 browser flow 與截圖：完成。

## Existing V2 foundation

- Vite / TypeScript / Canvas 2D。
- SoldierStore TypedArray 與 ArmyGroup combat。
- Formation、terrain movement、LOD 0-4。
- UnitVisualDefinition、SpriteAtlas、PNG/sprite-sheet contract、procedural fallback。
- 三章十五關資料。

## Next recommended work

1. 用相同 30-seed 方法擴充至 15 關，特別檢查 Boss 與章節轉場。
2. 調整第一章刀兵海效率，讓平衡兵種配置有更明顯優勢。
3. 補完整升級 UI 與 upgrade-to-combat verification。
4. 在目標桌機與手機硬體執行 60 秒以上 FPS、1% low、p95 frame time 與記憶體長測。
5. 評估極端 5,000 人的 OffscreenCanvas 或 WebGL instancing，維持一人一顯示。
6. 保持 UnitVisualDefinition 介面不變，逐步導入正式素材。
