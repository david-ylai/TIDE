# Tidefront FEEL PASS 第1輪

日期：2026-10-09。第7步依使用者要求暫停；本輪只執行提供的手感改善計畫 Phase 0、A1、A2、A3。

## 1. 完成項目

- Phase 0：建立三英雄 × 15關的45場可重現基準與嚴格比較器；新增真實瀏覽器千人對千人效能量測。移除 V3 的兩個無引用技能常數，修正架構文件及進度表。
- A1：預設開啟音效，首次 action 手勢解鎖 WebAudio；預先合成三變體緩衝區、噪音／低音／FM金屬聲、低通雙鋸齒號角、技能及勝敗旋律。0.1秒視窗按種類彙總，最多24聲道（含底噪），超額優先丟棄低優先音效。暫停停止聲音，隱藏頁面 suspend；2×／4× 音量乘0.6並停止底噪，不把倍速套用到音高。
- A2：600顆固定容量 SoA 粒子池；白黃命中火花、格擋環、死亡塵土、衝鋒環及木屑。固定鏈結緩衝依顏色／4階透明度分組，但仍逐顆 fillRect，不合併人物或刪掉粒子。命中 tint 預先快取，僅繪製1.5像素／0.08秒後仰，快取上限4096張。一般傷害數字預設關閉，保留衝鋒、英雄受傷及技能實際擊倒提示。
- A3：實際 impact 半徑預警；戰士雙環與8道斬線、遊俠垂直箭雨及落點塵土、法師脈動預警及快取光暈。以 castId 的 killed 事實彙總「技能！擊倒 N」，冷卻結束只提示一次。1× 命中短暫0.4倍／0.25秒呈現慢動作，不修改固定模擬步長。
- 呈現物件由控制器 session 持有，DOM／renderer 重建不重播事件。戰鬥結束後呈現繼續淡出，模擬不繼續執行。
- 音效、震動及一般數字偏好使用獨立 `tidefront.presentation.v1`，不改遊戲存檔格式；演練完全不存取 Storage。
- reduced-motion 關閉震動、技能脈動、擴散縮放、全幕閃光及慢動作。閃光 alpha 0.1、80ms、最小間隔0.34秒。

## 2. 未完成／延後

- A4～A7、Phase B～D，以及重製第7～10步都未執行。
- 不調整技能威力、敵人、買兵、經濟、升級價格、軍陣／碰撞或關卡。保留 V2、legacy_v1 與既有封存檔。
- 音效聽感、技能爽感、是否仍想快轉，不能由自動測試認證，仍需作者試玩。

## 3. 文件與實際程式差異

- 原本已存在技能 impact 預警，本輪加強而非另造命中判定。
- `measure-rework-step6.ts` 是離線戰役／構築量測，不能產生真實 Canvas render 時間；本輪用獨立的 `measure-feel-perf.mjs`、真實 rAF 和既有試驗的1000對1000 fixture。
- 活躍技能數值以 `data/hero-skills.ts` 為準：戰士62／52／0.4秒，遊俠半徑65／傷害38／射程340，法師半徑60／傷害48／射程320／延遲0.55秒。只刪除未使用的75／85，不改活躍數值。
- 一般視覺事件上限仍保留12／tick，沒有因建議值24而直接增加負擔。震動對同幀密集事件取最大強度再加 trauma，避免每次命中都將鏡頭推到最大震幅。
- 戰役基準與原 smoke 一致：固定seed、固定購買輪替、每20tick嘗試技能、不帶 run effects。比較包含浮點秒數、全部傷亡與金幣欄位，不四捨五入後比較。另有固定步長測試確認慢動作只改牆鐘時間。
- 稽核預設可保留原截圖行為，但本次使用 `TIDEFRONT_CAPTURE_MEDIA=0`，不重新製造大量測試影片／截圖。

## 4. 測試與稽核

- 45場基準：45／45勝利，前後全部欄位完全相同。
- 新增音效11項、呈現9項測試；舊音效測試改驗證手勢鎖定及失敗回退。原先的「三個 oscillator」是被淘汰的實作，不是要保留的戰鬥規則；新測試另驗證24聲道上限、環境音優先讓位、聚合、去重及600顆粒子均有繪製。
- 八尺寸正式瀏覽器稽核通過：390×844、430×932、768×1024、1024×768、1366×768、1440×900、1920×1080、740×390。沒有 body／橫向捲動，招募、tab、開始戰鬥、暫停／倍速可點；畫布非空、一人一顯示、完整結算／獎勵／存檔／傳承生命週期正常，V2可啟動，pageerror 0。
- 三英雄真實合法施放，技能橫幅擊倒數與實際 killed 相同；音效手勢解鎖、暫停靜音、重播去重、reduced-motion、獨立偏好保存／重載通過。演練的 localStorage／sessionStorage getter 與 Storage 方法全攔截，呼叫數0。
- 152個 V2／legacy／戰鬥核心／章節／地形／技能數值／依賴檔案與封存ZIP位元組完全相同；ZIP SHA256仍為 `67d4abe95e3b5b0526c52c4ddb8be68cb0d19325ddab4e25956eb4f8124f9a3f`。
- 最終 `npm run typecheck`、`npm run lint`、`npm run build` 通過；集中 UI 文字與 selector 後再次完整執行 `npm run test -- --maxWorkers=2`：54檔、355項全數通過（260.97秒）。三英雄實際技能瀏覽器稽核也再次通過。沒有改逾時值或放寬斷言。
- 原始完整測試高並行時有兩項既有模擬測試碰到5秒逾時；不改時間上限或斷言，改以限制測試並行重跑。

