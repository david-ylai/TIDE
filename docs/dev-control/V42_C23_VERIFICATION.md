# V4.2 C.2、C.3｜整合交付

- 基準為 `2205049255511709300d573a961140158fbad43c`，`v4-engagement-melee-trial-1`。使用者的原型接受與 V4.6 辨識待辦見 [設計紀錄](V42_COMBAT_QUALITY_DESIGN.md)；不等同正式驗收。
- C.2 `8a161a4`：[原型、數值與 34 項局部證據](V42_C2_ARCHERS.md)。R1–R5、舊高地、逐步航行、主動撤退辨識及在途箭矢。
- C.3 `5044bcf`：[原型、數值與 36 項局部證據](V42_C3_CAVALRY.md)。K1–K6 及 150 人五兵種，中央與外側同兵力對照、架槍、物理碰撞及士官獨立。
- 整合版本為本文件所在提交。保留 20 Hz、120 秒、原 140% 設定；不新增經濟、正式美術、正式技能或 R042 配平。

## 驗證及人工範圍

[Typecheck](evidence/V42C23-typecheck.stdout.txt)、[Lint](evidence/V42C23-lint.stdout.txt)、[局部回歸原始輸出](evidence/V42C23-regression.stdout.txt)、[Pages 路徑建置](evidence/V42C23-build.stdout.txt)、[本機手機尺寸](evidence/V42C23-mobile.stdout.txt)。未跑完整戰役、大軍效能或手機真機測試。

最終 10 檔 77 項局部測試通過，管理一致性 174／174；Edge 320×568、390×844、568×320 觸控驗證八個新場、中央／外側以及歷史入口。390×844 的 R1、K1、M1 皆在 1× 自然結算。

主入口 [V4 手機試玩](https://david-ylai.github.io/idlearmy-v4-playtest/) 預設「弓箭手對劍士」、1×，只列三弓兵、四騎兵及一個共存場。K4 提供中央／外側對照；步兵與近戰回顧在獨立頁。其餘場景用本機 `?version=4&sandbox=dev`。較清楚的遠距衣甲、士官輪廓與各種正式攻防動作留 V4.6；本次僅用已有箭矢、騎乘、撞擊呈現及短助跑標示。

原型結果不保證全隊衝撞都成功，狹地、敵軍架槍、弓箭集中及實體阻擋會改變結局。C.4 更廣泛的五兵種配合尚未開發；不開始 Phase D 或 V4.3。等待 ChatGPT 技術複驗和使用者試玩。
