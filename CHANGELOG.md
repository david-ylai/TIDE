# Changelog

## IDLEARMY｜V4.2 C.3.9 騎兵接戰與窄橋（試玩 2612131625）

- 衝後近戰依實際路段進度保留或放棄恢復路線，讓失效位置不會持續被選回。
- 窄橋相向等候的騎兵可到橋頭外側列隊，保留通行許可與硬障礙。M1、K6 可切換至上一試玩版。

## IDLEARMY｜V4.2 C.3.8 友軍碰撞（試玩 2612131117）

- 騎兵首衝耗盡後以步兵半徑計算友軍碰撞、掃掠及站位預留；敵軍、障礙與畫面用原身體半徑，保留原轉向。
- 五個代表場景可切回試玩 `2612131053`。M1 仍有繞圈，未採用衝後加快轉向。

## IDLEARMY｜V4.2 C.3.7 騎兵續戰（試玩 2612131053）

- 首衝耗盡的騎兵改由共用近戰負責；三個相鄰敵陣維持錐形，一對一開闊面仍可展開。
- 六個騎兵／劍士對照優先顯示，保留弓兵；新試玩版本使用台北建置完成時間命名。

## IDLEARMY｜V4.2 C.4.1.1 弓兵重新接戰

- 平地射位仍優先，但不再以非零高度一律排除可射擊位置。比較方陣合法路線及射位，在必要時沿既有坡道上攻。
- 保留現有可用攻擊與高地駐守；射線、格位、碰撞及動態通路變更均沿用現有規則。

## IDLEARMY｜V4.2 C.3.6／C.4 試驗

- 錐形行軍近敵展寬，保留未完成首衝者的有限進軍時窗，個別衝後直接進共用近戰。
- 高地弓兵尋找同平台合法射位；平地弓兵重新選擇存活敵陣及可抵達的地面射位。
- 加入寬戰線、三組只變更部署的對照，以及入口續戰、兩波索敵、窄橋通行權檢查。

## IDLEARMY｜V4.2 方陣地形、騎兵與特殊入口

- 高地以方陣共用進度與轉角座標行軍，保留逐兵碰撞及合法近戰；平地弓手可試射高地、高地保留駐守。
- 新規則由實際接近形成錐形；保留首衝與共用近戰接管。加入最小固守及可重播通路開閉驗證。

## IDLEARMY｜V4.2 C.2.1～C.3.2 修正

- 弓兵以實際可射擊為行軍轉換條件。高地 A 修復繞行及坡口通行，新增正面斜坡 B、入口與實際軌跡。
- 騎兵分開整陣機動及逐人首次衝撞，接觸後使用共用接戰及歸隊流程。保留歷史規則與同配置對照。

## IDLEARMY｜V4.2 C.2／C.3

- 弓兵逐人保留合法射位，不主動退射，失去戰線後重新推進；高地守軍保留原合法射擊加成。
- 騎兵以整陣合法淨空判斷側翼，首次衝撞後轉普通近戰；保留狹地與正面架槍限制。
- 獨立 C.2、C.3 規則與回歸證據、新手機試玩首頁、同兵力中央／外側比較及 150 人五兵種共存短場。保留 B.5.1、C.1 歷史入口。

## IDLEARMY｜V4.2 B.5.1、C.0、C.1

- B.5.1 落單士兵可沿有限、合法的中繼路線重新接入活戰線；保留 B.5 同攻速對照。
- C.0 引入選用近戰策略，停用時與 B.5.1 逐步相同。C.1 在 Sandbox 試驗劍士、正面盾兵和盾後長槍，新增四個同屬性部署對照。試玩有兩個公開入口，不更動 V3 或任何正式配平。

## IDLEARMY｜V4.2 戰鬥品質 Phase A

- 新實驗規則 `v4-engagement-experiment-1` 讓短兵器接敵後找合法局部攻擊位置，保留行軍、友軍軟碰撞、敵軍阻擋及硬地形。不調整武器射程、基礎傷害、隊伍速度或 20 Hz；一般近戰不再位移擊退。
- Sandbox 新增相同配置的 A～D 新舊比較。保留 `v4-frontline-v3` 及其他歷史規則；整陣側壓、戰區分配、正式兵種均未開發。

## IDLEARMY｜V4.2 人工觀感第二次補強

- `v4-frontline-v3` 按實際可命中的接戰位置、合法路徑與已占區域分工。後續方陣完整選擇單側路線，有空間才壓上；保留 v1/v2。
- 新增同場景比較、方陣標籤及可切換接戰狀態。不調整傷害、射程、碰撞或 20 Hz。

