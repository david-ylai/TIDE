# IDLEARMY STEP 07｜士兵 AI 獨立實作

基準 a064250，程式提交 8344d39。僅供 V4.3 開發測試。原試玩 challenge 仍使用 v43B1Trial。未修改存檔、UI、已審狀態或部署流程。人工驗收與主線合併另行處理。

## 如何驗證

在專案根目錄安裝既有依賴後執行。測量使用 Node 24、TypeScript 5.9 與 esbuild。只編譯 V4.X 戰鬥入口、檢查腳本和必要依賴。

```sh
npx esbuild scripts/step07.ts --bundle --platform=node --format=esm --outfile=step07.mjs
node step07.mjs
npx esbuild scripts/step07-grassland.ts --bundle --platform=node --format=esm --outfile=grass.mjs
node grass.mjs
npx tsc --noEmit --strict --noUnusedLocals --noUnusedParameters --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --resolveJsonModule --types node scripts/step07.ts scripts/step07-grassland.ts
npx esbuild src/idlearmy/battle/scenario-battle.ts --platform=browser --bundle --format=esm --target=es2022 --outfile=step07-browser.mjs
```

## 配置與責任

- src/idlearmy/data/v43-tactics.ts 匯出 soldierAIProfiles。依序加入側翼修正、近戰恢復、騎兵攔截路線、衝撞、兵種協同、轉援。第六組 step07Trial 的規則及配置版本同為 v43-soldiers-1-111111。以 withBattleRules(scene, step07Trial) 建立沙盒戰例。關閉全部功能時直接使用 v43B1Trial。
- 軍團保留 0.50 秒重判與 1.50 秒承諾。記錄側翼原先配合的方陣。單兵一般受阻首次重判改為 10 步。接戰線按是否實際接近敵人檢查進度。
- 騎兵對有效弓兵路線維持優先權，重新驗證切入點。首撞原始傷害為普攻加 30。每次有效撞擊沿用地形與減傷，嘗試擊退，存活且未免疫者硬直 3 步。首撞後消耗首衝資格，另記同次續進方向、首名 ID、距離與期限。最多 6 步內沿原方向實際接觸第二名，原始傷害乘 0.75，沿用原攻擊 ID。每次接觸分開產生 chargeImpact。原有目錄乘數留給原版配置。
- 弓兵下一箭重查近身威脅。盾兵失去敵人後檢查附近仍在攻擊的同陣盾兵。槍兵搜尋鄰盾可刺擊的位置，對正面有效衝鋒優先準備架槍。受控與已啟動攻擊沿用原機制。
- relief.ts 在小股敵軍出現時檢查接戰、可達性及可替補者。援線評分以局部血量、行軍時間、可接戰敵人數及預約估算。只剩一名敵人時保留接戰者或追擊者，其他可調度部隊就近警戒。standby 仍可保留敵陣識別碼。

## 實測與待查

主測試含 11 個原版、5 個中間配置及 11 個整合版案例，每組執行兩次，核對攻擊事件與部分士兵狀態雜湊。另有注入測試檢查第 6／7 步邊界、首名仍阻擋、急轉、第二撞傷害和架槍、硬直與免疫、受阻重判、弓兵換靶、失盾遇騎及唯一追擊方陣陣亡後的接替。草原測試使用自動部署、預設藍軍、seed 43 與平原核心，無養成或手動輸入。

| 案例 | 原版 → 整合版 | STEP 08 回放重點 |
|---|---|---|
| K3 側翼突襲 | 產生衝撞的騎兵 5 → 4，整合版有 3 名完成第二撞 | 檢查與目標的距離及首衝交接，確認沒有跑到底線 |
| K4 中央部署 | 騎兵對弓兵正傷害事件 24 → 16，兩版均無衝撞 | 拆分路線、阻擋與弓兵轉火的影響 |
| K5 正面拒馬 | 攔截 6 → 7 | 確認各次攔截方向、準備時間與實際撞擊先後 |
| T4 多線 | 434 → 495 步 | 檢查轉援延遲與存活時間差異 |
| G3、G6、G9 | 多陣同指殘敵片段分別為 5 → 4、8 → 7、8 → 7 | G6 峰值兩版皆為 8，需分辨原地待命、實際移動及交戰 |

每步 0.05 秒。多陣同指依存活方陣命令統計，至少三陣指向同一個剩一至兩人的敵陣，且另有敵軍存活。相鄰步的相同目標合併計數。不能只用片段數判定有效支援或戰力平衡。完整草原十關、鏡像、多種子、狹窄通道與高地、步進耗時 P95、實際手機畫面及全站建置尚待驗證。戰報整合須區分衝鋒次數與撞擊人次。
