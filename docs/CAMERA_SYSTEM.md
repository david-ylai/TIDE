# Camera System

## 責任

`CameraController` 只計算 world-to-screen transform，不修改 BattleState、士兵位置或戰鬥結果。Canvas internal resolution 等於容器 CSS pixel size，世界以 `balance.battleWidth / battleHeight` 為固定座標基準。

## 自動鏡頭

1. 掃描 SoldierStore 的 alive soldiers，加上存活英雄，建立 living bounds。
2. 桌面寬度大於 1,050 px 時保留約 540 px HUD safe area；窄螢幕使用 90% 寬度。
3. 高度安全區桌面為 84%，手機為 72%。
4. 由 bounds、padding 與 viewport 計算 fit zoom，再套用各 presentation phase 的 zoom 上限。
5. DEPLOYMENT / ADVANCE 對準兩軍中心；CLASH / PRESSURE 對準 battlelineY。
6. 每幀使用 `1 - exp(-dt * 5.5)` 平滑插值位置與 zoom。

## 階段 Zoom

| 階段 | 上限 |
| --- | ---: |
| DEPLOYMENT | 1.08 |
| ADVANCE | 1.14 |
| OPENING_VOLLEY | 1.26 |
| CLASH / PRESSURE | 1.42 |
| ROUT | 1.32 |
| VICTORY / DEFEAT | 1.18 |

實際 zoom 尚受 fit result 與全域 `0.52..1.85` 限制，因此 800 vs 800 仍優先容納主要軍陣，不會只為接敵特寫裁掉大部分部隊。

## 手動操作

- 滾輪：`zoomBy()`，指數縮放並限制在 0.52 至 1.85。
- 拖曳／中鍵：`panBy()`，screen delta 依目前 scale 轉成 world delta。
- 鏡頭按鈕：清除手動 offset，立即回到自動 fit。
- 手動輸入後保留 4 秒，再平滑接回自動鏡頭。

## 邊界

- X 位置限制於世界左右各 120 px 內側；Y 位置限制於上下各 150 px 內側。
- auto target 再使用較保守的 X 260、Y 330 邊界，防止視角露出戰場外。
- Camera 移動只改 transform；CountAuditor 與 rendered count 不因視野位置減少。

## 驗證

- 單元測試涵蓋兩軍 fit、zoom 上下限、reset 與平滑過渡。
- 瀏覽器已驗證 1366x768、1600x900、1920x1080、2560x1440，以及 390x844 手機畫面。
- 800 vs 800 Debug 截圖顯示 logical/alive/rendered 皆為 1,600，鏡頭不以隱藏士兵換取 fit。