## IDLEARMY｜V4.2 接敵穩定性與跨方陣協同

- 新增 `v4-frontline-v2`：穩定接戰槽位、目標鎖定、位移遲滯與唯一補位；保留 `v4-frontline-v1` 及早期規則。
- 原型長槍兵可沿合法路段走到獨立步兵方陣後方，跨友軍以實際射程命中。不加傷害倍率、不更動碰撞尺寸或 20 Hz。新增七個原型 Sandbox 預設。

## IDLEARMY｜V4.2 第二批戰線與結算

- `v4-frontline-v1` 加入近戰三排、局部外展、缺口填補及同兵種後備。仍用既有實體碰撞、傷害與目標機制；士官陣亡不停止本陣作戰。
- 新增新版 Sandbox 直達入口與五個測試 preset；驗證 120 秒的絕對剩餘戰力、注入式早結算／平手政策與歷史規則。

## IDLEARMY｜V4.2 第一批單兵接戰

- 以 `v4-engagement-v1` 修正窄口許可無法取消，以及可攻擊目標、射程重驗、致死位移與遮蔽問題；保留歷史規則與原型攻防數值。
- 新增 Sandbox／Headless「V4.2 單兵接戰」測試場，驗證狀態、改令封路、武器時間與戰損事件；未新增正式部署、養成、技能或兵種。

## IDLEARMY｜V4.1 第三批移動與碰撞

- 新增 `v4-movement-v3`：以實際可通行寬度切換單／雙列、多陣共用窄口後重新展開，以及依有效移動進度限制脫困嘗試。
- 開放測試用地形封閉與重開指令，方陣共享路徑與不可達快取隨地形修訂重建；保留舊規則、碰撞尺寸及 20 Hz。
- 補足移動中敵線、戰線缺口及合法騎兵繞行回歸；重測新版 500／1,000／2,000 人平原和壅塞實戰。不變更正式配平。

## IDLEARMY｜V4.1 第二批移動與碰撞

- 採認 V4.0.1 封版、V4.1 首批 A／B 明確通過；本批七節點待審。
- 故障場不再接受後續指令；CLI 以程式來源、乾淨度與設定區分同源重現與跨版本比較。
- 新版 V4.1 提供逐兵轉向、方陣共享繞路、友軍相向讓路及硬障礙逐段檢查；舊 V4.1、V4.0／V3.1 照原規則。
- 補真實接戰、穿越缺口、騎兵側翼與空間索引回歸，不調整正式兵種平衡。

## IDLEARMY｜V4.0.1 架構強化批次

- V4 建立集中式設定及策略結果檢查；維持現有兵種、兵力配平、20 Hz 與 120 秒規則。
- 邏輯事件與特效序號分離，新增有界跨 tick 消費、終局攻擊取消及外部訂閱保護。V3.1 事件格式維持。
- Sandbox 可輸出手動操作與除錯資料、重置釋放舊場；無畫面快速、逐 tick trace 及批次共用原模擬。
- 重新執行大軍接戰基準與前後行為比對；不新增 V4.1 功能、節點、正式美術或版本發布。

## IDLEARMY｜V4.0 里程碑與 V4.1 首批移動

- 採認 V4.0 18／18，保存基準、Web Build、短場重播及整合回歸。
- 獨立 V4.1 規則止住外緣牆面擠出問題，為接戰前落後成員提供有限時間的跟隨窗口；保留舊規則版本的重播。
- 補齊方陣方向、槽位及移速逐 tick 證據，並新增 Sandbox 行軍預設。

## IDLEARMY 4.0.0-alpha.1｜最後一批基礎架構

- 新增版本化規則、V4 攻擊及結算事件、每場獨立種子，保留既有配平。
- Sandbox 與無畫面 CLI 共用場景、測試指令及 ArmyBattle，提供可重現的 JSON 結果。
- 登錄 R010、R011、R013、R014 已外部驗收；R015、R016、R012、R017、R018 各自待審。

## IDLEARMY 4.0.0-alpha.1｜R010、R011、R013、R014 開發分支

- 新增可選用的三類決策間隔，保留預設行為與固定 20 Hz；加上第 2400 tick 先命中再結算的回歸。
- Sandbox 提供 1x／2x／4x，暫停恢復不補算跨界時間；快進結算保持獨立。
- 登錄 R007～R009 外部驗收，並補全 R109～R126 新美術方向參考，不製作資產。

## IDLEARMY 4.0.0-alpha.1｜R007～R009 開發分支

