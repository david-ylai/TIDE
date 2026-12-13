# 外部驗收報告與紀錄

## V4.3 Phase B 候選送審（2612140142）

以 83c5acb／2612132233 同條件比較。新增候選分數、原因、權責、占用及切換追蹤，保留原共享戰線與專職弓騎路線。多陣後續接敵改善、盾槍支援維持；M1 騎兵接敵延後仍未解決，不以功能測試通過掩蓋。
R068～R072 工程實作，R073／R074 PARTIAL，全部等待外審；R045～R049、174 節點及既有結論不改寫。證據與限制見 docs/dev-control/V43_PHASE_B_VERIFICATION.md，未具備直接進入 Phase C 的品質條件。

## V4.3 Phase A 送審

使用者已初步接受 V4.2 Phase C／D 並授權 R053～R066，但未核准任何新的正式節點。新增兵種目錄、屬性及戰術投影、正式 swordsman ID、真實 shieldBlocked 及唯讀事件資料，詳見 [實作、逐節點與待定條件](docs/dev-control/V43_PHASE_A_VERIFICATION.md)。

本批按 9 個功能實作／5 個部分實作送審。67 項選定整合回歸、現行完整狀態對照與舊版雜湊保留；額外對照、控制與手機證據見原始輸出。R045～R049 只增加目前版本的技術資料，原待複驗狀態不變。不要以初步接受、測試通過或原型係數取代正式 A／B 核准；不自動進 Phase B。

## C.3.7 工程複驗待審｜試玩 2612131053

使用者初步接受弓兵原型，不等同外部通過。R064～R066 附加[騎兵工程證據](docs/dev-control/V42_MOUNTED_ENVELOPE_VERIFICATION.md)；K3 仍有未參戰，K1 轉向反轉未全面改善。174 節點、正式狀態及 R045～R049 待複驗均不變；等待技術複驗及人工試玩。

## C.4.1.1 弓兵工程複驗待審

原場低地弓兵後段遭射擊、無效長繞與停止問題與高地駐守問題分開觀察。已有坡道實際發射及命中、近處可射不登坡的工程證據；另有部分等待未降。[稽核與限制](docs/dev-control/V42_BOW_ASCENT_VERIFICATION.md)。既有 174 節點、R045～R049 待複驗及正式外部結論不變。

## 74ef9cc 人工回饋與戰術試驗

使用者指出騎兵只用尖端衝撞、入口弓兵後期失去目標。依 [C.3.5～C.4.4 工程證據](docs/dev-control/V42_TACTICS_TRIAL_VERIFICATION.md) 有局部改善，仍待技術及人工複驗，不能視為通過 Phase D 門檻。既有外部審查結論與 R045～R049 待複驗狀態均保留。

## 754e170 人工回饋及本批待複驗

使用者要求方陣統一高地行軍、合法雙向射擊、錐形首衝及近戰續戰；允許最小入口固守，不授權正式攻城。R026、R030、R033～R036 的歷史結果保留；新高地／拓撲行為、弓騎 R061／R063～R066 的原型證據列於[試驗報告](docs/dev-control/V42_TERRAIN_TACTICS_VERIFICATION.md)。不推定人工或外部通過，R045～R049 維持待複驗。

## V4.2 C.2／C.3 部分接受，修正待複驗

2026-12-12 使用者人工試玩回饋，受測版本 `8ce5d3688e86ccbc6f46ddcd90c00d0320d49a0a`：後排弓兵提早散開、騎兵衝撞後部分後排亂跑、高地進攻方未能登頂；其他場景暫無明顯異常。新增前坡、保留後坡。並非正式通過。

[修正報告及逐兵證據](docs/dev-control/V42_CFIX_VERIFICATION.md)：影響弓兵行軍及坡道接戰、首次衝撞轉近戰、後排歸隊。R061、R063～R066 僅附原型證據；R045～R049 仍待複驗，歷史結論、正式節點數及 R042 均不變。

## V4.2 B.5.1、C.1｜使用者原型回饋

