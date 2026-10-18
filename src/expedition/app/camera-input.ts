/** Delegated canvas gestures survive view rebuilds; controller actions own the response. */
export class CameraInput {
  private drag?: { id: number; x: number; y: number };
  constructor(
    private readonly root: HTMLElement,
    private readonly active: () => boolean,
    private readonly action: (name: string, data: DOMStringMap) => void,
  ) {
    root.addEventListener("wheel", this.wheel, { passive: false });
    root.addEventListener("pointerdown", this.down);
    root.addEventListener("pointermove", this.move);
    root.addEventListener("pointerup", this.up);
    root.addEventListener("pointercancel", this.up);
  }
  private canvas(event: Event): boolean {
    return (
      this.active() &&
      event.target instanceof Element &&
      event.target.matches("[data-battle-canvas]")
    );
  }
  private wheel = (event: WheelEvent) => {
    if (!this.canvas(event)) return;
    event.preventDefault();
    this.action(event.deltaY < 0 ? "camera-in" : "camera-out", {});
  };
  private down = (event: PointerEvent) => {
    if (!this.canvas(event) || event.button !== 0) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.root.setPointerCapture(event.pointerId);
  };
  private move = (event: PointerEvent) => {
    if (!this.drag || this.drag.id !== event.pointerId) return;
    this.action("camera-pan", {
      dx: String(event.clientX - this.drag.x),
      dy: String(event.clientY - this.drag.y),
    });
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
  };
  private up = (event: PointerEvent) => {
    if (this.drag?.id !== event.pointerId) return;
    this.drag = undefined;
    if (this.root.hasPointerCapture(event.pointerId))
      this.root.releasePointerCapture(event.pointerId);
  };
  dispose(): void {
    this.root.removeEventListener("wheel", this.wheel);
    this.root.removeEventListener("pointerdown", this.down);
    this.root.removeEventListener("pointermove", this.move);
    this.root.removeEventListener("pointerup", this.up);
    this.root.removeEventListener("pointercancel", this.up);
  }
}
