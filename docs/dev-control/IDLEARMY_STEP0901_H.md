# STEP 09.01-H ｜ 攻城 AI 接入與跨視窗交接

接手時先讀本頁，再開啟 [V4 接口](../../src/idlearmy/battle/siege-session.ts) 和 [可執行整合測試](../../scripts/step0901h.ts)。這是獨立攻城模式的接入點。現有草原試玩仍走原野戰流程，未啟用攻城，未變更存檔、關卡、平衡、素材或部署。

## 已核對的版本

| 項目 | 基準 |
|---|---|
| 儲存庫 | david-ylai/TIDE |
| 來源 | feature/idlearmy-soldier-ai，本文件首次加入的提交 |
| 上一版 G | e552d3e9a65dd06a08d93e1a88f25c1c4aca7ab4 |
| 接收端核對點 | nightly/idlearmy-v4-v01，a76a2a6f41a34b31d1abaa9e48233f56fced36bc |
| 共同祖先 | bace8e4882ccb0aad4629b80d8baa4fe176e8bd7 |
| 接收端試玩設定 | 2612260147，v43-soldiers-27-111111 |

兩邊各自修改過 v43-tactics.ts。來源還有 V28 野戰行為，接收端有 V27 的戰前部署、試玩和素材。H 改用雙方都匯出的 step0811CoordTrial 作為三支攻城測試的配置。保留接收端現有設定。僅挑 H 最新一次提交會漏掉先前的攻城模組。

## 搬移範圍

| 檔案 | 數量 | 用途 |
|---|---:|---|
| src/battle-core/soldier-ai/siege-*.ts | 11 | 攻城決策及規則 |
| src/idlearmy/battle/siege-session.ts | 1 | V4 部署、兵力快照、指令及戰報 |
| scripts/step0901*.ts | 7 | D、F、G、H 測試和效能量測 |
| docs/dev-control/IDLEARMY_STEP0901_*.md | 6 | 歷史、規格、驗證及交接 |

### 移入乾淨的接收端工作分支

以下 Git Bash 指令只從共同祖先擷取本批 25 個新增檔案。先從接收端最新版本建立獨立工作分支並確認工作區乾淨。若目標已部分接入，先逐檔對照，不應直接覆蓋。套用後只暫存這批新增檔案，沒有自動提交、推送或部署。

~~~bash
set -eu
test -z "$(git status --porcelain)"
git fetch origin feature/idlearmy-soldier-ai
H=$(git log -1 --format=%H --diff-filter=A FETCH_HEAD -- docs/dev-control/IDLEARMY_STEP0901_H.md)
BASE=bace8e4882ccb0aad4629b80d8baa4fe176e8bd7
test -n "$H"
git merge-base --is-ancestor "$BASE" HEAD
git merge-base --is-ancestor "$BASE" "$H"
git show --no-patch --oneline "$H"
paths=('src/battle-core/soldier-ai/siege-*.ts' 'src/idlearmy/battle/siege-session.ts' 'scripts/step0901*.ts' 'docs/dev-control/IDLEARMY_STEP0901_*.md')
test "$(git diff --no-renames --name-only "$BASE" "$H" -- "${paths[@]}" | wc -l)" -eq 25
test "$(git diff --no-renames --diff-filter=A --name-only "$BASE" "$H" -- "${paths[@]}" | wc -l)" -eq 25
patch=$(mktemp)
trap 'rm -f "$patch"' EXIT
git diff --no-renames --no-ext-diff --binary --output="$patch" "$BASE" "$H" -- "${paths[@]}"
git apply --check --index "$patch"
git apply --index "$patch"
git diff --cached --check
git diff --cached --stat
~~~

若使用 GitHub 連接器，從 H 固定版本讀取上述 25 條路徑，確認目標每條路徑不存在或內容相同。以接收端最新 tree 為基底，僅加入缺少的檔案。核對差異並保留接收端原有變更，尤其是野戰的 kernel、simulation、movement、view、ai-config、validation、sandbox-configurations 與 v43-tactics。

## 進入正式地圖前仍須接線