- 2026-12-12 使用者書面回饋（基準 `2205049255511709300d573a961140158fbad43c`）：兩版整體目前無明顯問題，三種近戰初步接受，授權 C.2、C.3。武器為主的辨識方式在混戰不足，服裝、護甲、動作等排入 V4.6 待辦。未核定任一正式節點、數值配平或外部驗收。

## V4.2 C.2、C.3｜待複驗及人工試玩

- [本批整合報告](docs/dev-control/V42_C23_VERIFICATION.md)附弓兵及騎兵各自的程式提交、實際命中與風險；R059、R061～R066、R073～R074 僅提供原型證據，不更改正式條件及狀態。五兵種共存不等同 C.4 戰術整合。

## V4.2 B.5.1、C.0、C.1｜待外部複驗與人工試玩

- [本批三階段證據](docs/dev-control/V42_B51_C1_VERIFICATION.md)記錄 Edge 同速自然結算、逐兵落單原因、共用策略無行為差異及三近戰原型實際命中。不修改 R045～R049 的外部驗收狀態；V4.3 候選節點只有可引用的原型證據，沒有新的正式 A/B 結論。

## V4.2 Phase B.5｜待外部複驗、人工試玩

- [B.5 驗收報告](docs/dev-control/V42_PHASE_B5_VERIFICATION.md)記錄 B.4 初始軸及狹窄支援門檻、四場自然結算、個別閒置與抵達後實際命中。R038／R039 的局部攻擊決策及 R045～R049 受此版本行為影響，保留各自原審查狀態及歷史；不登錄新驗收結論。
- 精銳場仍有個別閒置和較多朝向變更，未將自動化結果視為人工觀感通過。待 ChatGPT 複驗與使用者親自觀察，不進 Phase C、D 或 V4.3。

## V4.2 Phase B.4｜待外部複驗、人工試玩

- [B.4 驗收報告](docs/dev-control/V42_PHASE_B4_VERIFICATION.md)保留獨立變因、原始輸出及限制。R045～R049 未更改外部驗收狀態。
- 既有 R028／R029 受碰撞參數影響，R041 受試玩攻速影響，R050-A/B、R051-A 受新士官契約影響。歷史受審程式及成果保留，不作為 B.4 已通過的依據；是否複驗由外部審查決定。

## V4.2 Phase B.1～B.3｜待交付複驗

- 使用者僅授權 B.1～B.3 多方陣原型與等速／+15% 攻速試驗，不代表 Phase A 或 Phase B 人工通過；R045～R049 維持技術複驗及人工待確認。
- [B.3 交付報告](docs/dev-control/V42_PHASE_B3_VERIFICATION.md)包含先前兩階段的提交、相同部署比較與限制。R042、R019、V4.3 的狀態不變。

## V4.2 Phase A.3｜待人工驗收

- A.2 有改善但人工未通過：展開過早，原 E 的強方沒有被包住，且仍有後排等待。[A.3 診斷與原 E／寬 E2 對照](docs/dev-control/V42_PHASE_A3_VERIFICATION.md)不取代人工結果。未開始 Phase B 或 V4.3。

## V4.2 Phase A.2｜待人工驗收

- A.1 已有改善；使用者要求再觀察主動攻勢與包圍。新增[短兵器兩排與側翼實驗](docs/dev-control/V42_PHASE_A2_VERIFICATION.md)，並保留 A.1 對照。驗收進度不變，不開始 Phase B 或 V4.3。

## V4.2 Phase A.1｜等待人工觀感

- 使用者確認 Phase A 已改善參戰，但不具足夠的主動湧上、自然側翼包圍和持續壓力；Phase A 尚未通過人工驗收。
- [Phase A.1 證據與限制](docs/dev-control/V42_PHASE_A1_VERIFICATION.md)先比較相同基礎移速的行為，再單獨試驗 110% 版。發布只供人工驗收，沒有授權 Phase B、V4.3 或正式配平。

