export interface LodBand {
  id: 0 | 1 | 2 | 3 | 4;
  minVisible: number;
  maxVisible: number;
  label: string;
}

export const lodBands: LodBand[] = [
  { id: 0, minVisible: 0, maxVisible: 100, label: "完整角色" },
  { id: 1, minVisible: 101, maxVisible: 300, label: "簡化角色" },
  { id: 2, minVisible: 301, maxVisible: 800, label: "微型角色" },
  { id: 3, minVisible: 801, maxVisible: 2000, label: "極簡人形" },
  { id: 4, minVisible: 2001, maxVisible: Number.MAX_SAFE_INTEGER, label: "像素輪廓" }
];
