# V4.X 初始程式盤點

盤點工作區：`D:\IDLEARMY`，版本 `4.0.0-alpha.1`、分支 `nightly/idlearmy-v4-v01`，基準 `a52759b2c928462bf2cca3c75512a5d80e0db099`。這是證據來源，不是正式驗收或新功能授權。候選清單的依賴、優先順序及驗收拆解是工程建議。

| 範圍 | 從執行路徑確認的狀態 | 程式／測例 |
| --- | --- | --- |
| V4 戰鬥 | `?version=4` 接 Sandbox，Army／Formation／Soldier 實際部署，個體 HP、20 Hz、120 秒逐兵戰力、下場滿血確實有邏輯。時限戰力值為測試值，平手和提前全滅並非定案。 | `src/idlearmy/battle/{army-battle,deployment,outcome}.ts`、`src/expedition/battle/{simulation,soldier-store}.ts` |
| 分層與效能 | RBush 為實際空間索引，使用方陣命令、局部避讓、硬地形與軟接觸。資料主要仍是物件型單兵以及索引多次重建，不能宣告正式資料導向批次或千人 3D 已完成。 | `src/expedition/battle/{spatial-index,collision,movement,formation-march,regiment-formation}.ts` |
| 橋梁與長槍 | 此工作區的 `a52759b` 新增 V4 近戰障礙檢查。測例檢查跨活友軍命中、超距、橋欄出手與命中時再檢查。不能據此升級為三排、同兵種補位或盾槍整套協同。 | `tests/idlearmy-melee-terrain.test.ts`、`BattleTerrain.canAttack()` |
| 士官及技能 | 士官是獨立實體，死亡後失去協同分線，存活士兵仍作戰。軍團技能是注入介面，Sandbox 無正式能力處理器；V3 英雄技能不算 V4 士官技能。 | `src/idlearmy/battle/{army-battle,contracts,formation}.ts` |
| UI、養成、存檔、地圖 | V4 有偵錯畫面、部署資料、成長級距及編制檢查，沒有正式養成交易、關卡流程、V4 存檔或世界地圖。首頁仍是 V3.1，V3 有自己的 v7 存檔及戰役。 | `src/main.ts`、`src/idlearmy/{progression.ts,sandbox/}`、`src/expedition/{campaign,platform,ui}/` |
| 畫面及平台 | 沿用 Canvas 2D、程式化圖形、像素動畫、SpriteAtlas／LOD，仍逐兵讀唯讀視圖。沒有正式 3D 資產、Android／iOS 封裝或 Steam 真機驗收。 | `src/expedition/rendering/{renderer,unit-cache,pixel-unit,terrain-art}.ts`、`src/data/unit-visuals.ts` |

候選狀態是對程式已接入範圍的靜態判斷。`IMPLEMENTED` 不代表符合尚未凍結的候選條件；`PARTIAL` 也包含功能仍在原型或只驗證部分路徑；舊版對照不算 V4 完成。每個節點保留建議測法與證據要求。此輪未重跑遊戲測試，測試狀態不宣告 PASSED。歷史紀錄見 `DEVELOPMENT_PROGRESS.md`，檔內 17 項 V4 短測試紀錄早於本基準的近戰修改，不能直接升格為此基準的測試結果。

盤點當時未取得早期原表。2026-12-10 使用者另行指定 R001～R174 重建清單為正式開發步驟，現行基準見 `MASTER_CHECKLIST.md`。升格不更動本份歷史盤點的程式證據或個別任務驗收狀態，也不自動開始節點。