## V4.2 第二次人工未通過｜Phase A 待複驗

- 使用者觀察：單陣後排缺主動性；後陣先橫移再前進，推進偏慢；三陣分區較自然，但內部仍有大量閒置。這是人工結果，不被歷史技術通過或新測例取代。
- 本輪只依 [正式規格](docs/dev-control/V42_COMBAT_QUALITY_DESIGN.md)實作 Phase A。[同輸入證據及遺留問題](docs/dev-control/V42_PHASE_A_VERIFICATION.md)：單兵開局接戰改善，C 後陣首擊仍延遲。R045～R049 維持待複驗，正式 R042 不定案，Phase B／V4.3 未開工。

## V4.2 第一次人工未通過｜第二次補強待複驗

- 使用者觀察：第二、三排參戰不足，第四、五排持續抖動，第二陣既不支援也不側移。修正規格為第二陣完整選左或右，第三陣另選合法接戰區；兩側皆無空間則待命，不拆整支方陣。
- [第二次補強報告、同輸入軌跡及人工入口](docs/dev-control/V42_FRONTAGE_REVALIDATION.md)。R045～R049 保留舊版技術通過的歷史，現行版列入複驗；R050～R052 不變。等待 ChatGPT 技術複驗與使用者第二次觀感檢查，不進 V4.3。

## 對話正式採認｜V4.2 第二批（2026-12-11）

- 使用者轉交 ChatGPT 對 GitHub `7c11d4a533601942af8eeaf102d249ba744bc9c3` 的正式結論：R045～R052 各 A／B 通過；最新受審程式 `88b7a140eb0708e6651e57f6f3b822839f35ba67`。累計技術驗收 50／174，V4.2 15／16。保留既有歷史與 [原始實測證據](docs/dev-control/V42_COMBAT_QUALITY_VERIFICATION.md)，不重新執行完整測試或重構。
- 接受 `v4-frontline-v2` 的接戰穩定性、局部外展、補位與跨方陣支援原型。人工仍須親看後排與碰撞抖動。後續驗證劍士與盾兵的不同行為、盾槍有效參戰率，以及更大兵力、不同接敵角度與長時間交戰。同配置長槍總命中 66 → 22，保留觀察，不直接用增加傷害補償。
- R042 正式傷害公式待確認，R019 真正 3D 投影及反查仍延後。[第一次正式試玩 22 節原文](docs/dev-control/V43_FIRST_PLAYTEST_SPEC.md)完整保留。V4.2 觀感待驗收；未開工 V4.3。

## 對話正式採認｜V4.2 第一批

- 使用者轉交 ChatGPT 對 GitHub `fe45f76d454bd3c0ccf02f29119a491eaf3be31a` 的結論：R037、R038、R039、R040、R041、R043、R044 各 A／B 通過，通道許可生命週期與 V4.1 報告更正通過。正式通道採方陣寬度的規格維持，原證據不變。
- 受審程式 `e1c4e85a4a3c2822f6da8380ce01fe7e7e8e8c75`；首輪 103／104，修正命名後三檔 25／25，Typecheck、Lint 及歷史規則回歸具紀錄。正式 42／174、V4.2 7／16。

## V4.2 第二批｜歷史送審紀錄

- [戰線與結算報告、原始證據與人工 Sandbox 流程](docs/dev-control/V42_FRONTLINE_VERIFICATION.md)。八節點保留獨立 A/B 及程式基準，R042 待正式傷害決策。人工觀感仍須使用者親自驗收，本批不自行開始 V4.3。
- [V4.2 接敵品質補強](docs/dev-control/V42_COMBAT_QUALITY_VERIFICATION.md)併入本批，不增加節點。新版使用 `v4-frontline-v2`；送審時累計 42／174，自動檢查不代替 1× 人工觀感。

## 對話正式採認｜V4.1 第三批（2026-12-11）

