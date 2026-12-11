// Legacy modes keep their original rules and save namespaces.
const mode = new URLSearchParams(location.search);
const version = mode.get("version");
if (version === "2") await import("./v2-entry");
else if (version === "4") {
  const [{ mountSandbox }, { BattleRenderer }] = await Promise.all([
    import("./idlearmy/main"),
    import("./expedition/rendering/renderer"),
  ]);
  mountSandbox(document.querySelector<HTMLElement>("#app")!, (canvas) => {
    const renderer = new BattleRenderer(canvas);
    return {
      draw: (view) => renderer.render(view, false, undefined, { shake: false }),
      resetCamera: () => renderer.resetCamera(),
      get drawnSoldiers() {
        return renderer.audit.drawnSoldiers;
      },
    };
  }, undefined, mode.get("preset") ?? undefined);
}
else await import("./expedition/main");
