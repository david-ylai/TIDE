import { expeditionBalance as B } from "../data/balance";
import { terrains } from "../data/terrains";
import { terrainVisuals, type SceneryProp } from "../data/terrain-visuals";
import type { Point, TerrainKind } from "../model";

export interface TerrainPaintRect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  alpha: number;
  layer: "ground" | "trail" | "detail" | "zone" | "obstacle";
}
export interface TerrainScene {
  rects: TerrainPaintRect[];
  props: SceneryProp[];
}

export function isSceneryLocationClear(
  kind: TerrainKind,
  point: Point,
): boolean {
  const padding = 20;
  if (
    terrains[kind].obstacles.some(
      (o) =>
        point.x > o.x - padding &&
        point.x < o.x + o.width + padding &&
        point.y > o.y - padding &&
        point.y < o.y + o.height + padding,
    )
  )
    return false;
  return !terrainVisuals[kind].paths.some((path) =>
    path.points.slice(1).some((to, i) => {
      const from = path.points[i],
        dx = to.x - from.x,
        dy = to.y - from.y;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((point.x - from.x) * dx + (point.y - from.y) * dy) /
            Math.max(1, dx * dx + dy * dy),
        ),
      );
      return (
        Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy) <=
        path.width / 2 + padding
      );
    }),
  );
}