- 使用者轉交 ChatGPT 對 GitHub `31a545ff8e72d1d3472bf9e18323a13a963c5634` 的結論。R033～R036 各 A／B 通過；受審程式 `ca6aeec045253f61961dd9dfdee659a7540575da`，116 項整合回歸、Typecheck、Lint、Web Build 與 V3.1／V4.0 歷史摘要一致紀錄保留。
- 正式 35／174，V4.1 17／18；R019 獨立延後。不要求新回執。原 2,000 人桌機無畫面平原 18.90／21.63 ms、壅塞 26.11／29.66 ms（平均／P95），不視為手機或 3D 達標。

## V4.2 第一批｜七節點待外部驗收

- [獨立 A／B、前置通道修正、程式位置與短場原始證據](docs/dev-control/V42_ENGAGEMENT_VERIFICATION.md)。使用 `v4-engagement-v1`，保留原版回放。R042 仍為待確認，未開始 R045～R052。

## 對話正式採認｜V4.1 第二批（2026-12-11）

- 使用者轉交 ChatGPT 對 GitHub `0bbe0e9618572b892275e30715f73abc1cdbd015` 的正式結論：R024、R026、R027、R028、R029、R030、R032 各 A／B 通過，受審程式 `72206aab80ec4e62ecb3645949351dce966fd9ef`。V4.0.1 故障場防護與重播版本提示亦通過。原批 108 項局部回歸與型別、Lint 紀錄保留。
- 既有對話及回執歷史保留，正式進度 31／174、V4.1 13／18；不另要求 JSON 回執。

## V4.1 第三批｜R033～R036 待外部驗收

- [實作、獨立 A／B 證據、移動軌跡及效能](docs/dev-control/V41_PASSAGE_VERIFICATION.md)。新版窄路規則使用 `v4-movement-v3`；原規則仍可重現。2,000 人桌機 Headless 平原 P95 21.63 ms，壅塞 P95 29.66 ms；後者不在 2x 預算內。
- 本批影響範圍及保留舊行為的證據見交付報告。四節點待審，不自行更改正式通過總數；不開發 R019 或 V4.2。

## 對話正式採認｜V4.0.1 封版及 V4.1 首批（2026-12-10）

- 使用者轉交 ChatGPT 對 GitHub `8c7f2348f5c59cc47652f55a4fea0174a6ac6dd9` 的正式結論。[V4.0.1 封版](docs/dev-control/V4.0.1_FOUNDATION_HARDENING.md)為 APPROVED，受審程式為 `cd3e5db1d37dc3acf93f087f9129f361a84ec63e`。接受整合首輪 366／367、一檔終局投射物契約修正後 5／5 的紀錄，不重跑整套。
- R001～R018、R031 維持 APPROVED；R020、R021、R022、R023、R025 受審程式 `4491a06c7a490fa1a4d777ff77f169f8ca5c0afb` 各 A／B 正式通過。正式進度 24／174，V4.1 6／18。不另產生 JSON 回執。
- [V4.1 第二批實戰驗證](docs/dev-control/V41_TRAVERSAL_VERIFICATION.md)的七個節點分別待 ChatGPT 驗收。復工僅涵蓋本批，不開發 R019／R033～R036。V4.0.1 舊效能不作為 V4.1 達標證明。

## V4.0.1 架構強化｜待外部驗收（2026-12-10）

- [強化報告與原始證據](docs/dev-control/V4.0.1_FOUNDATION_HARDENING.md)：設定驗證、V4 事件協定、Sandbox 生命週期、手動指令重播、無畫面輸出及重新量測。影響判讀以報告的 R001～R018／R031 子條件對照為準，本批不自行驗收。
- R012、R015、R016、R017、R018 早已有 `6a0a91e0aeac723067f581e7dd7fba256555004` 的獨立歷史紀錄（完整 SHA 見下方里程碑）；留存原紀錄，不重複登錄、不改正式分母。V4.1 另列待審並暫緩開發。

## 對話正式採認｜V4.0 里程碑（2026-12-10）

