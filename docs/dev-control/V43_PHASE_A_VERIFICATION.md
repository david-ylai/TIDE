# V4.3 Phase A｜R053–R066 精簡技術紀錄

基準：aa5376895fd83e5341ff54972ff593cb708ecbed／試玩 2612132035。
本批程式基準：c71c7699f92a616d8fd98654e1ebe93e6926a8f4。試玩名稱 2612132233，建置完成時間 2026-12-13T22:33:45+08:00。最終交付提交及公開部署以 playtest-build.json 為準。

## 授權及範圍

2026-12-13 使用者初步接受 V4.2 Phase C／D 整體觀感，授權 R053～R066。
不是 ChatGPT 工程核准，R045～R049 仍待複驗，174 個正式節點及歷史驗收不改寫。
不開發 R067～R074、招募、養成、部署編輯、地圖、技能、正式美術或後續 Phase。

## 實作與資料流

```text
provisional UnitCatalog（沿用現行 V4.2 值）
  -> configureUnitCatalog / resolveArchetype + validation
  -> ArmyBattle configuration + BattlePolicies.unitProfile
  -> deployArmies / SoldierStore
  -> 同一 movement / collision / terrain / targeting / combat / projectile / charge
  -> gameplay facts + readonly BattleView -> Renderer（不能改戰鬥）
```

- src/idlearmy/data/unit-archetypes.ts：五個具名定義；重量明確標示 pending-design，不填虛構數字。
- src/idlearmy/battle/unit-archetypes.ts：純解析、唯讀快照、屬性覆寫接口及投影到現有核心設定。可由既有 unitProfile 策略依等級／品質／角色選值，不定成長公式。
- src/idlearmy/progression.ts／battle/deployment.ts／scenario.ts：正式 swordsman 與歷史 infantry 分離；共用 infantry 物理內核，只有 V4.3 配置接受正式 ID。戰鬥及觀測均有 archetypeId，原方陣／軍團／士官歸屬不變。
- shield 使用自己的屬性及 doctrine，不因共用 infantry 內核而被迫使用劍士屬性。一般三近戰、弓兵及騎兵仍共用原有策略，沒有五套完整 AI。
- src/battle-core/melee-behavior.ts／combat.ts：選用 attackDot 注入接口在起手與命中檢查；正式預設未指定，不偷偷加入新攻擊角度。
- 單獨的 bow 相容配置保留已接受的高地規則；正式寬橋使用原 1／2／3／4 陣幾何與實體半徑。更改正式體積後仍需重新驗證通行尺度，本批沒有改體積。
- 不改 V3.1 UnitKind、存檔或入口；沒有新增正式 V4 存檔，因此沒有存檔 migration。

## 盾牌事件契約

僅 V4.3 的 directionalDefenseFacts 選用開關啟用追溯資料。
原本的百分比護甲／地形／防禦乘法次序不變；只有實際 beforeShield > dealt 才發 shieldBlocked。
事件包含攻擊／投射物識別、來源、目標、tick、實際面向、來向、方向類別、factor 及 prevented。
amount 固定為 0，這是減傷事實，不是第二次傷害。實際 HP 僅由原傷害路徑扣除。
DamageObservation.defense 保存唯讀方向資料。傷害／死亡由既有 health observer 發送，
其後同 tick 的 attackHit／shieldBlocked 以 ID 關聯，不把三個事件當成三次扣血。
沒有機率格擋、無敵或新傷害公式；係數 1 不產生假格擋。渲染弧線依事件當時面向，只使用真格擋事實。
舊規則的事件串流不新增事實；新增版的序號／摘要因 shieldBlocked 而改變屬預期協定差異。

## 節點對應（全部尚待外部驗收）

