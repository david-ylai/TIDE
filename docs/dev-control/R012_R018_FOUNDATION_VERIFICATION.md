# R015、R016、R012、R017、R018｜V4.0 基礎架構收尾

起點 `1b449821d4748b8e00f54f848af450fa05dc91d1`。依授權順序完成五項，各保留原編號、依賴與 A／B 條件。精緻 Q 版中世紀設計不變；不開發 V4.1、不定案正式技能數值或正式勝負策略。

## R015｜遊戲設定資料化

- **A**：[ArmyBattleConfiguration](../../src/idlearmy/battle/contracts.ts) 分開標示設定版本和規則版本，承載既有兵種屬性、攻移防／地形參數、方陣限制、單兵容量、AI 決策間隔與技能描述。版本化規則在每場建立核心前擷取為巢狀唯讀快照；戰力評估及技能仍為獨立策略介面。
- **B**：[兩套暫用接戰設定](../../src/idlearmy/data/sandbox-configurations.ts) `prototype-v1`／`prototype-seed-probe-v1` 使用不同步兵 HP 與戰力策略。各傷半血後，同樣 22 名角色的剩餘戰力分別為 21.5／22。另檢查局部設定突變不影響既有場、地形及容量仍透過設定生效，R002 版本隔離測例繼續確認 V3.1 不共享設定。

## R016｜戰鬥事件系統

- **A**：沿用既有 `projectileLaunched`、`damage`、`death` 及投射物結束事件；V4 增加 `attackStarted`、`attackHit`、`attackCancelled`、`battleSettled`、`armySkillCast`、`armySkillHit`。出手用 `attackId`、投射物用 `impactId`、軍團命令用 `castId` 關聯。反擊等沒有一般起手的命中、無個別施術者的軍團事件及結算，允許對應欄位為 null。Logic facts 以同步訂閱取得完整串流，畫面視圖只提供當前 tick 的唯讀快照。
- **B**：實際箭矢追蹤出手、發射、命中、傷害、死亡、結算各一次；無效起手及失去目標的在途箭獨立驗證。測例核對事件 ID、tick、順序、來源／目標、跨場訂閱隔離、取消訂閱及巢狀內容不可寫。零表現事件預算下，邏輯事件內容和順序不變。
- V4 增加的事件會占用原共用序號，完整事件摘要預期改變；V3.1 不啟用新增的起手／命中紀錄。三場[修改前](evidence/R016-default-before.stdout.txt)／[修改後](evidence/R016-default-after.stdout.txt)比較排除新增種類、識別序號及投射物的新關聯 ID，保留舊事件的相對順序與內容、HP、座標、目標、攻擊冷卻、投射物及結算。[比對輸出](evidence/R016-default-comparison.stdout.txt)

## R012｜每場獨立隨機種子

- **A**：[SeededRng](../../src/battle-core/seeded-rng.ts) 使用 uint32 種子及 `mulberry32-v1`。每場擁有自己的狀態，只有明確採用 RNG 的策略取樣；原型探針只選事件目標，不造成傷害或改軍團能力。
- **B**：小場測例錨定五個 RNG 輸出向量，逐 tick 比較兩次同種子戰鬥及事件。同 tick 多筆指令保留輸入順序；tick N 指令在 N 完成後、N+1 前執行，初始指令為 0。種子 42／43 改變五次探針的目標序列，但傷害時序與結算一致。僅驗證同測試環境，不宣稱跨平台位元級一致。

## R017｜Battle Sandbox

- **A**：[BattleScenario](../../src/idlearmy/battle/scenario.ts) 一份資料獨立描述兩軍、兩軍方陣兵種／階級／等級／兵力、部署點、地形、設定／規則版本、種子及測試指令。現有 Sandbox 選單使用接戰、時限、種子三個內建設定；可把同型別的自訂輸入傳給 `mountSandbox`，不加入正式部署介面。
- **B**：自訂案例以 26／22 人驗證不同方陣等級和位置，拒絕錯誤種子、版本、地形、重複軍團、缺失與場外格位及未定義技能。Sandbox 控制測例驗證切場、載入新戰鬥、120 秒、探針指令及結果；開始、暫停、倍速、單步與快進沿用。[瀏覽器局部輸出](evidence/R017-browser.stdout.txt)

## R018｜Headless Simulation

- **A**：[runHeadless](../../src/idlearmy/battle/headless.ts) 與 Sandbox 共用 `ScenarioBattle`，直接呼叫 `ArmyBattle.step`，不依賴 DOM、Canvas 或瀏覽器。輸出版本、種子、結算狀態、勝方、原因、tick、秒數、兩軍剩餘戰力、存活／陣亡（含士官）、事件與指令摘要。CLI 另輸出正規化輸入 SHA-256 與逐 tick／事件 SHA-256，排除不具決定性的 session/event ID。
- **B**：同 seedProbe 輸入下，Sandbox 實際控制器與 Headless 的完整摘要比對一致；預設與匯出的 JSON 重播完全一致。[2399 tick 輸出](evidence/R018-unsettled.stdout.json)為 `incomplete` 且無勝方，[2400 tick 輸出](evidence/R018-time-limit.stdout.json)按 22／11 絕對戰力正常結算一次。

## 重現

```powershell
npm run --silent battle:headless -- --preset seedProbe --print-input
npm run --silent battle:headless -- --input docs/dev-control/evidence/R018-seed-probe.input.json
npm run --silent battle:headless -- --preset timeLimit --max-ticks 2399
```

- [探針輸出](evidence/R018-seed-probe.stdout.json)、[JSON 重播](evidence/R018-seed-probe-replay.stdout.json)、[CLI 比對](evidence/R018-cli-comparison.stdout.txt)。
- [Typecheck](evidence/R012-R018-typecheck.stdout.txt)、[Lint](evidence/R012-R018-lint.stdout.txt)及 [10 檔 112 項局部 Vitest](evidence/R012-R018-targeted-tests.stdout.txt)全數通過。本輪沒有執行完整遊戲測試或戰役，也未重測大量新增 V4 事件的效能成本。
