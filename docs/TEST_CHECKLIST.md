# Test Checklist

## Automated

- [x] 新戰役 roster 固定為 24/0/0。
- [x] zero roster 不能啟動 BattleEngine，且沒有 fallback。
- [x] Campaign roster、Battle opening、ArmyGroup 與 SoldierStore 每兵種一致。
- [x] casualty、wounded、permanent、recovered、postBattle 等式。
- [x] BattleResult 只 finalize 一次。
- [x] 勝利發獎、開招募、確認後才 stage + 1。
- [x] 失敗取得低資金補給、不推進，可招募後重試同一 stage。
- [x] 同一 battleId 重送不會重複發獎或扣兵。
- [x] 招募 +1/+10/+50/+100/max 與金幣不足狀態。
- [x] 三英雄建立、普攻、被動、Q 技能、冷卻與倒地。
- [x] PAUSED 時 tick、傷害與 cooldown 不變。
- [x] Save v3 正常讀寫、v2 migration、缺失與損壞存檔。
- [x] Performance stage snapshot 不讀 Campaign current stage。
- [x] CountAuditor Battle/Campaign mismatch 偵測。
- [x] Renderer 一人一顯示與英雄分離計數。
- [x] 800 vs 800 共 1,600 名士兵逐名 render。
- [x] 三章十五關資料驗證。
- [x] 17 個 test files、58 個 tests 全數通過。

## Playability audit

- [x] 30 seeds x 3 英雄 x 3 策略，共 270 組前五關戰役。
- [x] 三英雄首關勝率皆 100%。
- [x] 零招募可通過 1-1 至 1-3，於 1-4 失敗。
- [x] 平衡招募與單一兵種招募皆可完成前五關。
- [x] 270 組皆無 timeout、NaN 或 Infinity。

## Browser audit

- [x] 三英雄各自完成 1-1：準備 -> 戰鬥 -> Q -> 勝利 -> 招募 -> 1-2。
- [x] 暫停時可視兵力不變。
- [x] +10 刀兵後 24 -> 34，重新整理後續玩仍為 34。
- [x] 零招募路線於 1-4 顯示失敗、金幣 0、同關重試。
- [x] 800 vs 800 HUD 顯示雙方 800，Canvas 正常顯示。
- [x] 1366x768、1440x900、1920x1080 與 390x844 可操作，body overflow hidden。
- [x] 實測流程 console error 為 0。

## Commands

- [x] `npm install`
- [x] `npm run typecheck`
- [x] `npm run lint`
- [x] `npm run test`
- [x] `npm run build`
- [x] `npm run audit:playability`