| 節點 | 本批工程狀態 | 程式／證據 | 剩餘條件 |
| --- | --- | --- | --- |
| R053 | IMPLEMENTED／局部通過 | UnitCatalog、resolver、deployment；測試 A | 正式基礎數值、成長及配平未定 |
| R054 | PARTIAL | 體積、武器、投射物、衝鋒投影及角度注入；A／B | 重量數值與作用公式尚未實作；不以欄位假裝生效 |
| R055 | IMPLEMENTED／局部通過 | shield doctrine／維線凝聚；B／U1 逐 tick | 人工觀感及正式外審 |
| R056 | PARTIAL | directionalDefense、方向分類、shieldBlocked；B | 正式角度、機率與減傷倍率未定 |
| R057 | IMPLEMENTED／局部通過 | pike range 及 legalThrust；B | 正式武器數值未定 |
| R058 | PARTIAL | 後排／跨方陣真實命中、可注入 cone；B | 正式武器有效角及判定政策未定，預設不強加 |
| R059 | PARTIAL | 原 charge.isBracedAgainst；D 三組控制 | 重量、拒馬角度及反制公式未定 |
| R060 | IMPLEMENTED／局部通過 | swordsman ID、短兵器策略、開闊／橋面比較；A／B | 正式數值及人工確認 |
| R061 | IMPLEMENTED／局部通過 | 原 ranged-line、highland-bows；C／U3／U4 | 不新增退射，正式射程仍未定 |
| R062 | IMPLEMENTED／局部通過 | 真實 launch／飛行／命中／HP；C | 事件前後不可誤算多次傷害 |
| R063 | IMPLEMENTED／局部通過 | terrain／arrow travel；C 與既有局部回歸 | 正式地圖仍不在本批 |
| R064 | IMPLEMENTED／局部通過 | 速度、半徑及橋面；D／U7 | 衝後友軍 4.6 仍是試玩值；敵軍／地形仍用 6.2 |
| R065 | PARTIAL | 首衝、拒馬、衝後普通近戰；D | 正式起速、重量及衝撞數值未定；只保留單輪首衝 |
| R066 | IMPLEMENTED／局部通過 | K3 路線逐 tick、硬障礙實際繞行；D／E | 已知混戰少量繞行僅保留，不重新微調 |

## 暫用值（不是正式設計決定）

| 兵種 | HP | 攻擊 | armor 比例 | 移速 | 距離 | 實體半徑 | 週期／前搖秒 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 劍士 | 54 | 15 | .32 | 51.975 | 14 | 4.6 | .585714 / .18 |
| 盾兵 | 54 | 15 | .32 | 51.975 | 14 | 4.6 | .585714 / .18 |
| 長槍 | 34 | 12 | .12 | 49.665 | 27 | 4.4 | .678571 / .225 |
| 弓兵 | 24 | 12 | .02 | 48.51 | 185 | 4 | .928571 / .315 |
| 騎兵 | 46 | 17 | .15 | 87.78 | 17 | 6.2 | .821429 / .165 |

這些值已含既有 140% 攻速，沒有再乘一次。盾牌 dot .7／factor .8、拒馬 dot .35、
既有 charge／counter 倍率都只是原型沿用，不是新加固定剋制倍率。
通用武器 cone 測試注入 .5 只為證明接口消費，正式 preset 沒有套用。
R042、重量、成長、方向公式與正式攻防點數語義仍需使用者決定。

## 測試與比較摘要

測試位置：tests/idlearmy-v43-units.test.ts 的 A～E 五組（可含必要子案例）。
原始資料：v43a-integration.txt（6 檔 67 項）、v43a-units.txt（20 項）、v43a-targeted.txt（15 項）、v43a-boundaries.txt（2 項）、v43a-cohesion.txt（2 項）及 v43a-ownership-fill.txt（4 項）。各次有重疊，不相加冒充獨立測例總數。Typecheck／Lint 原始輸出為 v43a-typecheck.txt／v43a-lint.txt；管理一致性檢查通過，174／174。
沒有跑全遊戲、全戰役或千人效能測試。

Web Build 通過（v43a-build.txt）。390×844 Edge 觸控模擬通過八場新舊切換、140%／1×、
實際畫面變化、暫停、重置、2×／4×、兵種診斷、存活與繪製人數一致及歷史入口（v43a-mobile.txt）。
本機舊 Vite 服務起初仍載入舊發布 metadata；重啟後確認 2612132233。公開發布後再核對來源 SHA、
manifest、頁面及實際戰鬥；手機尺寸模擬不等於 Android／iOS 真機觀感驗收。

