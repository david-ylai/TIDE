export const boardLayout = {
  defaultCell: 128,
  minCell: 96,
  maxCell: 224,
  step: 16,
} as const;

export function resizeBoardCell(current: number, direction: string): number {
  if (direction === "reset") return boardLayout.defaultCell;
  if (direction !== "in" && direction !== "out") return current;
  return Math.max(
    boardLayout.minCell,
    Math.min(
      boardLayout.maxCell,
      current + (direction === "in" ? boardLayout.step : -boardLayout.step),
    ),
  );
}
