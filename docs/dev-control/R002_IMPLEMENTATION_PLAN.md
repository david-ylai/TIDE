# IDLEARMY｜R002 模組化架構實作方案

**狀態：待審方案，不是已確認規格或開工授權。** R001 正式外部回執匯入後，仍需明確授權才開始。保持單一戰鬥模擬，保留 V3.1 現有玩法和 V4.0 原型行為，不交付 R003 以後的功能。

## 現有依賴與處置

| 模組 | 目前程式依賴 | R002 處置 |
| --- | --- | --- |
| `BattleSimulation` (`simulation.ts`) | 兩版共用；串接移動、碰撞、攻擊、事件及固定步進，直接使用 V3.1 `expeditionBalance`，也建立 `RunEffects` 及現有視圖。 | 保留步進順序、時序、生命週期與結果輸出；注入時序／地形／戰鬥策略，跑局部前後對照，不增加第二個模擬迴圈。 |
| `SoldierStore` (`soldier-store.ts`) | 共用個體身分、HP、受傷及死亡；預設屬性取 `troops`，型別帶 V3.1 `UnitKind`／`HeroKind`。 | 保留原儲存及個體 ID 語義。建兵入口傳入已解析屬性、兵種鍵與角色身分；V3.1 自行適配英雄，V4 只提供原型方陣及士官。 |
| `SpatialIndex` (`spatial-index.ts`) | 共用 RBush 空間查詢；仍引入 V3.1 balance 與兵種型別。 | 接收中立座標、陣營、索引查詢參數和候選篩選，保持鄰近查詢／重建策略不變，不把兵種相剋寫進索引。 |
| `CombatSystem` (`combat.ts`) | 通用部位包括計時、射程、碰撞地形判定、命中及傷害事件；混有英雄技能、遠征獎勵、格擋及衝鋒規則。 | 保留事件、攻擊節奏及結算；由規則介面供應技能、傷害修正與合法攻擊判定。英雄、獎勵與舊制相剋數據留在 V3.1；V4 原型所需同值以 V4 資料明列，不引用 V3.1 規格。 |
| `FormationMarch` (`formation-march.ts`) | 小隊錨點、隊列與補位共用；同時匯入 V3.1 `aiRules`、地圖、兵團指揮及高地策略。 | 共用行軍幾何、隊形幾何、局部避讓；由版別提供指揮／地形配置及路線策略。保留一隊一錨點，V4 正式支援機制不在這輪補完。 |
| `ArmyBattle`、`deployment.ts`、`outcome.ts` (`src/idlearmy/battle/`) | V4 軍團／方陣建兵、120 秒、剩餘戰力；目前 `ArmyBattle` 仍讀 V3.1 `expeditionBalance.hz`／`RegimentFormation`，透過 `prototypeOpposingContactScale` 等維持原型。 | 保留 V4 生命週期與每戰重新部署；隔離正式 V4 規則與原型資料。不得把暫時戰力／平手設定變成正式預設。共用地形幾何可以沿用，V3.1 關卡與養成不可成為傳遞依賴。 |
| `createBattleView` (`view.ts`)、`BattleEvents` (`events.ts`) | 現有 getter／凍結視圖及事件可沿用；現有投影暴露 `hero`、`visualTier` 等 V3.1 欄位，仍與可變核心物件連動。 | 定義跨版唯讀契約：逐兵穩定 ID、陣營、方陣、角色標記、座標／朝向、HP、狀態與 tick；公開事件只給 ID、tick、事件類型及必要參數。V3.1 畫面透過版別投影延續舊欄位，不把核心物件交給渲染器。 |

## 目標依賴圖

```mermaid
flowchart LR
  V3["V3.1 入口與版別規則：英雄／關卡／獎勵"] --> P["中立契約：單位屬性／時序／地形查詢／戰鬥策略"]
  V4["V4 入口與版別規則：軍團／方陣／結算"] --> P
  C["單一戰鬥核心：固定步進／Store／空間／碰撞／攻擊"] --> P
  V3 --> C
  V4 --> C
  C --> R["唯讀 BattleView 與按 tick 排序的 BattleEvent"]
  Canvas["既有 Canvas 2D／除錯畫面"] --> R
  Three["未來 3D Renderer 與平台外殼"] --> R
  Test["無畫面短測試"] --> C
```

依賴箭頭代表使用方向。由兩版入口組裝介面；核心只依賴中立契約，不回頭 import 版別資料、Canvas、DOM、瀏覽器時計或存檔。第一輪可在原檔漸進抽出策略，不搬整個目錄。共用投影可先以 tick 邊界的唯讀查詢實作，不每幀深拷貝戰場；若未來跨 Worker，再在介面外做有版本、可重用緩衝的資料交換。

## 預計修改與驗收

