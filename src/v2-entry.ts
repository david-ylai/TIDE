import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/battle.css";
import "./styles/responsive.css";
import { GameController } from "./app/game-controller";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("找不到 #app 根節點。");
try { new GameController(root).start(); }
catch (error) {
  console.error(error);
  root.innerHTML = '<main class="fatal"><h1>遊戲啟動失敗</h1><p>請重新整理頁面。錯誤代碼：BOOT_001</p></main>';
}
