export function normalFormationGeometry(count: number, radius: number) {
  const columns = Math.ceil(Math.sqrt(count));
  const pitch = radius * 2 + 2;
  return { columns, pitch, width: (columns - 1) * pitch + radius * 2 };
}