/** A deterministic, render-only plan; no battle RNG or mutable terrain definitions. */
export function createTerrainScene(kind: TerrainKind): TerrainScene {
  const art = terrainVisuals[kind],
    p = art.palette,
    definition = terrains[kind];
  const rects: TerrainPaintRect[] = [];
  const props = art.props.map((prop) => ({ ...prop }));
  let seed = art.seed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    layer: TerrainPaintRect["layer"] = "detail",
    alpha = 1,
  ) => {
    const left = Math.max(0, Math.round(x / 2) * 2),
      top = Math.max(0, Math.round(y / 2) * 2);
    const right = Math.min(B.width, Math.round((x + width) / 2) * 2),
      bottom = Math.min(B.height, Math.round((y + height) / 2) * 2);
    if (right > left && bottom > top)
      rects.push({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
        color,
        layer,
        alpha,
      });
  };
  rect(0, 0, B.width, B.height, p.ground[1], "ground");
  // Broad stepped landforms replace the old checkerboard, with sparse tiny grass on top.
  for (let i = 0; i < 88; i++) {
    const x = random() * B.width,
      y = random() * B.height;
    const w = 64 + random() * 150,
      h = 28 + random() * 90;
    const color = p.ground[i % 3 === 0 ? 0 : 2];
    rect(x + 14, y, w - 28, h, color, "ground", 0.48);
    rect(x, y + 12, w, h - 24, color, "ground", 0.48);
  }
  for (const path of art.paths) {
    for (let segment = 1; segment < path.points.length; segment++) {
      const from = path.points[segment - 1],
        to = path.points[segment];
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 8),
      );
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          x = from.x + (to.x - from.x) * t,
          y = from.y + (to.y - from.y) * t;
        rect(
          x - path.width / 2 - 8,
          y - 4,
          path.width + 16,
          8,
          p.soil[0],
          "trail",
          path.alpha * 0.35,
        );
        rect(
          x - path.width / 2,
          y - 4,
          path.width,
          8,
          p.soil[1],
          "trail",
          path.alpha,
        );
        if (i % 3 === 0)
          rect(
            x + (random() - 0.5) * (path.width - 16),
            y - 2,
            6 + random() * 6,
            2,
            p.soil[2],
            "trail",
            path.alpha * 0.45,
          );
      }
    }
  }
  for (let i = 0; i < 780; i++) {
    const x = random() * B.width,
      y = random() * B.height;
    rect(x, y, 6, 2, p.ground[0], "detail", 0.6);
    rect(x + 2, y - 4, 2, 4, p.ground[3], "detail", 0.55);
    if (i % 11 === 0) {
      for (let f = 0; f < 4; f++) {
        const dx = random() * 24 - 12,
          dy = random() * 16 - 8;
        rect(x + dx, y + dy, 4, 2, p.flowers[i % 2], "detail", 0.7);
        rect(x + dx + 2, y + dy + 2, 2, 4, p.foliage[1], "detail", 0.65);
      }
    }
    if (i % 31 === 0 && isSceneryLocationClear(kind, { x, y }))
      props.push({ kind: "bush", x, y, scale: 0.65, alpha: 0.55 });
  }
  if (kind === "plains") {
    for (const bed of [
      { x: 106, y: 350 },
      { x: 748, y: 810 },
    ]) {
      rect(bed.x, bed.y, 96, 62, p.ground[0], "detail", 0.4);
      for (let row = 0; row < 5; row++) {
        rect(bed.x + 6, bed.y + row * 12 + 4, 84, 4, p.soil[1], "detail", 0.45);
        for (let i = 0; i < 9; i++)
          rect(
            bed.x + 8 + i * 9,
            bed.y + row * 12,
            4,
            8,
            p.ground[3],
            "detail",
            0.75,
          );
      }
    }
  }
  for (const z of definition.zones) {
    if (kind === "swamp") {
      rect(z.x, z.y, z.width, z.height, p.soil[0], "zone");
      rect(
        z.x + 4,
        z.y + 4,
        z.width - 8,
        z.height - 8,
        p.water[0],
        "zone",
        0.55,
      );
      for (let i = 0; i < 80; i++) {
        const x = z.x + 14 + random() * (z.width - 92),
          y = z.y + 14 + random() * (z.height - 52);
        rect(x + 10, y, 44, 28, p.water[0], "zone", 0.85);
        rect(x, y + 8, 64, 12, p.water[1], "zone", 0.7);
        rect(x + 16, y + 6, 28, 2, p.water[2], "zone", 0.75);
        rect(x + 6, y + 20, 14, 2, p.water[2], "zone", 0.55);
        if (i % 4 === 0)
          props.push({ kind: "reeds", x: x + 4, y: y + 28, alpha: 0.75 });
      }
      for (let x = z.x + 20; x < z.x + z.width - 20; x += 46) {
        props.push(
          {
            kind: "reeds",
            x: x + random() * 20 - 10,
            y: z.y + 12 + random() * 16,
            scale: 0.65 + random() * 0.25,
          },
          {
            kind: "reeds",
            x: x + random() * 20,
            y: z.y + z.height - 8 - random() * 16,
            scale: 0.65 + random() * 0.25,
          },
        );
      }
    } else if (kind === "forest") {
      rect(z.x, z.y, z.width, z.height, p.foliage[0], "zone", 0.23);
      for (let i = 0; i < 42; i++) {
        const x = z.x + 28 + random() * (z.width - 56),
          y = z.y + 42 + random() * (z.height - 68);
        props.push({
          kind: i % 7 === 0 ? "stump" : "tree",
          x,
          y,
          scale: 0.55 + random() * 0.45,
          alpha: 0.28 + random() * 0.2,
        });
        rect(x + 8, y + 8, 12, 2, p.soil[2], "zone", 0.45);
      }
    } else if (kind === "highland") {
      rect(z.x, z.y, z.width, z.height, p.stone[0], "zone");
      rect(z.x + 2, z.y + 2, z.width - 4, z.height - 20, p.stone[1], "zone");
      rect(
        z.x + 8,
        z.y + 8,
        z.width - 16,
        z.height - 38,
        p.ground[2],
        "zone",
        0.85,
      );
      rect(z.x + 2, z.y + z.height - 22, z.width - 4, 4, p.stone[2], "zone");
      for (let x = z.x + 10; x < z.x + z.width - 8; x += 26) {
        rect(x, z.y + z.height - 14, 4, 12, p.stone[1], "zone");
        rect(x + 6, z.y + z.height - 10, 10, 2, p.stone[2], "zone", 0.6);
      }
      // Painted stairs remain traversable; the raised area is exactly the existing zone.
      for (let row = 0; row < 4; row++) {
        rect(
          z.x + z.width / 2 - 22,
          z.y + z.height - 22 + row * 5,
          44,
          4,
          row % 2 ? p.stone[1] : p.stone[2],
          "zone",
        );
      }
      for (let i = 0; i < 28; i++)
        rect(
          z.x + 18 + random() * (z.width - 40),
          z.y + 14 + random() * (z.height - 58),
          12,
          2,
          p.stone[2],
          "zone",
          0.45,
        );
    }
  }
  for (const o of definition.obstacles) {
    rect(o.x, o.y, o.width, o.height, p.water[0], "obstacle");
    rect(o.x, o.y, o.width, 10, p.stone[2], "obstacle");
    rect(o.x, o.y + o.height - 12, o.width, 12, p.stone[1], "obstacle");
    for (let row = 0; row < 5; row++) {
      const y = o.y + 20 + row * 24;
      for (let x = o.x + 12 + (row % 2) * 20; x < o.x + o.width - 38; x += 64) {
        rect(x, y, 32, 4, p.water[1], "obstacle");
        rect(x + 10, y + 8, 18, 2, p.water[2], "obstacle", 0.7);
      }
    }
  }
  if (kind === "bridge") {
    // Derive both banks and the open crossing from the physical obstacle configuration.
    const [left, right] = [...definition.obstacles].sort((a, b) => a.x - b.x);
    const x = left.x + left.width,
      w = right.x - x,
      y = left.y,
      h = left.height;
    rect(x, y, w, h, p.stone[0], "detail");
    rect(x + 8, y, w - 16, h, p.stone[1], "detail");
    for (let row = 0; row < 8; row++) {
      const rowY = y + 4 + row * 18;
      for (let column = 0; column < 4; column++) {
        const columnX = x + 12 + (column * (w - 24)) / 4;
        rect(
          columnX,
          rowY,
          (w - 24) / 4 - 4,
          12,
          row % 2 ? p.stone[2] : p.soil[2],
          "detail",
          0.72,
        );
      }
    }
    for (const edge of [x, x + w - 6]) {
      rect(edge, y, 6, h, p.stone[2], "detail");
      for (let row = 0; row < 4; row++)
        rect(edge, y + row * 44, 6, 14, p.stone[0], "detail");
    }
  }
  return { rects, props: props.sort((a, b) => a.y - b.y) };
}