- 使用者轉交 ChatGPT 對 `73d92910adfaf9a3313183803efb49130b50bf05` 的驗收：R001～R018 全部 APPROVED，R031 維持 APPROVED。最後五項受審基準 `6a0a91e0eaeac723067f581e7dd7fba256555004`；保留原證據、先前歷史及待延後技術事項。正式進度 19／174，V4.0 18／18。
- [一次性整合檢查](docs/dev-control/V40_MILESTONE_INTEGRATION.md)保存正式 Web Build、重播與 334 項相關回歸。原集合唯一失敗為舊策略參數斷言，補上已驗收的唯讀參數後單獨重驗通過，未重跑整批。

## V4.1 首批｜R020、R021、R022、R023、R025 待審

- [逐節點證據、對照及可重現場景](docs/dev-control/V41_MOVEMENT_VERIFICATION.md)。只有兩個已重現的問題修改行為：連牆邊界推擠及接戰前重新靠攏；V4.0 按舊規則 ID 回放，V3.1 預設不變。
- R019、正式狹窄通行及其他節點不啟動。不製作美術或擴充驗收工具，亦未重測大軍效能。

## 對話正式採認｜R010、R011、R013、R014（2026-12-10）

- 使用者轉交 ChatGPT 對 GitHub `1b449821d4748b8e00f54f848af450fa05dc91d1` 的正式結論：四個節點各 A／B 通過，受審程式與測試為 `3373612ef6ae4b49a84d691cb2aa5f78a3070ef0`。保留原始證據與歷史，不另要求 JSON 回執。
- R001～R009、R031 維持 APPROVED。正式驗收整體 14／174，V4.0 基礎架構 13／18。

## R015、R016、R012、R017、R018｜里程碑待外部驗收

- [獨立驗收條件與證據](docs/dev-control/R012_R018_FOUNDATION_VERIFICATION.md)：設定資料、事件、種子、Sandbox 及無畫面入口五項各自待審。版本及證據見 `DEV_STATUS.json`。
- R016 的新增 V4 facts 會改事件序號，不改已驗收的運算與結算。V3.1／V4 既有戰鬥行為提供短場前後對照。不撤銷舊驗收、不進入 V4.1。

## 對話正式採認｜R007～R009（2026-12-10）

- 使用者轉交 ChatGPT 審查 GitHub `db09ebf3ad45b2346f971161e20b07c0016eba89` 的正式結論：R007、R008、R009 各 A／B 均通過，受審程式及測試基準 `ea7567ef31d479459c5067b0eea4969e847599a8`。原批 40 項局部測試、Typecheck、Lint 有通過紀錄，未改遊戲原始碼。
- R001～R006、R031 既有紀錄不變，正式進度 10／174。不另要求 JSON 回執。

## R010、R011、R013、R014｜批次驗證待審

- [獨立 A／B 驗證及原始輸出](docs/dev-control/R010_R014_VERIFICATION.md)涵蓋可配置決策、2400 tick 結算，以及實際 Sandbox 暫停／倍速操作。各 Task 的受測提交分別記於 `DEV_STATUS.json`。
- 共用核心及 Sandbox 前端受本批改動；保留 R007 的唯讀視圖、R008 的永久資料隔離及 R009 的 20 Hz。既有預設逐 tick 基準一致，另有 R002、R007～R009 對應局部回歸；不更動先前外部驗收狀態。
- [R109～R126 美術參考](docs/dev-control/R109_R126_STYLIZED_ART_REFERENCE.md)只更新文件，不啟動節點，也不修改其驗收條件與狀態。

## 對話正式採認｜R031、R006（2026-12-10）

- 使用者轉交 ChatGPT 審查 GitHub `d59151e45a85085d36c8994b7ba5e15a8b45863a` 的正式結論：R031、R006 均為 `APPROVED`，各 A／B 通過。受審程式及測試基準為 `a10d5f8c47c8c60c428a4ec58938009ba1c46fa6`。保留對話來源及各自證據，不另要求 JSON 回執。
- R001～R005 原紀錄不變，正式進度 7／174。保留 RBush、SoldierStore 與 BattleSimulation；2,000 人的 17.97 ms 平均／21.27 ms P95 是桌機無畫面資料。

