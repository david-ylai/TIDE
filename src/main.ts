// Legacy modes keep their original rules and save namespaces.
const mode = new URLSearchParams(location.search);
const version = mode.get("version");
const mobilePlaytest = import.meta.env.VITE_V4_PLAYTEST === "1";
if (mobilePlaytest || version === "4") {
  const [{ mountSandbox }, { BattleRenderer }, { drawFrontlineOverlay }] = await Promise.all([
    import("./idlearmy/main"),
    import("./expedition/rendering/renderer"),
    import("./idlearmy/sandbox/frontline-overlay"),
  ]);
  mountSandbox(document.querySelector<HTMLElement>("#app")!, (canvas) => {
    const renderer = new BattleRenderer(canvas);
    return {
      draw: (view, overlay, attackTickSeconds) => renderer.render(view, false, undefined, { shake: false, attackTickSeconds },
        overlay && ((ctx, pass) => drawFrontlineOverlay(ctx, pass, view, overlay))),
      resetCamera: () => renderer.resetCamera(),
      get drawnSoldiers() {
        return renderer.audit.drawnSoldiers;
      },
    };
  }, undefined, mode.get("preset") ?? undefined, !(import.meta.env.DEV && mode.get("sandbox") === "dev"));
}
else if (version === "2") await import("./v2-entry");
else await import("./expedition/main");