1. **固定可對照基線。** 列出 `simulation.ts`、`soldier-store.ts`、`spatial-index.ts`、`combat.ts`、`formation-march.ts` 與傳遞依賴。以現有時序、部署及輸入建立兩版各一個短場景；記錄逐 tick 出手／死亡、存活數及結算。只用既有控制方式，不新增種子系統。
2. **收斂共用契約。** 提案新增 `src/battle-core/contracts.ts` 與規則組裝模組；修改上述模組及必要的 `movement.ts`、`terrain.ts`、`regiment-formation.ts` 依賴。V3.1 在 `src/expedition/battle/engine.ts` 所在層組裝；V4 在 `src/idlearmy/battle/army-battle.ts`、`deployment.ts`、`src/idlearmy/data/foundation.ts` 所在層組裝。驗收：自 V4 模擬入口追蹤靜態及傳遞匯入，不能到達 V3.1 兵種、balance、英雄、關卡、遠征獎勵或養成；改動 V3.1 fixture 不改變相同 V4 fixture 的輸出。
3. **鎖定渲染方向。** 以 `view.ts` 與 `events.ts` 為起點，接回既有 `src/expedition/rendering/renderer.ts` 與 V4 sandbox 消費方式；必要時用相容轉接，不調整正式畫面。驗收：兩版都能在無 `window`、`document`、Canvas 的環境載入、部署、戰鬥及結算；測試 renderer 不能改變 HP、位置或集合，單位 ID 一對一，渲染頻率不影響步進及結果。
4. **局部回歸。** `typecheck`、`lint`、`tests/idlearmy-foundation.test.ts`、`tests/idlearmy-melee-terrain.test.ts`、選定 V3.1 碰撞／橋梁／高地或戰況案例，另加依賴邊界與唯讀／雙入口短測試。維持 120 秒、既有地形／攻擊時序、士官死亡後持續作戰及永久資料隔離。前後核對生命、傷害、死亡、存活及結算；任何差異須說明，不能只把子系統重新命名。

**排除：** 資料導向儲存、完整分層排程、RNG 層、正式 3D 美術或引擎替換、平台封裝實作、新兵種或技能、經濟／養成及大型效能最佳化。效能與正式平台達標不列為 R002 已完成。

## 跨平台與技術決策

- **Android／iOS：** 先保留 TypeScript 戰鬥核心與 Web 原型。WebView 外殼有可行途徑，例如 [Capacitor 平台文件](https://capacitorjs.com/docs/getting-started/environment-setup)，但 iOS 需要 macOS／Xcode 建置及真機驗證。風險包括 WebView CPU／GPU、GC、熱降頻、記憶體、前後台中斷、離線存檔與觸控。先用唯讀接口和宿主適配隔離，STEP 09 用真機量測後才選殼與渲染器。
- **3D：** [Three.js `InstancedMesh` 文件](https://threejs.org/docs/pages/InstancedMesh.html) 提供同材質／幾何的批次提交途徑；每名士兵仍有獨立 instance、transform 與邏輯 ID。骨架、動畫資料、陰影、LOD、視圖複製成本及 CPU 模擬仍需測量，批次不保證千人達標。若 WebView 不達標，使用同一契約換宿主／渲染器或評估原生模擬；後者有重做與行為一致性的高成本，不列入 R002。
- **Steam Windows：** 評估獨立桌面外殼，沿用模擬與投影；Steam 發行、桌面安裝、儲存路徑、控制與解析度為後續獨立工作，見 [Steamworks 平台文件](https://partner.steamgames.com/doc/store/application/platforms)。本輪無 Windows 發行或 Steam 測試證據。
- **請 ChatGPT 決策：** (1) 是否接受先保留一份核心、以規則注入而非全面搬檔；(2) V4 原型同值資料是否明列為暫時設定，哪些舊兵團／地形策略可中立化共用；(3) 唯讀投影是否先用同執行緒按 tick 消費，延後 Worker 與平台選型；(4) 驗收必跑的 V3.1 短回歸案例及可接受的行為差異門檻。尚未決定的基礎戰力、平手、技能及協同數值不要由原型倒推。

## STEP 06～10 規格缺漏

依 [設計紀錄](../IDLEARMY_Design_Record_2026-12-08.md) 的十步路線、STEP 06 與附錄 B。下列是待決議議程，不是本輪開發項目。

| 步驟 | 尚待確認 |
| --- | --- |
| STEP 06 資源與養成 | 三種資源已定；6.1 配方、6.2 A／B／C 取得方式仍為草案。6.3～6.10 缺城市產量、離線上限／領取、招募／擴編／升級／轉職成本、方陣解鎖及經濟週期。 |
| STEP 07 地形與關卡 | 正式地形類型、幾何／高差通行與射線政策、部署格及敵軍規模分布、攻城目標、進度與解鎖、關卡／地形驗收場景。保留已定的世界征服方向，不套 V3.1 的 15 關配方為正式 V4。 |
| STEP 08 長期遊戲體驗 | 關卡評等與獎勵、首通／重打、防守事件及未接事件處理、軍團與精銳里程碑、長線內容量和循環節奏。 |
| STEP 09 技術架構與原型 | 手機裝置矩陣與 SLO、效能分級測法、3D／外殼選型、存檔與版本遷移、背景／恢復策略及真機驗證門檻。R002 只是共用模組及讀取契約。 |
| STEP 10 數值平衡與測試 | 基礎戰力／平手、兵種與技能參數、勝率與通關時間、兵力／效能目標、裝置與戰鬥回歸矩陣、發布驗收標準。 |