- 注入個案實際移動 71.21；起手 tick 11／25／39／54…，有效命中 tick 14／28／43…，不是只比設定欄位。
- 同一投射物條件：正面 30 個格擋事實、側面及背面 0；實際傷害 6.528／8.16／8.16。關閉減傷（factor=1）亦沒有假格擋。
- 長槍 92 次真實命中，其中 23 次跨前方友軍盾兵；超距及硬障礙檢查仍由原核心執行。
- 劍士開闊／受限的實際展寬 123.46／96.78，兩場皆 26 人參戰、非法移動 0；不為放入兩排而加射程。
- 高地入口自然戰鬥：417 次發射、236 次有效投射物命中，tick 300 後仍有 86 次命中；合法登坡場為 106／88、後半段 24，非法地形穿越皆 0。
- 等人數、等種子、前列部署參考距離 329 的騎兵比較：正面槍陣／無槍陣／側面槍陣攔截為 7／0／4，首衝為 0／6／0；普通近戰事件 42／51／49。側向接近後長槍可以實際轉向迎擊，不強制側擊必勝。
- K3 增加實體障礙控制：非法穿越 0，騎兵仍有 32 次對弓兵真實傷害，沒有取消碰撞或指定固定包圍位置。
- 八組逐 tick 對照保留 HP、位置、朝向、軍團／方陣／角色、槽位、目標、冷卻、攻擊與首衝狀態及結算。只正規化預期的 session／事件序號、新兵種識別及防禦 metadata。
- 舊版 52／132 人完整狀態與邏輯事件 SHA-256 保持 aa53768 已保存的值；V4.3 五兵種新輸入／新防禦事件亦經完整回放逐 tick 雜湊一致。

## R045～R049 技術複驗交接

保留 V42_FRONTLINE_VERIFICATION.md、V42_FRONTAGE_REVALIDATION.md、V42_PHASE_D_VERIFICATION.md 等歷史證據；
本批只補現行版本的相容性與實際行為資料，不改寫原 A／B 或外部結論。

| 節點 | 本批補充 | 尚不能據此宣告的事項 |
| --- | --- | --- |
| R045 | 八個自然短場每 tick 歸屬、角色、槽位、位置與意圖和基準一致 | 不是人工正式驗收 |
| R046 | 保留劍／盾兩排與長槍縱深策略，射程合法性及 pike 真實命中 | 舊「三排」與後續已接受戰鬥設計的規格核對仍交外審 |
| R047 | 劍士實際展寬與全員參戰；沒有恢復僵硬編制 | 不以累計參戰代替持續品質 |
| R048 | 自然傷亡與現行補位軌跡相容；附初始前排死亡附近實際回填觀察 | 近似回填不是 AI 唯一指派的完整證明 |
| R049 | 盾槍 23 次真支援；三個同兵種敵陣都有真傷害 | 這不是所有同兵種支援條件的完整驗收 |

凝聚觀察的中央 80% 橫向跨度：劍士平均 98.25、盾兵 76.68；不是改 HP 或移速達成。
兩個自然短場各觀察到 5 名初始前排死亡，其中各有 4 處在位置容許範圍內被同方陣成員實際移入：
U1 為 2／2／17／3 ticks，U2 為 33／7／5／2 ticks；各有 1 處沒有記錄到回填，沒有強行完成缺口。
這是依實際位置與位移的觀察，不冒充唯一補位指派或全部缺口成功。原始紀錄在 v43a-ownership-fill.txt。
上述補充由 ChatGPT 決定是否足以複驗，R045～R049 仍是 REVALIDATION_REQUIRED。

## 界線與 Phase B

單一核心、屬性解析、兵種識別、方向／事件及既有策略已可接續使用，未發現本批造成的重大戰鬥退步。
9 個功能實作／5 個部分實作送審，不等同 14 個正式通過；現行正式核准 45、歷史核准 50（含 5 個待複驗），分母仍為 174。
尚未確認參數不阻止本批其他功能，但正式重量／角度／配平並未就緒；進入 Phase B 仍需本批技術複驗、
具體規格及新的使用者授權。完成發布後停止，不自行進入後續 Phase。
