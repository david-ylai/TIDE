import { FixedStepClock } from "../../battle-core/clock";
import type { CreateSandboxRenderer, SandboxRenderer } from "./renderer-port";
import { ArmyBattle } from "../battle/army-battle";
import {
  sandboxScenarios,
  sandboxSetup,
  type SandboxScenario,
} from "../data/sandbox";
import { idleArmyRules as rules } from "../data/foundation";

const ui = {
  scenario: "[data-scenario]",
  status: "[data-status]",
  play: '[data-action="play"]',
  speed: '[data-action="speed"]',
  buttons: "button[data-action]",
  canvas: "canvas",
};

type SandboxAction = "load" | "play" | "speed" | "tick" | "finish" | "officer";

export class SandboxGameController {
  private battle = new ArmyBattle(sandboxSetup("contact"));
  private readonly renderer: SandboxRenderer;
  private readonly clock = new FixedStepClock(this.battle.hz);
  private playing = false;
  private fast = false;
  private last?: number;
  private hudTime = -1;

  constructor(private readonly root: HTMLElement, createRenderer: CreateSandboxRenderer) {
    document.title = "IDLEARMY V4.0 · Debug Battle Sandbox";
    root.innerHTML = `<main class="ia-sandbox"><header><h1>IDLEARMY V4.0</h1><a href="?version=3">返回 V3.1</a></header>
      <canvas aria-label="測試戰場"></canvas>
      <footer><div class="ia-controls"><label>測試場景 <select data-scenario>${Object.entries(
        sandboxScenarios,
      )
        .map(([key, label]) => `<option value="${key}">${label}</option>`)
        .join("")}</select></label>
      <button data-action="load">載入／重置</button><button data-action="play">開始</button>
      <button data-action="speed" aria-label="戰鬥倍速：1×">1×</button>
      <button data-action="tick">單步</button><button data-action="finish">快進至結算</button>
      <button data-action="officer">擊倒我方士官</button></div>
      <output data-status></output></footer></main>`;
    this.renderer = createRenderer(this.root.querySelector<HTMLCanvasElement>(ui.canvas)!);
    this.root.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        ui.buttons,
      );
      if (button && !button.disabled)
        this.dispatch(button.dataset.action as SandboxAction);
    });
    this.render();
    requestAnimationFrame(this.frame);
  }

  private dispatch(action: SandboxAction): void {
    if (action === "load") {
      const value = this.root.querySelector<HTMLSelectElement>(
        ui.scenario,
      )!.value;
      const scenario: SandboxScenario =
        value === "timeLimit" ? value : "contact";
      this.battle = new ArmyBattle(sandboxSetup(scenario));
      this.renderer.resetCamera();
      this.playing = this.fast = false;
      this.restartClock(true);
    } else if (!this.battle.result) {
      if (action === "play") {
        this.playing = !this.playing;
        this.fast = false;
        this.restartClock();
      } else if (action === "speed") {
        this.clock.cycleSpeed();
        this.restartClock();
      } else if (action === "tick") {
        this.playing = this.fast = false;
        this.restartClock();
        this.battle.step();
      } else if (action === "finish") {
        this.restartClock();
        this.playing = this.fast = true;
      } else if (action === "officer") {
        const officer = this.battle.armies[0].formations[0]?.officer;
        if (officer)
          this.battle.store.hurt(officer, officer.hp, this.battle.time);
      }
    }
    this.render();
  }

  private restartClock(resetSpeed = false): void {
    this.clock.reset(resetSpeed);
    // A frame interval that straddles pause/resume or a speed switch is not playable time.
    this.last = undefined;
  }

  private readonly frame = (stamp: number) => {
    const elapsed = this.last === undefined ? 0 : (stamp - this.last) / 1000;
    this.last = stamp;
    if (this.playing) {
      if (this.fast) {
        for (let i = 0; i < 40 && !this.battle.result; i++) this.battle.step();
      } else {
        this.clock.advance(elapsed, () => {
          this.battle.step();
          if (this.battle.result) return false;
        });
      }
      if (this.battle.result) this.playing = this.fast = false;
    }
    this.renderer.draw(this.battle.view);
    if (
      (this.battle.result && this.hudTime !== this.battle.time) ||
      Math.abs(this.battle.time - this.hudTime) >= 0.2
    )
      this.updateStatus();
    requestAnimationFrame(this.frame);
  };

  private render(): void {
    this.renderer.draw(this.battle.view);
    this.updateStatus();
  }

  private updateStatus(): void {
    const { battle } = this,
      end = battle.result,
      powers = battle.powers;
    this.hudTime = battle.time;
    const sides = battle.armies.map((army) => {
      const officers = army.formations.filter((f) => f.officer.hp > 0).length;
      return `${army.side === 0 ? "我方" : "敵方"}：${army.formations.length} 方陣，${battle.store.alive[army.side] - officers} 士兵＋${officers} 士官，戰力 ${powers[army.side].toFixed(2)}`;
    });
    const verdict = end
      ? `｜${end.reason === "timeLimit" ? "達時限" : "一方陣亡"}：${end.resolution === "unresolved" ? "平手規則未定" : end.resolution === "draw" ? "平手" : end.winnerArmyId === battle.armies[0].id ? "我方勝利" : "敵方勝利"}`
      : "";
    this.root.querySelector(ui.status)!.textContent =
      `${(end?.seconds ?? Math.min(rules.battleSeconds, battle.time)).toFixed(1)} / ${rules.battleSeconds} 秒${verdict}｜${sides.join("｜")}｜單兵暫用戰力：1｜繪製 ${this.renderer.drawnSoldiers} 人`;
    this.root.querySelector(ui.play)!.textContent = this.playing
      ? "暫停"
      : "開始";
    const speed = this.root.querySelector<HTMLButtonElement>(ui.speed)!;
    speed.textContent = `${this.clock.speed}×`;
    speed.setAttribute("aria-label", `戰鬥倍速：${speed.textContent}`);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(
      ui.buttons,
    ))
      button.disabled =
        button.dataset.action !== "load" &&
        (!!end ||
          (button.dataset.action === "officer" &&
            !(battle.armies[0].formations[0]?.officer.hp > 0)));
  }
}
