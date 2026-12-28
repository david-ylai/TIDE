# STEP 09.01-F.7～F.9 ｜ 城內移動、全軍調度與攻城結算

本版以 src/battle-core/soldier-ai/siege-ai.ts 的 SiegeAI 作為一般攻城戰入口，沿用 [登城與城門](IDLEARMY_STEP0901_F123.md) 和 [前線與器械](IDLEARMY_STEP0901_F456.md)。未變更野戰結算，特殊核心占領關卡另行處理。

## 場景接線

每場只建立一個 SiegeAI。建構參數依序為 BattleRules、CityMap、城堡規模、開戰時守方總兵力、牆段、攻方士兵名冊、梯位、可破壞建築。用 reserve 預約梯位，ladder 和 structure 查詢狀態。同一場不要再單獨推進 SiegeFront。

~~~ts
const battle = new SiegeAI(rules, city, size, initialDefenders, sections, attackers, sites, objects);
const frame = battle.step(tick, beforeDamage, hits => {
  applySimultaneousDamage(hits.damage);
  updateDestruction(hits);
  return collectPostDamageSnapshot();
});
if (frame.phase === "finished") {
  settleOnce(frame.result);
} else {
  applyOrders(frame);
}
~~~

範例中的場景函式由整合端提供。tick 是連續的遊戲模擬步，第一筆為起點。每步先以命中前的 Body 清單處理器械彈體。回呼將 hits.damage 和同一步其他傷害統一結算一次，更新牆段、死亡與碰撞後，傳回完整 SiegeSnapshot。僅回傳指令，不直接改寫引擎中的士兵座標、HP、冷卻或畫面。

- alive 只含攻方存活士兵。攻方存活器械由 engines 的 hp 另計。defendersAlive 包含所有有效守軍，含目前看不到的守軍。全場士兵和器械使用不重複的數字 ID。regiment 在雙方間也需唯一。
- front 處理攀梯、城門、破口、器械、城牆、入口。busy 包含正在攀梯、架梯、排隊與需要安全落地的人。城內移動不會接管同一步仍有前線任務的人。
- tasks 是方陣任務，交由場景轉為下一步的入口、攻城、護衛及野戰候選。city 是本步街道指令。recovery 是全軍恢復狀態。進入出城決戰後，field 交回野戰指揮，牆上弓兵有合法射擊時仍可掩護，下城後再使用野戰移動。
- 控制、登牆及倒塌的語意沿用 F.1～F.6。回呼提供的 wall 含全部存活牆上守軍。engines、bodies、wall、foes 和 forces 應為同一步的更新結果。

## F.7 城內移動

CityMap 由實際地圖提供街道節點、雙向連線和建築矩形。每個節點有 x、y、z，位在牆上時另帶 section。可變通道標記 gate 或 breach，後者對應破口 ID。樓梯必須明示 stairs。每條連線用實際淨寬，streets.free 傳入扣除已在通行者後的剩餘寬度，streets.blocked 用於臨時封路。建築 roof 是絕對高度，裝飾物可以標為 decoration。地圖須將不可跨越的牆體和高低差反映在路網及遮蔽物中。

- 在路口傳入 CityActor 及候選敵軍所在節點。城市模組共用相同起點、寬度與通行資格的最短路徑計算。先檢查可直接交戰的目標，再選擇移動方向。以身位半寬檢查建築物，箭矢用戰鬥核心的拋物線檢查屋頂。
- move 提供下一段 step。場景逐步呼叫 advanceStreet(step, distance, travel, fighting)，travel 是平地本步可走距離。保留 distance 直到 arrived，再於新節點規劃，途中仍由場景執行碰撞及接戰。上樓 75%、下樓 85%、樓梯交戰 60%。滿載時改道或等待。騎兵、器械不走樓梯。守方近戰不登牆。攻方弓兵僅能前往已控制牆段。
- 城內進行近戰須同點或經可直接接觸的相鄰通道且三維距離足夠。弓手優先使用現有射界，再嘗試鄰近射點。stuck 和 avoidLink 用於解除局部受阻。騎兵 heading 需為目前衝鋒的單位向量。預設偏轉超過 30 度即停止本次衝鋒，沒有新增反覆後退或再次衝鋒冷卻。
- 未獲指定方陣目的地的自由追擊，預設每個目標最多派兩名移動追兵。已可接戰者照常攻擊。建議在 G 階段以實際兵力和地圖檢查追擊上限與轉向角度。

## F.8 全軍調度與僵局

forces 傳入方陣實際可達的任務選項。visible 依己方可觀察資訊填寫，pressure、losses、progress 是同尺度評分，travelTicks 用模擬步。capacity 是目標建議接納人數，按整個方陣分配，最後一隊可能跨過建議值。實際入口和樓梯仍受物理寬度限制。已交戰方陣保留任務。護衛只回應器械真實求援，包抄必須有正面牽制，未分派守軍保留為預備隊。

場景將實際進展寫入 progress，包括一般傷害、有效接近、裝填與占領等。器械命中、彈體飛行、有效架梯、攀爬、倒塌與開門也會由模組記錄。原地轉圈、重播動畫和重發命令不算進展。combatPossible 涵蓋任一方能有效交戰，breakthroughPossible 涵蓋仍有實際破城方式，不能只看剩餘兵數。

| 無進展時間 | 指令 |
|---|---|
| 2 秒 | 更新失效目標 |
| 4 秒 | 避開受阻路段，重算路徑 |
| 6 秒 | 放寬方陣跟隨偏好，保留碰撞限制 |
| 8 秒 | 解除原任務偏好，重新分配 |
| 10 秒 | 要求重新檢查雙方交戰與突破能力，下一步起可用 reassess 提供全圖複查 |

若已確定無交戰或突破方式，沿用城門獨立的 2 秒出城倒數，毋須額外等待 10 秒。已有可通行入口但無法接敵時，兩秒後讓具備樓梯路線且無法攻擊的守方弓手下城。不得用傳送解除僵局。

## F.9 結算

一般攻城戰限時 90 秒，20 Hz 下從起始步算滿 1800 步。同一步全部傷害結算完成後先判全滅。攻方仍有器械也算存活，雙方同時全滅由守方勝。最後一刻若僅守軍全滅，攻方勝。雙方仍存活才套用守方超時勝。finished 後重複呼叫會回傳原結果，不再次呼叫傷害回呼。場景端需自行防止重複播放及發獎。

## 驗證

~~~sh
node --import tsx scripts/step0901d.ts
node --import tsx scripts/step0901f.ts
node --import tsx scripts/step0901f456.ts
node --import tsx scripts/step0901f789.ts
node --import tsx scripts/step0811course.ts
~~~

測試使用合成路網及模擬快照，包含完整時限、同時傷亡及狹窄樓梯。正式地圖、實際移動與傷害接線、畫面驗收及大規模壓力測試仍需另行執行。
