# V4.1 第二批｜轉向、方陣路由、避讓與碰撞

基準：外審 GitHub `8c7f2348f5c59cc47652f55a4fea0174a6ac6dd9`；V4.0.1 程式 `cd3e5db1d37dc3acf93f087f9129f361a84ec63e`，V4.1 首批 `4491a06c7a490fa1a4d777ff77f169f8ca5c0afb`。使用者轉交 V4.0.1 封版及 R020／R021／R022／R023／R025 各 A/B 通過；正式 24／174、V4.1 6／18。本批七節點分別待外審。

本批程式與測試基準：`72206aab80ec4e62ecb3645949351dce966fd9ef`。七節點各自保留原 A／B 驗收條件及實測註記，後續管理提交不改受審版本。

## 前置修正

- [故障保護](../../src/battle-core/simulation.ts)：核心錯誤保存 tick／訊息、原錯誤仍回報；同一場不得再推進、施放探針技能、擊倒士官或消費排程指令。Sandbox 可載入乾淨的新場。故障摘要不判勝、不重新讀取故障的戰力策略。
- [重播識別](../../src/idlearmy/battle/reproduction.ts)：CLI 回傳來源及目前 commit、程式指紋比對和警告。有未提交程式碼、來源未知或程式不同，標示 `cross-version-or-unverified`，而非精確重現。新紀錄可辨別同一程式樹的不同管理提交。只含 SHA 的舊檔只在乾淨且 SHA 相同時認定同源；跨版本仍允許比較，但配置內容、策略與 RNG 版本的既有檢查不放寬。

## 七節點實戰證據

| 節點 | A／B 結果 | 實作或證據 |
| --- | --- | --- |
| R024 | 舊步兵掉頭有 3 tick 的行走位移朝向身後；新版步兵及騎兵均為 0。實測最大角速 0.4500／0.2925 rad/tick，受控場景首步在 tick 13／17，之後能改向往東。開闊單兵反轉時兩兵種各沿單一旋轉方向至起步。 | [轉向及前進](../../src/battle-core/movement.ts)、[姿勢／衝鋒](../../src/battle-core/motion.ts)。數值為測試原型，不是正式配平。 |
| R026 | 兩陣各 11 人都繞到實障礙後；舊版局部 waypoint 也能抵達，但沒有可共用的全域轉折點。新版兩陣從相反側繞行，22 單位中心安全距離、0 穿越、全場 4 次圖搜尋；封死的牆雙向合計只查 2 次並回報空路徑。 | [既有可見圖／逐陣快取](../../src/battle-core/terrain-navigation.ts)、[共享方陣路線](../../src/battle-core/formation-march.ts)。不替單兵做全域搜尋；尾列使用同一路徑已可到達的轉折點。 |
| R027 | 兩個 21 人友軍同高程相向通行，305 tick 內由兩團 0／0 人抵達，改善至 21／21。以仍距目的地 35 且中心當 tick X 位移小於 0.25 的指標，停滯取樣 232 → 60；鄰近實體牆仍有 21／21 人抵達。 | [局部避讓](../../src/battle-core/steering.ts)共同相對讓路側、保留短程轉角與碰撞；與一般障礙路線共同驗證。穿過同一區域的側移換向次數 58 → 135，並非全面消除局部振盪。 |
| R028 | 保留原軟碰撞。在邊緣以受控壓縮重現 7.00 深重疊，第一 tick 4.55、末段 1.29；兩版本相同。實際擊退 1.30，21 人均留在有效範圍。相向交會的最大深度為 3.15，沒有連續出現超過 4 單位的重疊。 | [碰撞投影](../../src/battle-core/collision.ts)僅增加障礙段檢查，不替換 RBush、推擠迭代或碰撞半徑。 |
| R029 | 10／20 人編制正面推進時，均無人直接穿過活著的中央防線；中央兵團陣亡後，以活著的左右翼實體邊緣核對，分別有 2／3 人經缺口越線。騎兵有 3 名命中後排弓兵、9 次後排命中（原版 6 名／14 次；轉向變慢使此短場的命中較少）。 | 沿用敵我軟式接戰，不用硬直線、不改相剋或補償傷害；[實戰測例](../../tests/idlearmy-v41-contacts.test.ts)。 |
| R030 | 原版從 x=460 一步穿到 x=490（端點皆合法），40 單位擊退跳過薄牆。新版移動停在 x=470.39，跨牆擊退為 0。真實石橋逐 tick 0 穿欄且有 393.60 傷害；高地 9 人合法登頂、181.524 近戰傷害、0 違規路段；V4.1 長槍已起手但目標移到牆後也不能命中。 | [地形掃掠](../../src/battle-core/terrain.ts)、[實際擊退](../../src/battle-core/motion.ts)、[長槍短場](../../tests/idlearmy-melee-terrain.test.ts)。 |
| R032 | 44 人確實接戰。RBush 的陣營及矩形廣相位、精確圓形距離、死者排除、包含邊界、移動後重建均與線性結果相符。新版 10,349 次局部查詢，平均 6.12 個候選、單次最多 11；舊版最多也是 11。 | [既有索引](../../src/battle-core/spatial-index.ts)未修改；不做戰場全軍逐兵兩兩檢查。 |

