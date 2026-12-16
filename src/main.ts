// Legacy modes keep their original rules and save namespaces.
const mode = new URLSearchParams(location.search);
const version = mode.get("version");
const mobilePlaytest = import.meta.env.VITE_V4_PLAYTEST === "1";
if (mobilePlaytest || version === "4") {
  const [{ mountSandbox }, { BattleRenderer }, { drawFrontlineOverlay }, { TrialFeedback }] = await Promise.all([
    import("./idlearmy/main"),
    import("./expedition/rendering/renderer"),
    import("./idlearmy/sandbox/frontline-overlay"),
    import("./idlearmy/sandbox/trial-feedback"),
  ]);
  mountSandbox(document.querySelector<HTMLElement>("#app")!, (canvas) => {
    const renderer = new BattleRenderer(canvas);
    const feedback = new TrialFeedback();
    let renderMs = 0;
    return {
      consumeEvents: page => feedback.consume(page),
      drawFigure: (ctx,u,time) => renderer.cache.draw(ctx,u,time,0,undefined,0.05),
      draw: (view, overlay, attackTickSeconds) => {
        const start = performance.now();
        renderer.render(view, false, undefined, { shake: false, attackTickSeconds },
        overlay && ((ctx, pass) => {
          drawFrontlineOverlay(ctx, pass, view, overlay);
          if (pass === "units") feedback.draw(ctx,view,overlay.feedback === true);
        }));
        renderMs = performance.now()-start;
      },
      get renderMs() { return renderMs; },
      resetCamera: () => renderer.resetCamera(),
      zoomCamera: factor => renderer.zoomCamera(factor),
      panCamera: (dx,dy) => renderer.panCamera(dx,dy),
      get drawnSoldiers() {
        return renderer.audit.drawnSoldiers;
      },
    };
  }, undefined, mode.get("preset") ?? undefined, !(import.meta.env.DEV && mode.get("sandbox") === "dev"),
  (await import("./army-icons")).armyIcon);
}
else if (version === "2") await import("./v2-entry");
else await import("./expedition/main");