1. 由場景明確選擇一般攻城模式。建立 ArmyBattle 的既有 V4 部署後，使用 new SiegeSession(deployment, scene)。scene 指定 attackerArmyId、城池大小、真實區段、梯位、建築耐久、街道及樓梯。攻方不固定為第一隊，方陣用穩定 regimentId。現版為固定初始名冊，守方人數包含城內外存活部署和軍官。器械在觀測資料中另列，ID 必須避開全部士兵。
2. 建立單一調度流程。部署完呼叫 session.step(0, host)，再以每秒 20 步連續推進。BattleSimulation.fixedTick 在移動前加一，普通 ArmyBattle.resolveResult 會比較剩餘戰力。正式接入時將攻城設為獨立模式，避免額外呼叫完整野戰 step、重複移動或讓普通結算先結束攻城。
3. host.commit(hits) 接收當步器械傷害和地形事件，合併同一步普通傷害後一次寫入 SoldierStore。使用 hits.newlyBroken 停用梯子並安排安全落地，hits.newlyPassable 才能解除通道碰撞。投射物視覺和倒塌不得再次扣血。
4. host.observe() 於傷害後傳回 SiegeObservation。場景提供實際站位、視線、有效交戰能力、入口剩餘寬度、梯位、射界、路網和方陣任務。Session 從同一批 V4 單位建立存活集合及速度，無須維護第二份 HP。全圖複查可由 reassess 回傳。
5. host.orders(frame) 將 front、tasks、city、recovery 交給場景移動與戰鬥執行。先處理梯上、落地、受控和已進門的單位，禁止重複套用移動。須把 landed、onWall、樓梯進度及通道占用回寫至下一步。座標、碰撞、視覺和傷害都由既有引擎職責處理。每名士兵獨立顯示，保留全自動 AI。
6. host.finish(outcome) 僅收到一次 V4 BattleOutcome，依攻守 armyId 選勝方，remainingPower 保持原部署順序，只作報表用途。由模式接收者接到現有 onSettled 及戰報流程，避免使用回傳值再發獎。回呼失敗後拋棄該場，禁止重播部分已扣血的步驟。

## 驗收

在已安裝專案依賴的環境，沿用專案的 vite-node 執行器，例如 npm exec --offline -- vite-node scripts/step0901h.ts。或使用本次已驗證的 tsx 環境執行以下指令。只有 V4 指定場景，勿以全套舊版測試取代。

~~~bash
node --import tsx scripts/step0901h.ts
node --import tsx scripts/step0901d.ts
node --import tsx scripts/step0901f.ts
node --import tsx scripts/step0901f456.ts
node --import tsx scripts/step0901f789.ts
node --import tsx scripts/step0901g.ts
~~~

- 已在 V27 所需原始碼的隔離副本重現三個 TS2724 錯誤，修改測試設定後，上述六支腳本、相關依賴嚴格型別檢查、攻城與野戰入口瀏覽器目標打包通過。AI 分支另通過變更檔案 ESLint。隔離驗證為相關依賴範圍，未建置接收端完整網站。
- H 使用 V4 K4 部署、真實單位物件與 SoldierStore。站位、梯位與射擊條件由腳本提供。測試涵蓋 40% 登城、反向攻守、弩炮命中、結算一次、90 秒守勝、重複步保護、器械 ID 衝突及獨立野戰。效能量測另見 [G 報告](IDLEARMY_STEP0901_G.md)，其歷史量測使用 H 前的配置。
- 待實機驗收。由接收端提供正式攻城場景，核對每兵一顯示、守方牆上只有弓手、每方陣至多五梯、40% 登城或 30% 占牆、騎兵通行、破口延時、樓梯碰撞及結算一次。檢查非攻城原有設定、重挑與存檔均不變。另量測含碰撞、圖像與完整場景的耗時。既有第九關自動部署問題未列入本批修正。

相關設計可查 [登城](IDLEARMY_STEP0901_F123.md)、[牆面與入口](IDLEARMY_STEP0901_F456.md)、[城內與結算](IDLEARMY_STEP0901_F789.md)。STEP 09.01-D 的舊擊殺門檻已取消，請勿恢復。