- 新增同一場實戰的逐 tick 回歸，覆蓋 Canvas／無畫面一致、凍結雙方名冊與跨場隔離、固定步進及長幀上限。不更動遊戲程式。
- 依使用者轉交的獨立審查登錄 R031、R006 通過；R007、R008、R009 各自待審。

## IDLEARMY 4.0.0-alpha.1｜R031／R006 開發分支

- 新增 RBush 線性查詢參考與索敵回歸，不改查詢語義。
- 建立 500／1,000／2,000 人的可重現無畫面接戰基準。暫存陣列試驗未改善整體，保留實測與比對、不改遊戲程式。

## IDLEARMY 4.0.0-alpha.1｜R003～R005 開發分支

- 新增軍團、方陣與單兵模型的邊界及隔離測試，不改遊戲邏輯。
- 使用者採認的 ChatGPT 對話可直接登錄，保留既有回執與程式版本；一般更新不自動撤銷驗收。

## IDLEARMY 4.0.0-alpha.1｜R002 開發分支

- V3.1／V4 共用固定步進、單兵儲存、空間索引、攻擊及方陣演算法，各自注入規則，V4 不匯入 V3.1 遊戲設定。
- 新增同執行緒唯讀逐兵及事件視圖，既有 Canvas 除錯顯示器改由宿主接入。未改遊戲平衡、存檔或包裝版本。

## 2.4.1 - 2026-07-23

### Rout resolution

- 士氣崩潰後敗方停止攻擊並原地維持，不再向後撤退拖長追擊時間。
- ROUT 表現固定收束 0.8 秒後直接結算勝負，仍保留逐名士兵與當下傷兵結果。

### Recovery economy

- 勝利軍資倍率由 1.0 調整為 1.3，讓正常招募成長更有餘裕。
- 低資金戰敗時補足至少 30 金幣；補給只透過一次性 BattleResult 套用。
- 戰敗也可進入招募整備，完成後停留原關，不會誤推進戰役。
- Save schema 更新為 v4，v2／v3 存檔與舊式勝利招募 session 可自動遷移。

## 2.4.0 - 2026-07-23

### Command HUD and battlefield menu

- 移除跟隨世界座標移動的紅藍量表，改由固定上方 HUD 顯示全軍士氣、士氣狀態、兵力、戰鬥階段與戰線優勢。
- 主選單改為全畫面程序化戰場：逐名繪製前後軍陣、英雄、旗幟、行軍動態與戰役摘要，不依賴正式圖片。
- 新增可靜音的輕量程序化戰鼓、行軍、接敵、齊射、戰損、切陣與勝負音效。

### Battle readability

- 從既有 BattleState 推導側翼壓力、敵方遠程火力、前線缺口、正面壓力與敵軍動搖提示，不修改傷害、AI 或兵種數值。
- 新增地面接戰痕跡、行軍軌跡、插地箭矢、軍團旗幟與槍盾格擋火花；視覺效果沿用既有物件池與上限。
- 士氣、戰況提示與陣型切換維持螢幕 UI；戰場只保留低干擾的世界內線索。

### Verification

- 新增 Task 04 主選單、固定士氣 HUD、戰況推導與戰鬥 UI 測試。
- 保留十五關 smoke test 與 800 vs 800 一人一顯示驗證。

## 2.3.0 - 2026-07-23

### Formation flow and combat feel

- 新增玩家共同 formation anchor、兵種角色帶與隊形 cohesion；前排傷亡後，存活士兵依固定列寬立即取得前方 slot。
- 英雄依職業維持專屬 formation slot，遠離軍隊時停止追擊並回位。
- 戰鬥中可切換標準、盾牆與護弓陣型，單位平滑重整而不瞬移或重建 SoldierStore。
- 普通士兵有效耐久比例由 6 下修至 2.4，倒地時間改為 0.36 秒。
- 新增逐人倒地殘留、武器／盾牌與我方傷兵十字；殘留不參與戰鬥邏輯。

### Wounded recovery

- 所有我方戰損都判定為傷兵，永久死亡固定為 0。
- Campaign armyRoster 不因戰損減少；下一場 BattleArmy 依完整名冊重新建立。
- CountAuditor 新增全員復歸不變量，結算 UI 明示所有傷兵下一關歸隊。

### Verification

- 新增動態補位、英雄 leash、平滑切陣、死亡殘留與完整復歸測試。
- 15 關全部納入 smoke test，800 vs 800 經實際步進後仍保留 1,600 個逐人 identity。

## 2.2.1 - 2026-07-17

### Weapon animation and impact timing

