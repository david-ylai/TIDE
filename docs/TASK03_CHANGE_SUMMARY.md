# Task 03 Change Summary

版本：Tidefront V2 v2.3.0

## 戰線流動

- `PlayerFormationSystem` 維護單一玩家 formation anchor，不再讓刀兵、槍盾兵、弓兵各自長距離追敵。
- 各兵種依 FormationData 的 roleLayout 追隨前排、前中排與後排角色帶。
- `FormationSystem` 以開戰列寬重排所有存活士兵；前排空缺後，後排在下一個 simulation step 取得前方 slot。
- 戰鬥中切陣只改 slot 目標，單位以 0.75 秒重整，不重建 SoldierStore，也不瞬移。

## 英雄隊形

- 戰士、弓箭手與法師都由 FormationData 指定專屬 hero slot。
- 有士兵存活時，英雄只在 slot leash 內接敵；超出 hard return distance 時停止追擊並回位。
- 遠程英雄只攻擊目前射程內目標，不為遠方敵人離開後排。

## 戰損與死亡

- `casualtyHealthScale` 由 6 下修至 2.4，使前線更早且持續出現傷亡。
- 倒地時間集中為 0.36 秒。
- Dead SoldierStore row 仍保留穩定 identity，由 `BattleRemainsRenderer` 逐名繪製倒地輪廓、武器／盾牌與我方傷兵十字。
- 殘留物只由 renderer 讀取，不參與碰撞、AI 或傷害。

## 傷兵復歸

- 所有我方 casualties 都是 wounded，`permanentDeaths` 固定為 0。
- `postBattleCount` 永遠等於 `openingCount`。
- CampaignManager 不再以戰損覆寫 armyRoster；下一戰重新依完整 roster 建立 BattleArmy。
- CountAuditor 會拒絕任何永久死亡、未完整復歸或名冊減員結果。

## 驗證

- 動態前排補位、英雄回位、平滑切陣、逐人殘留、全員復歸均有專用測試。
- 15 個關卡全部納入 smoke test。
- 800 vs 800 經實際 simulation step 後，仍維持 1,600 個 SoldierStore identity；LOD 不減少邏輯或顯示人數。
