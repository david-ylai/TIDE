# 2612162108｜軍團管理與平原實戰

驗證：Typecheck、Lint、V4 Web Build 通過。原套件在指令更新前已中止，不聲稱全套通過。隔離測試找到圖示庫直接匯入與歷史局部變數 window 誤判，改由宿主提供圖示並將變數更名 tailSeconds，無戰鬥參數變更；當時局部重測 10/10。後續只執行 V4.X。

基準 160093c6 / 2612140208，規則 v4-army-quality-playtest-1。測試候選，非正式核准。

- C.0：trial/contracts.ts 定義 0.1 交付、美術、部署格及報表欄位。plain.ts 將左方進攻轉為核心向上，(x,y) → (y,1120−x)；battle-screen.ts 反轉士兵、朝向、箭矢起迄及事件。只接 plain-test 0.1，非空特殊地形拒絕。戰報預留 subscribeCore，按 sessionId、armyId、formationId 識別，不靠畫面緩衝。GLB、圖集替換、正式戰報未實作。
- C.1：trial/settings.ts 集中暫用成本與倍率。數字品質明示傳入；只有舊部署轉接保留 level=1。兵與士官均一次套用 HP、damage、armor、interval/frequency、speed，20 Hz 可能量化相鄰品質的實際間隔。B.1 AI、不分品質的暫用 basePower=1、140% 基準及 120 秒不變。
- C.2：控制器以 requestId 去重、草稿驗證後提交；預編 10 陣支出 6600，剩 3400 金幣、1200 鐵礦。重置按總預算與已取得獎勵重算；無發獎、無永久存檔。單頁內返回及重掛保留，整頁重載重新開始。出戰順序自動配置，敵軍固定，seed 43。
- tests/idlearmy-v43-army.test.ts：5 組局部通過。滿員轉換扣 60、扣 660、返 510；重送、超額、資源不足及 T4 拒絕。18 陣持有測試單獨加測試資源，12 陣滿編以獨立名冊驗 252 人，不開放超支。初始 110 人；擴編後 111 人自然結算，另選入預備軍後重挑 122 人滿血。
- 手機檢查：scripts/audit-idlearmy-mobile.mjs 驗證管理、取消及確認重置、開戰、返回及 B.1 五場。裝置模擬不代替真機人工試玩。
