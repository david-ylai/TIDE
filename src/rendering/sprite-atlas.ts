import type { Side } from "../app/game-types";
import type { SpriteAssetDefinition, UnitLod, UnitVisualDefinition } from "./unit-visual-definition";
import { UNIT_LOD_LEVELS } from "./unit-visual-definition";

type AtlasStatus = "idle" | "loading" | "ready" | "failed";
type ImageFactory = () => HTMLImageElement;
type ErrorReporter = (message: string, details: unknown) => void;

interface AtlasEntry {
  asset: SpriteAssetDefinition;
  image: HTMLImageElement | null;
  loaded: LoadedSprite | null;
  status: AtlasStatus;
}

export interface LoadedSprite {
  asset: SpriteAssetDefinition;
  image: CanvasImageSource;
}

export interface SpriteAtlasLoadReport {
  total: number;
  loaded: number;
  failed: number;
}

export class SpriteAtlas {
  private readonly entries = new Map<string, AtlasEntry>();
  private loadPromise: Promise<SpriteAtlasLoadReport> | null = null;

  constructor(
    definitions: readonly UnitVisualDefinition[],
    private readonly imageFactory: ImageFactory = createBrowserImage,
    private readonly reportError: ErrorReporter = defaultErrorReporter
  ) {
    for (const visual of definitions) {
      for (const lod of UNIT_LOD_LEVELS) {
        this.register(visual.troopTypeId, lod, "player", visual.lods[lod].sprite.player);
        this.register(visual.troopTypeId, lod, "enemy", visual.lods[lod].sprite.enemy);
      }
    }
  }

  loadAll(): Promise<SpriteAtlasLoadReport> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = Promise.all(Array.from(this.entries.values(), entry => this.loadEntry(entry))).then(() => this.report());
    return this.loadPromise;
  }

  getSprite(troopTypeId: string, lod: UnitLod, side: Side): LoadedSprite | null {
    const entry = this.entries.get(key(troopTypeId, lod, side));
    if (!entry || entry.status !== "ready") return null;
    return entry.loaded;
  }

  report(): SpriteAtlasLoadReport {
    let loaded = 0;
    let failed = 0;
    for (const entry of this.entries.values()) {
      if (entry.status === "ready") loaded += 1;
      if (entry.status === "failed") failed += 1;
    }
    return { total: this.entries.size, loaded, failed };
  }

  private register(troopTypeId: string, lod: UnitLod, side: Side, asset: SpriteAssetDefinition | null): void {
    if (!asset) return;
    this.entries.set(key(troopTypeId, lod, side), { asset, image: null, loaded: null, status: "idle" });
  }

  private loadEntry(entry: AtlasEntry): Promise<void> {
    if (entry.status === "ready" || entry.status === "failed") return Promise.resolve();
    entry.status = "loading";
    return new Promise(resolve => {
      let image: HTMLImageElement;
      try {
        image = this.imageFactory();
      } catch (error) {
        this.fail(entry, error);
        resolve();
        return;
      }
      entry.image = image;
      image.decoding = "async";
      image.onload = () => {
        if (image.naturalWidth < entry.asset.frameWidth || image.naturalHeight < entry.asset.frameHeight ||
          Object.values(entry.asset.animations).some(a => a.frameCount < 1 || a.fps <= 0 || a.row < 0 || a.startFrame < 0 ||
            (a.startFrame + a.frameCount) * entry.asset.frameWidth > image.naturalWidth || (a.row + 1) * entry.asset.frameHeight > image.naturalHeight)) {
          this.fail(entry, new Error(`素材尺寸 ${image.naturalWidth}x${image.naturalHeight} 小於影格 ${entry.asset.frameWidth}x${entry.asset.frameHeight}`));
        } else {
          entry.status = "ready";
          entry.loaded = { asset: entry.asset, image };
        }
        resolve();
      };
      image.onerror = error => {
        this.fail(entry, error);
        resolve();
      };
      try { image.src = entry.asset.src; }
      catch (error) { this.fail(entry, error); resolve(); }
    });
  }

  private fail(entry: AtlasEntry, error: unknown): void {
    entry.status = "failed";
    entry.image = null;
    entry.loaded = null;
    try { this.reportError(`角色素材載入失敗，已改用程式化圖形：${entry.asset.src}`, error); }
    catch { /* Diagnostics must not prevent the procedural fallback. */ }
  }
}

function key(troopTypeId: string, lod: UnitLod, side: Side): string {
  return `${troopTypeId}:${lod}:${side}`;
}

function createBrowserImage(): HTMLImageElement {
  if (typeof Image === "undefined") throw new Error("目前環境不支援 Image API。");
  return new Image();
}

function defaultErrorReporter(message: string, details: unknown): void {
  console.warn(`[SPRITE_LOAD_FAILED] ${message}`, details);
}
