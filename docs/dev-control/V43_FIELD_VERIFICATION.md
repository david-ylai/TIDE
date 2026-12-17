# 2612170943 · V4.3 D＋E 視覺複驗候選

Drive 1p1nF0jkvW-wlus2fhKniHAYpuyk4obIk 原始 V0.9。scripts/extract-fields.cjs 以解壓目錄為參數，停用原型軍隊和格線，原渲染器輸出三張 L 純地表及 fixtures_v05 地形。14×14 有效區轉既有核心座標，35 度投影，M03 三座丘陵僅改高度顯示。Vite 由 b25fb25 的 design-assets V0.6（內含 14.1 基礎）抽取 HTML、CSS、士官、徽章、音效、動畫和戰報。保留實際控制器、手勢、地圖選單和核心士兵，無假戰鬥及示例結果；不提供原型測試情境與配置比較頁。

左原型示例，右真實戰鬥： [布陣](evidence/2612170943/plan.png) · [開戰](evidence/2612170943/intro.png) · [勝利](evidence/2612170943/win.png) · [敗北](evidence/2612170943/loss.png) · [戰報](evidence/2612170943/report.png)。正常預編出戰勝利，撤至一陣出戰敗北。V4 army、field 10/10，限定型別、lint 及 Vite 建置。正式節點未變，原型內嵌資產使主包超過 500 kB，音效聽感待人工確認。

## 2612170150 · V4.3 D＋E 第一批｜功能驗證版

829ad45 起，延續 C.2，沿用 20 Hz、120 秒及 140% 試玩基準。174 節點與既有複驗狀態未變。不調 AI、碰撞、數值或獎勵。

**原型待補**：缺 IDLEARMY_Battlefield_Prototype_V0.9.zip（含 fixtures_v05.json）、IDLEARMY_V43_UI_R01_R05_V0.6.html、IDLEARMY_V43_UI_Prototype_14_1_Integrated.html。無法驗證指定幾何、貼圖、全身士官、B 版開戰、金銀翼結算、音效與戰報版型。本次是功能介面及暫用地表，不是上述原型驗收。

M01、M02 同一物理；M03 暫用可通行連續取樣坡面，地面與角色投影共用樣本，核心平面行走，沒有 M07 效果。地圖座標旋轉至核心；縱深節距 84 避免最末格滿編騎兵出生越界。部署與重挑經控制器，實時逐場訂閱傷害與死亡，依雙方陣別、士兵識別去重，不靠環形緩衝重建。普通生還排除士官，方陣明細含士官。最近五場只存在本頁。

V4 TypeScript (-p tsconfig.v4.json)、範圍 ESLint、VITE_V4_PLAYTEST=1 Vite build 通過。Vitest 指定 idlearmy-v43-army、idlearmy-v43-field 10/10，含 110/252、三場地自然結算、勝敗、平手與未決分支、傷害及歸戶。無舊版或大規模測試。

IDLEARMY_SMOKE_ALL_VIEWPORTS=1 執行 scripts/audit-idlearmy-mobile.mjs：Edge 844×390 / 1280×800，三圖開戰、戰報、M01 重挑、返回軍團；調整暫用丘陵投影後再驗 M01 及三圖選場，手機加驗交換、非法落點、敵情、雙指取消及縮放後部署。241 人起始繪製與存活相符。實體手機手感待驗。代表畫面在 evidence/2612170150。
