# Tidefront V2 Agent Rules

1. 不得破壞一人一顯示：一名邏輯士兵必須有一名實際繪製士兵。
2. 不得用圖示、數字、雲霧或軍團方塊代表多人。
3. LOD 只能降低單兵繪製細節，不得減少士兵數量。
4. UI 不得直接修改 game state，必須經由 `GameController` action。
5. Renderer 不得計算傷害或改變戰鬥數值。
6. Data 檔不得包含 `apply()` 或直接修改 state 的函式。
7. 不得建立新的 God Object。
8. Selector、數值與文字不得散落，應集中在 data 或 UI module。
9. 所有新功能必須補測試。
10. 修改戰鬥數值必須集中於 `src/data/balance.ts` 或純資料。
11. 修改存檔結構必須增加 migration。
12. 所有關卡必須通過 smoke test。
13. 不得刪除 `legacy_v1/`。
14. 不得以降低顯示人數解決效能。
15. 完成前必須執行 `npm run typecheck`、`npm run lint`、`npm run test`、`npm run build`。
16. 正式角色素材只能透過 `src/data/unit-visuals.ts` 與 SpriteAtlas 接入，不得在 renderer 硬編碼路徑。
17. 素材替換不得修改 BattleEngine 或 SoldierStore，載入失敗必須保留程式化角色 fallback。
