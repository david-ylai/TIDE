# 中世紀可愛像素風格參考

作者頁核對日期：2026-09-09。本輪僅提供風格參考，未下載、購買或匯入角色素材。

## 1. Tiny Swords / Pixel Frog

![Tiny Swords 作者預覽](https://raw.githubusercontent.com/Adriano-97/pixelImages/refs/heads/main/BigBanner_03.gif)

[作者與素材頁](https://pixelfrog-assets.itch.io/tiny-swords)

- 風格：圓潤可愛的中世紀 RTS，角色、武器與陣營色彩鮮明。
- 現有內容：戰士、長槍、弓手、建築、地形與 UI；免費人類素材有五組陣營色。
- 導入注意：需要另外確認騎兵與上下方向動畫，不能假設所有兵種與五種狀態都齊全。64x64 是地形網格，並不代表全部人物影格大小。
- 作者條款允許商用及修改，但禁止重售／重新打包素材；新版不可直接當成舊版 CC0 授權使用。

**我的判斷：最接近可愛、容易看懂兵種的手機戰爭遊戲。**

## 2. Mini World Sprites / Shade

![Mini World 作者預覽](https://img.itch.zone/aW1nLzQyNDA0ODMucG5n/original/1DNf6A.png)

[作者與素材頁](https://merchant-shade.itch.io/16x16-mini-world-sprites)

- 風格：16x16 微型中世紀世界，士兵、城鎮與環境比例緊湊。
- 現有內容：百種以上角色與大量建築，更新內容包含弓手、長槍兵、騎士及馬。
- 導入注意：需逐兵種核對走路、攻擊、受擊與死亡動畫，不能將靜態圖當成完整動作包。
- 作者頁標示 CC0，並明示可以商用、修改。

**我的判斷：較適合密集軍團與千人戰場的視覺尺度，但實際效能仍要用遊戲測量。**

## 3. Humble Beginnings / YonoDavid

![Humble Beginnings 作者預覽](https://img.itch.zone/aW1nLzEzNTY0MzA0LnBuZw%3D%3D/original/2fC%2Fey.png)

[作者與素材頁](https://yonodavid.itch.io/humble-beginnings)

- 風格：色彩清爽、溫暖的 16x16 中世紀冒險世界。
- 現有內容：角色與敵人的四向待機、走路、攻擊、倒下動畫，以及草地、水面、房屋與帳篷。
- 導入注意：不是完整戰爭兵種包；槍兵、騎兵及陣營差異仍需補齊。頁面授權標籤與條款敘述應在正式使用前確認一致。

**我的判斷：適合較輕鬆的冒險感，戰爭辨識度需要額外設計。**

## 建議選擇

優先比較 Tiny Swords 的角色輪廓與 Mini World 的軍團尺度。不要直接混搭不同像素密度與視角。選定後仍由 `src/data/unit-visuals.ts` 和 SpriteAtlas 接入，保留程式化角色 fallback；兵種、碰撞、傷害與士兵人數不依圖片大小改變。
