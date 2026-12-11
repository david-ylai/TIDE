// Legacy modes keep their original rules and save namespaces.
const mode = new URLSearchParams(location.search);
const version = mode.get("version");
if (version === "2") await import("./v2-entry");
else if (version === "4") {
  const [{ mountSandbox }, { BattleRenderer }, { drawFrontlineOverlay }] = await Promise.all([
    import("./idlearmy/main"),
    import("./expedition/rendering/renderer"),
    import("./idlearmy/sandbox/frontline-overlay"),
  ]);
  mountSandbox(document.querySelector<HTMLElement>("#app")!, (canvas) => {
    const renderer = new BattleRenderer(canvas);
    return {
      draw: (view, overlay) => renderer.render(view, false, undefined, { shake: false },
        overlay && ((ctx, pass) => drawFrontlineOverlay(ctx, pass, view, overlay))),
      resetCamera: () => renderer.resetCamera(),
      get drawnSoldiers() {
        return renderer.audit.drawnSoldiers;
      },
    };
  }, undefined, mode.get("preset") ?? undefined);
}
else await import("./expedition/main");
