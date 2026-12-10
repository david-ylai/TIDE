# V4.0｜里程碑整合檢查

外部驗收採認：R001～R018 全數 APPROVED，R031 維持 APPROVED，整體 19／174。審查資料為 `73d92910adfaf9a3313183803efb49130b50bf05`，受審程式／測試基準是 `6a0a91e0eaeac723067f581e7dd7fba256555004`。兩者的 `src`／`tests`／`scripts`／`package.json` 無差異。兩筆提交均保留，不用後續文件提交代替受審基準。

## 一次性檢查

- [基準提交原始記錄](evidence/V40-milestone-commits.stdout.txt)。在修改 V4.1 程式前執行一次 [正式 Web Build](evidence/V40-milestone-web-build.stdout.txt)，通過。
- 以一份去重清單執行 [V4.0 全部基礎測試與相關 V3.1 核心回歸](evidence/V40-milestone-regression.stdout.txt)：30 檔案，334 個案例中 333 通過；唯一失敗是 R004 舊斷言只比對策略前三個參數，未包含 R015 已接受的第四個唯讀基礎屬性。修正斷言後[只重跑該案例](evidence/V40-milestone-assertion-recheck.stdout.txt)通過，未改 R004 邏輯，也未重跑完整集合。不是單次全綠的原始紀錄。
- [保留的 JSON 輸入](evidence/R018-seed-probe.input.json)以同一 SHA-256 重播，保存 [V4.0 里程碑輸出](evidence/V40-milestone-replay.stdout.json)。V4.1 修改後再載入同一輸入，[輸出](evidence/V41-v40-replay.stdout.json)與里程碑完全一致。沒有執行完整戰役或手機效能驗收。

## 延後事項

- R016 新增事件後，未重新量測大軍效能。不把先前效能數據套用到目前的事件配置。
- `BattleView` 只提供當前 tick 的邏輯事件，不是完整事件歷史。多 tick 渲染需要另外消費跨 tick 的事件；正式動畫仍需處理結算後的在途攻擊，現階段不新增這套行為。
- 只有場景資料中明列的測試指令可穩定重播；Sandbox 手動除錯操作尚未納入正式回放。沒有實作正式動畫、正式回放或真正 3D 的投影／反查。