## 5. 效能對照

3次獨立 headless Edge 真實 rAF；每次1000對1000，1×至10模擬秒，接著要求4×再推進12模擬秒。修改前為原版預設無音效；最終修改後由真實點擊解鎖音效，包含技能事件訂閱、呈現frame、音效聚合及實際播放，不只測單獨 renderer。

| 指標 | 修改前 | 修改後 | 門檻／結果 |
| --- | ---: | ---: | --- |
| simulation mean | 18.374 ms | 17.525 ms | -4.62%，在±5%內 |
| render mean | 5.972 ms | 6.218 ms | +0.247 ms，低於+1.5 ms |
| render p95（3次最大值） | 9.10 ms | 9.50 ms | ≤10 ms |
| 實測4× | 3.75× | 3.67× | ≥3.2× |

開場五個LOD皆2000名存活＝2000名繪製；10秒三次皆1741名存活＝1741名繪製，並未減少顯示人數。這些是本機樣本，不是所有設備的效能保證。

最終樣本：`performance-audio-balanced.json`，native AudioContext running，實測最高9聲道（上限24），每次4×分別3.78、3.44、3.80倍。音訊採 `balanced` 提示，不要求超低延遲；聲音窗口與音高規則不變。

保留失敗與取捨：第一版鎖定音效的樣本為 render 6.323ms／p95 8.6ms／simulation 18.047ms／4× 3.52，已達標。額外音效解鎖的初次摘要為 simulation -7.70%（較快但仍超出雙向門檻）、render p95 7.9ms；此初次腳本在斷言前未寫出完整樣本，已修正為失敗也保存。後續 `performance-audio-unlocked-recheck.json` 為 +6.81%／p95 12ms，未過；`performance-audio-optimized.json` 的複雜路徑粒子方案為 +12.79%／p95 13.4ms，未過，沒有採用。最後改為分組逐顆 fillRect 與 balanced 音訊後，四項原門檻全通過。未更改門檻、戰鬥數值或顯示人數，也不把未過樣本刪掉。機器負載與音訊時間有波動，後續設備仍需重測。

重現：

```text
npm exec --offline -- vite-node scripts/baseline-campaign.ts --compare docs/rework/baseline-before-feel-pass.json --output docs/rework/baseline-after-feel-pass.json
$env:TIDEFRONT_PERF_AUDIO="1"
node scripts/measure-feel-perf.mjs docs/rework/performance-audio-balanced.json --compare docs/rework/baseline-perf-before-feel-pass.json
node scripts/audit-feel-pass.mjs
$env:TIDEFRONT_URL="http://127.0.0.1:4173/"
$env:TIDEFRONT_CAPTURE_MEDIA="0"
npm run audit:v3:ui
```

## 6. 需要作者判斷

先試玩第1、5、10、15關：是否能分辨砍擊／格擋／衝鋒？技能瞬間是否清楚？仍想快轉是在何時？建議先評估聲音與技能回饋，再決定是否進入第2輪地形／鏡頭／戰報；本輪沒有解決失敗成本與購兵經濟問題。

1×慢動作依計畫先採預設啟用，2×／4×及 reduced-motion 禁用。若作者覺得妨礙節奏，下一輪可討論是否保留，不先調整玩法或技能數值。

## 7. 後續戰鬥流程方案（2026-10-11）

使用者另提供 `files.zip`，包含Phase E～H方案與診斷腳本。本次先做其第6輪E0／E1／E3，不代表A4～A7或B～D已完成，也不是繼續原第7步。

本輪授權改軍陣與槍兵行為，因此原先45場完全相同的要求只適用上面的Phase A歷史紀錄；本輪另產生45場before／after與差異表，保留購兵輪替、技能頻率、關卡與基礎數值。結果45／45全勝但戰損與時間有變，不覆寫原Phase A基準。

現階段部分驗收：小型場景槍兵15秒接戰與simulation增幅未達標，未放寬門檻或以仍達4倍速掩蓋。詳見 `BATTLE-FLOW-ROUND-6.md`、`CAMPAIGN-FLOW-DIFF.md` 及 `performance-flow-comparison.json`；後續E2／E4／完整F／G／H未開始。