![兩版本由同一測試紀錄繪製的路線](evidence/V41B-R026-traversal.svg)

## 重現與邊界

- 短場：[本批案例](../../tests/idlearmy-v41-contacts.test.ts)，`V41B_*` 原始列含輸入對應的逐 tick／抽樣軌跡、搜尋次數、重疊、抵達與攻擊結果。以上門檻只是測試指標。SVG 指令：`node scripts/plot-v41-traversal.mjs docs/dev-control/evidence/V41B-regression.stdout.txt docs/dev-control/evidence/V41B-R026-traversal.svg`。
- Sandbox 選「V4.1 橋梁行軍」或 `npm run --silent battle:headless -- --preset traversal --max-ticks 240`。舊「V4.1 方陣行軍」保留 `v4-movement-v1`，V4.0 仍使用原設定；這輪變更限定 `prototype-v41-v2`／`v4-movement-v2`，共用核心只補通用端口，V3.1 不啟用。
- R020／R021／R022／R023／R025 的正式驗收及原 SHA 保留；新版附有接戰與隊形回歸，不自行把舊證據視為 v2 正式驗收。沿用 V4.0.1 的 2,000 人桌機基準（20.60／25.51 ms），不是本批新效能結論。
- 不提前開發 R019、R033～R036。窄口縮編、受阻脫困與動態地形規則保留後續。沒有正式美術、技能／養成、完整戰役或大軍效能測試。

## 工程檢查

- [Typecheck](evidence/V41B-typecheck.stdout.txt)、[Lint](evidence/V41B-lint.stdout.txt)、[12 檔共 108 項局部回歸](evidence/V41B-regression.stdout.txt)通過。包括五項首批移動節點回歸、前置故障與重播、RBush、V4.0、V3.1 碰撞及高地；未重跑上批 367 項整合。
- [跨版本對照](evidence/V41B-legacy-check.stdout.txt)：V3.1 實戰、V4.0 接戰與 120 秒時限三組逐 tick 雜湊及結算，與 V4.0.1 封版相同。[CLI 記錄](evidence/V41B-cli-check.stdout.txt)驗證真實橋梁樣本已接戰，以及 [舊瀏覽器匯出重播](evidence/V41B-old-replay.stdout.json)有跨版本警告但仍得到同樣摘要及逐 tick SHA。
- [管理資料](evidence/V41B-management.stdout.txt)：保留原 174 項原序、依賴及驗收條件與既有外審回覆，僅按使用者轉交新增首批五筆對話驗收。
