/** DOM geometry and backing resolution are separate, just like the browser canvas. */
export function simulatedCanvas(context: unknown, width = 960, height = 1120) {
  return {
    width: 0,
    height: 0,
    dataset: {},
    getContext: () => context,
    getBoundingClientRect: () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width,
      height,
      right: width,
      bottom: height,
    }),
  };
}
