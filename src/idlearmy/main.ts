import "./sandbox/sandbox.css";
import { SandboxGameController } from "./sandbox/game-controller";

new SandboxGameController(document.querySelector<HTMLElement>("#app")!);
