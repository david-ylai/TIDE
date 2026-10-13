# Tidefront V3

預設入口已切換為 **V3 軍團遠征，3.0.0-alpha.1**。四個重構步驟、單兵戰鬥、半血歸隊、15 關遠征、永久成長與可替換素材架構見 [V3 架構文件](docs/ARCHITECTURE_V3.md)。目前使用程式化角色，正式素材與 iOS 真機驗收尚未導入。

`npm run dev` 啟動新版；網址加上 `?version=2` 可回到保留的 V2。兩版存檔互不覆蓋。新版驗收使用 `npm run audit:v3`；伺服器開在 5174 時可執行 `npm run audit:v3:ui` 重跑瀏覽器點擊與版面測試。

## GitHub Pages 部署

- 原始碼：<https://github.com/david-ylai/TIDE>
- 遊戲網址：<https://david-ylai.github.io/TIDE/>（首次部署成功後可用）
- 使用 Node.js 24，執行 `npm ci` 安裝鎖定版本。
- 推送到 `main` 後，`.github/workflows/pages.yml` 先執行型別、lint、完整測試與正式版瀏覽器檢查，再發布 `dist/`。
- Pages 必須設定為 GitHub Actions。建置根據 Pages 提供的路徑設定 Vite base，避免 `/TIDE/` 下的 JS/CSS 載入失敗。
- 本機檢查正式版：`npm run build -- --base /TIDE/`，再執行 `node scripts/check-pages-build.mjs /TIDE/`。檢查不產生截圖或影片。
- 存檔留在各自瀏覽器的本機儲存空間；線上網址與 localhost 的存檔不會自動同步。
- 上傳排除備份、壓縮檔、本機設定與產生式產物；保留測試必需的 `artifacts/rework/step-1/baseline.json`。歷史瀏覽器比較腳本所需的其他產物須在本機重跑產生。

## 保留的 V2 文件

Tidefront V2 是大軍團堆兵型 2D auto-battle 原型。v2.4.1 在既有一人一顯示、共同 formation anchor、全員傷兵復歸與固定士氣 HUD 上，加入快速潰散結算、較充足的勝利軍資，以及戰敗補給與同關整備重試。

## 啟動

```bash
npm install
npm run dev
```

瀏覽器開啟終端機顯示的本機網址。V1 已封存於 `legacy_v1/index.html`，V2 入口為 `?version=2` 與 `src/v2-entry.ts`。

## 驗證

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run audit:playability
```

`audit:playability` 會執行 30 seeds x 3 英雄 x 3 招募策略，共 270 組前五關戰役，輸出至 `docs/audit-data/`。

## v2.4.1 核心規則

- 新戰役從 `24` 名刀兵開始，BattleEngine 不再偷偷補兵。
- `CampaignState.armyRoster` 是跨關兵力來源；每場建立不可變的 `beforeBattleRoster` 快照。
- 每個兵種分別記錄開戰、存活與傷兵；所有我方傷兵於下一場完整歸隊，armyRoster 不因戰損減少。
- 勝利軍資使用 1.3 倍獎勵；失敗不推進關卡，低資金時補足至少 30 金幣並可先招募再重試。
- 招募支援 `+1 / +10 / +50 / +100 / 最大`，每次只增加所選兵種。
- 三名英雄皆實際進入戰場，具備被動、普攻、Q 技能、冷卻與倒地狀態。
- 暫停由 `PhaseMachine` 統一管理，暫停時 simulation、傷害與技能冷卻都停止。
- CountAuditor 同時驗證 Campaign 與 Battle 的兵種數量等式；不一致時阻止存檔或推進。
- Canvas 逐名繪製 SoldierStore 中的存活士兵；LOD 只改細節，不改顯示人數。
- Canvas 占滿 Game Shell，HUD、軍勢摘要與命令列使用 overlay，不再以永久左右欄壓縮戰場。
- 玩家兵種共用 formation anchor，各自維持前排、前中排與後排角色帶；前排倒下後存活者立即重排並向前補位。
- 英雄依職業占用陣型專屬 slot；戰鬥中可切換標準、盾牆與護弓陣型，單位以 0.75 秒重整而不瞬移。
- 四種底層陣型資料會實際重排 formation slots；700 人標準陣型約為 50 人 x 14 排。
- CameraController 依兩軍、英雄、戰線與表現階段自動 fit，並支援拖曳、滾輪與重置。
- BattlePresentation 提供列陣、行軍、齊射、接敵、壓制、潰敗與勝敗事件。
- 士氣崩潰後敗方原地停止戰鬥，0.8 秒後直接結算，不再向後撤退拖長戰鬥。
- 全軍士氣固定顯示於螢幕 HUD；世界座標只繪製低干擾的接戰痕跡與軍團旗幟。
- 戰況提示只從現有兵力、位置、兵種與戰線優勢推導，不會修改 AI、傷害或平衡。
- 主選單使用程序化英雄與逐名軍陣建立持續行軍場景，沒有正式圖片時仍可完整運作。
- 正式 UI 使用繁體中文；工程計數與效能資料只在 Debug 模式顯示。
- SoldierStore 以 TypedArray 保存 action state、tick、phase、variant、facing 與一次性事件旗標，不為個別士兵建立 timer。
- 刀劍在 impact tick、長矛在矛尖到達時、弓箭在 release 後的 projectile impact tick 才結算傷害。
- 中、高畫質只將被挑選的前線攻擊者提升至 LOD 1，其餘士兵維持大軍 LOD；低 LOD 仍保留砍、刺、射語意。
- Performance Lab 支援待機、行軍、前線、齊射、混合負載與動畫品質比較。
- 普通士兵有效耐久比例集中於 `balance.casualtyHealthScale`，死亡先倒地再留下逐人屍體／傷兵十字至本關結束。

## 主要資料流

```text
Campaign roster
  -> Battle opening snapshot
  -> ArmyGroup + SoldierStore
  -> BattleResult casualty rows
  -> full wounded recovery to the same roster
  -> victory recruitment and next-stage opening roster
  -> or defeat supply, recruitment and same-stage retry
```

架構細節見 `docs/ARCHITECTURE_V2.md`，數量守恆圖見 `docs/CAMPAIGN_COUNT_FLOW.md`。Task 02A 的動作、時序、效能與人工稽核見 `docs/ATTACK_ANIMATION_SPEC.md`、`docs/WEAPON_IMPACT_TIMING.md`、`docs/ANIMATION_PERFORMANCE_STRATEGY.md` 與 `docs/ATTACK_ANIMATION_PLAYABILITY_TASK02A.md`。

## 原始碼審查包

```powershell
powershell -ExecutionPolicy Bypass -File scripts/create_review_package.ps1
```

輸出為 `review_output/Tidefront_V2_SourceReview_v2.4.1_<timestamp>.zip`。封裝會重新執行安裝、型別、lint、測試、build、可玩性與 SoldierStore/renderer 數量檢查，並收錄既有實機稽核資料。