## R007～R009｜批次驗證待審

- [獨立 A／B 證據與重現方式](docs/dev-control/R007_R009_VERIFICATION.md)：同場逐 tick 比較 Canvas／唯讀視圖／無畫面、戰損後重新部署，以及不同畫面時間切片與長幀界線。三個 Task 分別留待外部驗收，受測版本見 `DEV_STATUS.json`。
- 只新增測試與證據，未修改已驗收行為。未重新執行完整測試、戰役、大軍效能測試或 R010 以後的工作。

## 對話正式採認｜R003～R005（2026-12-10）

- 使用者轉交 ChatGPT 對 GitHub `83ab818259dacdb982158995563776eeb9c0bda0` 的正式結論：R003、R004、R005 均為 `APPROVED`，各 A／B 通過。三者受審程式及測例基準為 `b4070c20b677e8fe20f07510b4a8bc85676fa6fe`；[原始證據](docs/dev-control/R003_R005_VERIFICATION.md) 包含 25 項局部遊戲測試、15 項管理工具測試、Typecheck 及 Lint。
- R001、R002 維持既有驗收與歷史，正式進度為 5／174。此次獨立授權先做 R031，再做 R006，不要求新回執或批次內中途驗收。

## R031／R006｜各自待外部驗收

- [R031 RBush 驗證](docs/dev-control/R031_SPATIAL_VERIFICATION.md)：6 項線性對照與實戰索敵測例通過，保留原廣相位與精確距離語義。
- [R006 無畫面效能基準](docs/dev-control/R006_HEADLESS_BENCHMARK.md)：實際 500／1,000／2,000 人接戰，報告分項平均、P95、記憶體及環境。暫存陣列試驗前後逐 tick 一致，但未改善整體，已撤回；現行 runtime 不變。僅述本機基準，不宣稱正式平台效能。
- 本批 Typecheck、Lint、47 項局部測試與 174／174 清單一致性檢查通過。不改已驗收行為，不跑完整戰役，不提前開始其他節點。

## 對話正式採認｜R001、R002（2026-12-10）

- 來源：使用者轉交並確認 ChatGPT 對 GitHub 開發分支 `ce705df4` 的正式結論，原指令「IDLEARMY V4.0｜驗收制度調整及下一階段開發」。
- R001 基準 `a52759b2c928462bf2cca3c75512a5d80e0db099` 既有盤點通過，保留原始回執。R001 局部複驗基準 `4aefffb167205a8101a212396af3b881ea19e3e8` 亦為 `APPROVED`，證據見 [R001 差異與原始輸出](docs/dev-control/R001_POST_R002_REVIEW.md)。
- R002 程式基準 `a929b95f792d3df7483ee7a8a8d5ddf8b6a2ad60` 為 `APPROVED`，證據見 [R002 驗收資料](docs/dev-control/R002_IMPLEMENTATION.md)。兩筆新紀錄為使用者採認的外部對話，不是自行製作或匯入的 JSON 回執。
- 以下舊制紀錄只供追溯；本節起以 [AGENTS.md](AGENTS.md) 與 [操作說明](docs/dev-control/USAGE.md) 的新制為準。本次只授權 R003～R005 批次，不授權 R006。

## R003～R005｜批次驗證待審

- [六項子條件、程式位置與原始輸出](docs/dev-control/R003_R005_VERIFICATION.md) 已交付。局部遊戲測試 25 項、管理測試 15 項、型別／Lint 及 174／174 一致性檢查均通過。
- 既有遊戲程式符合本批資料模型條件，只補測試。沒有實質修改牽涉 R001／R002 已驗收行為。R003、R004、R005 分別待外部驗收，不啟動 R006。

## 影子試行｜R001／R002（2026-12-10）

