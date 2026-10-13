# Task 02A 攻擊動畫人工可玩性稽核

檢查日期：2026-07-17  
環境：Codex in-app Chromium，1440x900，Debug Performance Lab  
版本：Tidefront V2 v2.2.1

## 結果

| # | 檢查 | 結果 | 證據 |
|---:|---|---|---|
| 1 | 刀劍有預備、揮砍、命中、回收 | PASS | 100 vs 100、高畫質、前線模式；白色弧形揮砍與回收可辨識。 |
| 2 | 長矛有收矛、直刺、命中、拉回 | PASS | 同場盾牌維持前方，矛尖沿軸線伸縮，不共用刀劍動作。 |
| 3 | 弓箭有舉弓、拉弓、放箭、恢復 | PASS | 齊射模式在 projectile 前捕捉到 30 名滿弓動作，release 後回復。 |
| 4 | 箭矢在放箭時出現 | PASS | release 樣本 `Arrows 7`；`bow-release-sync` 驗證同 tick 只生成一次。 |
| 5 | 敵人在正確時間受擊 | PASS | melee impact 與 bow projectile impact 測試均在指定 tick 才扣血。 |
| 6 | 前排真的交戰 | PASS | 100 vs 100 前線模式 `Front 66 / Full 66`。 |
| 7 | 後排補位或待命 | PASS | 800 vs 800 中畫質 first contact `Idle 1,112`，前線另行攻擊。 |
| 8 | 800 vs 800 有戰爭感 | PASS | 開戰 1,600 人逐名顯示；接敵畫面仍可見前後排與兩軍戰線。 |
| 9 | 1x 有觀賞性 | PASS | phase 時間以秒數配置，蓄力、命中與回收可逐段觀看。 |
| 10 | 2x 仍看懂動作 | PASS | phase 次序保留；自動測試與人工切換均通過。 |
| 11 | 4x 無動作與傷害錯位 | PASS | fixed tick 逐步消耗，測試未跳過 release/impact；壓力截圖於 4x。 |
| 12 | 低畫質仍分辨三兵種 | PASS | LOD 4 保留短劍弧、長矛直線/盾塊、弓形輪廓。 |
| 13 | 暫停後完全停止 | PASS | `animation-pause.test.ts` 驗證 tick、phase、damage 在 pause 不變。 |
| 14 | 正式模式無動畫 debug 文字 | PASS | Overlay 僅在 `?debug=1` 或 F3 顯示，正式戰鬥 HUD 不含工程狀態。 |
| 15 | 無 console error、NaN、Count mismatch | PASS | console warning/error 空；畫面無 NaN/Infinity；`battle count ok`。 |

## 800 對 800 實測

| 畫質 | Opening logical/rendered | 接敵平均 FPS | 當下 FPS | LOD | 動畫狀態 |
|---|---:|---:|---:|---:|---|
| 低 | 1,600 / 1,600 | 56 | 55 | 4 | 前線採低 LOD 攻擊語意。 |
| 中 | 1,600 / 1,600 | 49 | 36 | 3，攻擊者 1 | 接敵樣本 Full 293。 |
| 高 | 1,600 / 1,600 | 36 | 34 | 2，攻擊者 1 | 接敵樣本 Full 373。 |

此為短樣本，`MIN 15 至 23` 包含場景啟動與自動化截圖停頓，不視為 1% low。中、低畫質達成任務參考平均 FPS；高畫質未設定硬門檻，實測值完整保留。

## 截圖

- `review_output/task02a/screens/task02a_sword_attack.png`
- `review_output/task02a/screens/task02a_spear_thrust.png`
- `review_output/task02a/screens/task02a_bow_draw.png`
- `review_output/task02a/screens/task02a_bow_volley_release.png`
- `review_output/task02/screens/20-archer-skill-arrow-rain.png`
- `review_output/task02a/screens/task02a_mixed_hit_death.png`
- `review_output/task02a/screens/task02a_800v800_medium_clean.png`
- `review_output/task02a/screens/task02a_800v800_low.png`
- `review_output/task02a/screens/task02a_800v800_high.png`
- `review_output/task02a/screens/task02a_debug_animation_panel.png`

未錄製 WebM；影片是非必要項，沒有延誤程式、測試或審查包。
