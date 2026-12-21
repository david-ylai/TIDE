# STEP 08.11-D｜局部碰撞、交戰站位與避障查詢

接續 [08.11-C](IDLEARMY_STEP0811_C.md) a7aadc0。本次修改共用戰鬥核心，試驗設定沿用 v43-soldiers-14-111111，未變更試玩預設。目標是減少重複運算，保留原本會選擇的站位、行進路徑與碰撞結果。

## 為什麼先處理站位

C 版每方 500 人的 120 步紀錄中，前線規劃平均占每步 60.02 ms，整步為 102.63 ms。另以 Node CPU 取樣，通路淨空、空間查詢及尋找交戰位置皆為主要耗時項目。此紀錄用於選擇優化範圍，跨時段耗時不直接作為新舊版本對照。

## 變更與限制

- [局部碰撞](../../src/battle-core/collision.ts) 依原本的隊伍和 RBush 回傳順序讀取候選，省去搬移到鄰兵陣列的工作。完整一輪都沒有接觸才省略剩下的空輪次。有接觸時仍按原本的推擠、補位讓路、地形約束和重建門檻處理。
- [通路淨空](../../src/battle-core/contact-space.ts) 只需要知道是否存在阻擋。前線規劃用同一份格內清單查兩軍，找到阻擋就停止。一般移動和騎兵避障也可在第一隊已擋路時省略第二隊查詢。索引邊界依最後重建時的快照，精確距離依士兵即時位置。保留離開接觸的條件與友敵半徑差異。
- [前排站位](../../src/battle-core/frontage-windows.ts) 先排除已預約的位置才計算兩段距離，保持原本排序與同分判定。後排尋找落點也共用遇阻即停的查詢。
- [後排與側翼](../../src/battle-core/frontage-pressure.ts) 用局部格子記錄已到達或幾何上不合法的位置，單一路段被擋仍可從別處進入。預約達 16 筆時，按前向、側向、步距與各筆半徑排除整個搜尋區域以外的預約。保留斜向、側翼最外格與縮短步距的路線。
- 不改變衝鋒次數、續撞、傷害、擊退、鎖敵或讓路規則。既有擁堵情況可能仍然出現。

## 驗收

[step0811d.ts](../../scripts/step0811d.ts) 對照只提供 nearby 的原查詢，涵蓋 4,256 組通路條件，其中 2,828 組遇阻。另驗證快照與現位置分離、遇阻停止、旋轉搜尋範圍、重疊士兵分離及孤立士兵不受影響。既有 5,184 組格線查詢、前排補位與 K4 重播檢查通過。

與 C 的保存紀錄比對，32 組固定戰局的逐步生命、位置、目標與攻擊時間摘要及非計時統計完全一致。G9 保持 15 人衝撞、7 人續撞。4 組邊界檢查通過，27 組雙跑重播與 14 組追擊停滯紀錄一致。每方 50、100、200、300、500、1000 人各 120 步的逐步摘要、戰報、整隊搜尋及移動呼叫次數一致。通過嚴格 TypeScript、變更檔 ESLint 與瀏覽器戰鬥核心打包。未做畫面試玩。

## 每方 500 人耗時

Node 24.24.0，種子 43。兩版在相同程序使用獨立模組，先跑 20 步暖機後重新建場，交替先後順序。每步只量戰鬥核心，關閉計時觀察器，於計時外逐步核對士兵狀態與最終戰報。

| 測試 | C 平均 ms | D 平均 ms | C p95 ms | D p95 ms | D 較快步數 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 同時執行其他測試 | 116.89 | 108.93 | 202.54 | 185.24 | 78/120 |
| 單獨執行 | 104.17 | 97.57 | 153.56 | 148.19 | 86/120 |

單獨執行平均耗時下降 6.3%，仍高於 20 Hz 的每步 50 ms 預算。兩次測量使用同一部署和種子，不能推論所有戰場或瀏覽器都會有相同改善。

## 重跑

在 C 與 D 兩份工作目錄各自安裝專案依賴。從 D 的根目錄執行，下例假設 C 版位於 ../C。使用同一個 Node 版本，分開執行各項測試。

```sh
export MOUNTED_RECOVERY=1
for v in 07 08 086 0810c 0811a 0811b 0811c 0811d; do
  npx --no-install esbuild scripts/step$v.ts --platform=node --format=esm --bundle --outfile=step$v.mjs
done
npx --no-install esbuild ../C/scripts/soldier-stress.ts --platform=node --format=esm --bundle --outfile=base.mjs
npx --no-install esbuild scripts/soldier-stress.ts --platform=node --format=esm --bundle --outfile=next.mjs
node step0811d.mjs ./base.mjs ./next.mjs
node step07.mjs
EDGE_PROBE=1 node step08.mjs
node step086.mjs
node step0810c.mjs
node step0811c.mjs
npx --no-install esbuild ../C/scripts/step0811a.ts --platform=node --format=esm --bundle --outfile=old.mjs
node old.mjs > c.jsonl
node step0811a.mjs > d.jsonl
node step0811b.mjs c.jsonl d.jsonl
```

step0811b 的成功字串沿用舊版標題，實際比對的是命令列給的兩份資料。