- 使用者轉述 GitHub `ce705df4` 審查同意兩項正式驗收、影響範圍技術方向與 R003～R005 批次方案。未收到 `R001-CHATGPT-20261210-02.json` 與 `R002-CHATGPT-20261210-01.json` 原檔；本機與 GitHub 指定目錄未找到。未偽造回執或調整其內容、版本或 digest，正式登錄仍待兩份檔案。
- 已提供 [影子判斷與操作說明](docs/dev-control/REVIEW_IMPACT_PROPOSAL.md)，儀表板另列試行狀態。正式匯入、驗證、歷史、開工閘門及進度統計不使用影子結果。只執行[管理工具局部測試](docs/dev-control/evidence/review-impact-management.stdout.txt)，不跑遊戲測試。
- 不開始 R003～R005；本輪同步後等待正式回執、試行驗收及遊戲開工授權。

## 後續準備｜R001 局部複驗與 R002 回執（2026-12-10）

- R001 原回執及原基準不變。以 `4aefffb167205a8101a212396af3b881ea19e3e8` 更新 [四類處置、程式位置及入口證據](docs/dev-control/R001_POST_R002_REVIEW.md)；本輪只核對 Git 及既有 AST 依賴測例，現行狀態仍為 `REVALIDATION_REQUIRED`。外部請引用 [R001 新驗收版本](docs/dev-control/R001_REVIEW_IDENTITY.json)。
- 使用者轉述 R002-A／B 均通過，受審程式為 `a929b95f792d3df7483ee7a8a8d5ddf8b6a2ad60`。依使用者指示，已查 GitHub 分支檔案樹、回執路徑及 R002 的 issue／PR；僅確認 [R002 的驗收識別資料](docs/dev-control/R002_REVIEW_IDENTITY.json)，未找到 `R002-CHATGPT-20261210-01.json` 正式原檔。未自行生成或匯入回執，維持 `PENDING_REVIEW`。
- [驗收影響範圍提案](docs/dev-control/REVIEW_IMPACT_PROPOSAL.md) 只供審議，不改工具；[R003～R005 批次方案](docs/dev-control/R003_R005_BATCH_PLAN.md) 只有靜態盤點，沒有遊戲或開工狀態變更。

## R002｜戰鬥核心解耦，等待外部驗收（2026-12-10）

- [R002 實作對照及驗收證據](docs/dev-control/R002_IMPLEMENTATION.md) 記錄原始及新版依賴、共用核心、唯讀視圖、程式位置、測試輸出及未驗證項目；施工前基準為 `68d17a0588804d8ea41f0f8e6391cabcded89f17`。
- R002-A／B 保留既有條件，使用者已確認並另外授權開工。正式回執請引用 R002 匯出包中的 `label`、受測程式 `commit` 和 `digest`（不是管理索引提交的 SHA）。開發端未自行核准，不開啟 R003。

## R001｜正式回執匯入（2026-12-10）

- 已原樣匯入使用者交付的 [R001-CHATGPT-20261210-01](docs/dev-control/review-results/R001-CHATGPT-20261210-01.json)。開工前 R001 是 `APPROVED`；回執保留 `allowNext: false`，R002 依另一則明確授權開啟。
- R002 更動受審程式後，R001 現行狀態依完整性機制調降為 `REVALIDATION_REQUIRED`；原回執的 `APPROVED`、原版本及證據仍在歷史中，未重新綁定至未審過的版本。

## R001｜規格確認及正式回執交接（2026-12-10，台灣時間）