- 新增刀劍 READY/WINDUP/STRIKE/IMPACT/FOLLOW_THROUGH/RECOVERY、長矛 RETRACT/THRUST/HOLD/RETURN 與弓箭 RAISE/DRAW/AIM/RELEASE 動作。
- 使用 simulation tick 排程 release、projectile flight 與 impact；Renderer 不結算傷害，暫停與 2x/4x 不會跳過命中。
- SoldierStore 新增 action、tick、phase、variant、facing、target、frontline 與 trigger TypedArray，沒有 per-soldier timer。
- 新增 deterministic FrontlineSystem 抽樣、中高畫質前線 LOD 1 提升、低中高畫質上限與 pooled projectile/effect。

### Verification

- 新增 8 個 Task 02A 測試，完整套件為 29 files / 81 tests。
- 800 vs 800 仍逐名顯示 1,600 人；短樣本中畫質平均 49 FPS，低畫質平均 56 FPS，高畫質平均 36 FPS。
- 新增動作規格、命中時序、效能策略、15 項人工稽核、低中高比較與武器動作截圖。

## 2.2.0 - 2026-07-16

### Full-screen game UI

- 以全視窗 Canvas + overlay HUD 取代舊有三欄 Dashboard，主選單、英雄選擇、關卡情報、準備、戰鬥、結果與招募各自使用獨立畫面。
- 正式 UI 集中使用繁體中文，Debug 資訊只由 `?debug=1`、F3 或 Performance Lab 開啟。
- 新增可收合軍勢摘要、單列士氣 HUD、底部英雄技能命令列與 1366x768 / mobile responsive 版面。

### Army presentation

- 重建 24 至 1,000 人可共用的 Formation Layout；700 人標準陣型約 50 人一排、14 排。
- 標準、盾牆、弓兵保護、寬陣型具有不同寬度、縱深、slot 外形與實際效果。
- 新增 CameraController、地形背景快取、英雄辨識、齊射、接敵、死亡、技能與潰敗 Canvas 表現。
- 新增 DEPLOYMENT、ADVANCE、OPENING_VOLLEY、CLASH、PRESSURE、ROUT、VICTORY、DEFEAT 表現階段。

### Verification

- 自動測試擴充為 21 files / 73 tests。
- 瀏覽器實測 100、400、800、1,000、2,500 對等規模；LOD 不降低士兵數，800 vs 800 為 1,600 名實際繪製。
- 新增 Task 02 UI/UX、Camera、Formation、Battle Presentation、效能與可玩性文件及完整審查截圖。

## 2.1.0 - 2026-07-16

### Campaign core loop

- 將新戰役初始 roster 明確設為 24 名刀兵，移除 BattleEngine 的隱性 24 人 fallback。
- 建立 `ArmyRoster` 集中操作，Battle 以 `beforeBattleRoster` 快照建立 ArmyGroup 與 SoldierStore。
- BattleResult 改為每兵種傷亡列，並保證每場只 finalize 一次。
- 勝利才發獎、進入招募並推進；失敗不發獎、不推進，可重試同一關。
- 招募 session 支援 `+1 / +10 / +50 / +100 / 最大`，防止同一勝利重複領獎或重複開啟招募。

### Heroes and phases

- 戰士、弓箭手、法師皆建立真實 HeroState、Renderer 與戰鬥行為。
- 新增職業被動、普攻、Q 技能、冷卻、受傷與倒地流程。
- `PhaseMachine` 成為暫停唯一來源，BattleState.paused 為同步衍生狀態。
- Performance Lab HUD 改讀 active BattleState stage snapshot。

### Count integrity and persistence

- CountAuditor 擴充為每陣營、每兵種的 group/store/rendered audit，以及 Campaign 傷亡與招募等式。
- Count mismatch 會阻止 roster 寫回、下一關推進與存檔。
- Save schema 更新為 v3，保留舊存檔 roster 並補上 Task 01 欄位。

### Verification

- 自動測試擴充為 17 files / 58 tests。
- 新增 30 seeds x 3 英雄 x 3 策略的前五關可玩性 audit，共 270 組戰役。
- 實機瀏覽器驗證三英雄、Q 技能、暫停、勝敗、招募、存檔續玩、800 vs 800 與響應式尺寸。

## 2.0.0

- 建立 Tidefront V2 TypeScript/Vite 架構。
- 封存 V1 至 `legacy_v1/`。
- 建立 SoldierStore、ArmyGroup、LOD renderer、CountAuditor、資料驗證與三章十五關配置。
- 建立 UnitVisualDefinition、SpriteAtlas、SpriteUnitRenderer 與 ProceduralUnitRenderer fallback。