- 使用者轉述 ChatGPT 獨立審查：R001-A／B 技術通過、既有 21 項局部遊戲測試有原始通過記錄、396 筆雜湊相符、隔離 Git 重跑的 7 項管理工具測試全數通過。這是使用者提供的結論，不是本次重跑，也不是已匯入回執。
- 使用者已確認 R001-A／B 的原有條件；只將 R001 `specificationStatus` 更新為 `CONFIRMED`。原始條件及程式基準 `a52759b2c928462bf2cca3c75512a5d80e0db099` 不變。原獨立審查 ZIP 的 SHA-256：`9bde11d78d933247367e3a813c7f6c578045a5f256547355af3506b6e7e37b0a`。
- 開發端驗收狀態仍為 `PENDING_REVIEW`。正式回執請引用新版 R001 資料包的 `label`、`commit`、`digest`，不能用管理同步的 Git HEAD 取代 `commit`。已審規格、程式或證據異動仍會使回執失效。
- 只準備 [R002 方案](docs/dev-control/R002_IMPLEMENTATION_PLAN.md)；正式回執匯入與明確開工授權皆到位前，不開始修改遊戲程式。

## R001｜盤點提交（2026-12-10，台灣時間）

- 版本 `4.0.0-alpha.1`，程式基準 `a52759b2c928462bf2cca3c75512a5d80e0db099`；本輪未改遊戲程式。
- R001-A：區分可沿用、修改後沿用、重寫／新增、從 V4 流程排除的模組。R001-B：核對 D 槽分支、Git 基準、V3／V4 入口與共享核心。
- [R001 盤點與測試證據](docs/dev-control/R001_ARCHITECTURE.md)：型別檢查與兩檔共 21 項短測試通過；未執行完整戰役或全套測試。
- 開發端證據已提交，ChatGPT **待驗收**；沒有正式通過或下一節點授權。待外部確認盤點分類及 R001 個別規格後，依新授權處理 R002。

## 基準決議｜2026-12-10（台灣時間）

使用者指定採 R001～R174 為正式開發步驟。原始重建文字與 SHA-256 維持不變，核定來源記於 `MASTER_CHECKLIST.md`。這是清單採用決議，不是個別 Task 的 ChatGPT／人工驗收；沒有新增驗收收件、`APPROVED` 或開發授權。下方 2026-12-09 提交紀錄保留為歷史。

## 本次提交：管理工具與 174 節點候選

- 範圍：V4.X 總控、候選清單、依賴與初始盤點；沒有正式遊戲 Task ID 授權。
- 日期：2026-12-09（台灣時間）；版本依匯出包的 Git HEAD、工作區髒狀態與所附內容為準。
- 待驗收條件：候選原文和 174 筆完整性、依賴圖、獨立狀態、局部測試、範圍化匯出及版本一致的驗收匯入。
- 證據：`docs/dev-control/INITIAL_INVENTORY.md`、`docs/dev-control/MANAGEMENT_VALIDATION.md`、管理工具與實際匯出包。
- **結論未取得**。外部需核對候選文義、依賴是否合理、與原表差異；原表未交付，尚無正式開發放行。

## 選用 JSON 回執格式

驗收請提供 JSON，欄位為：`id`（每次驗收獨立 ID）、`taskId`、`channel`（`CHATGPT`／`MANUAL`）、`reviewer`、`source`（可追溯的外部對話或人工交付來源）、`date`（YYYY-MM-DD）、`version`（原樣引用匯出包的 `label`、`commit`、`digest`）、`result`、`summary`（包含未通過原因）、`criteria`、`fixes`（字串陣列）、`allowNext`（布林）。

- `result`：`APPROVED`、`REJECTED`、`NEED_EVIDENCE`、`MANUAL_REVIEW_REQUIRED`。尚未取得結果時不要產生收件檔。
- `criteria` 逐筆填 `id`、`result`（`PASS`、`FAIL`、`NOT_CHECKED`）、`note`、`evidence`（專案內相對路徑）。必要條件未通過、證據缺漏或來源版本不符會拒絕；混合驗收需分別有 ChatGPT 與人工紀錄。
- 匯入只由使用者或被明確授權的流程執行。確認旗標證明操作人聲明其來源，**不是**外部身分簽章，也不是自動呼叫 ChatGPT。
- 每份收件內容另存為 `DEV_STATUS.json` 的獨立歷史項，拒絕重複 ID，不覆寫舊結論。`history [ID]` 會列出原始報告。一般程式變更不會自動改動既有驗收狀態。
