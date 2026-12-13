import imageManifest from "@/generated/image-manifest.json";

export type ImageVariantName = "thumb" | "medium" | "large";
export type ImageVariant = ImageVariantName | "auto";

type VariantWidths = Partial<Record<ImageVariantName, number>>;

interface ManifestEntry extends VariantWidths {
  /** 元画像の実寸（EXIF 回転適用後）。`<img>` の width/height に使う。 */
  width?: number;
  height?: number;
}

const entriesByPath: Record<string, ManifestEntry> = imageManifest;

const normalizedEntries = new Map(
  Object.entries(entriesByPath).map(([key, entry]) => [
    key.toLowerCase(),
    entry,
  ]),
);

const VARIANT_ORDER: ImageVariantName[] = ["thumb", "medium", "large"];

// 最適化済み画像の公開先（Cloudflare R2 + Worker など）。
// 未設定なら従来どおり public/images/optimized から配信する（ローカル開発用）。
const IMAGE_BASE_URL = (process.env.NEXT_PUBLIC_IMAGE_BASE_URL ?? "").replace(
  /\/+$/,
  "",
);
const OPTIMIZED_PREFIX = `${IMAGE_BASE_URL}/images/optimized`;

// ブログ本文（max-w-2xl = 672px / px-6 = 24px）に合わせた表示幅
export const RESPONSIVE_IMAGE_SIZES =
  "(min-width: 672px) 624px, calc(100vw - 48px)";

const LOCAL_IMAGE_PATTERN =
  /^\/images\/(?:(.+)\/)?([^/]+)\.(jpg|jpeg|png|webp)$/i;

export interface ResolvedImageSource {
  defaultSrc: string;
  srcSet?: string;
}

/**
 * `/images/...` のパスから最適化済み WebP の src / srcset を解決する。
 *
 * srcset の幅記述子には、`scripts/optimize-images.mjs` が記録した実寸を使う。
 * 元画像が小さいと `withoutEnlargement` により large でも 1280px 未満になるため、
 * 固定の 480w / 800w / 1280w を書くと高 DPR 端末で画像が小さく表示されてしまう。
 */
export function resolveOptimizedImage(
  src: string,
  variant: ImageVariant = "auto",
): ResolvedImageSource {
  // 外部URL・data URL などはそのまま返す
  if (/^(?:https?:|data:|blob:)/i.test(src)) {
    return { defaultSrc: src };
  }

  // 既に optimized 配下のパスが直接指定されている場合はベースURLだけ付与する
  if (src.startsWith("/images/optimized/")) {
    return { defaultSrc: `${IMAGE_BASE_URL}${src}` };
  }

  const match = src.match(LOCAL_IMAGE_PATTERN);
  if (!match) {
    return { defaultSrc: src };
  }

  const subDir = match[1] || "";
  const baseName = match[2];
  const prefix = subDir
    ? `${OPTIMIZED_PREFIX}/${subDir}`
    : OPTIMIZED_PREFIX;
  const srcFor = (name: ImageVariantName) => `${prefix}/${baseName}-${name}.webp`;

  if (variant !== "auto") {
    return { defaultSrc: srcFor(variant) };
  }

  const widths = normalizedEntries.get(
    src.slice("/images/".length).toLowerCase(),
  );

  if (!widths) {
    // 実寸が不明な場合は幅記述子を偽らず、medium を単体で使う
    return { defaultSrc: srcFor("medium") };
  }

  // 元画像が小さいと同じ幅のバリアントが複数できるため 1 つにまとめる
  const byWidth = new Map<number, string>();
  for (const name of VARIANT_ORDER) {
    const width = widths[name];
    if (typeof width === "number" && width > 0) {
      byWidth.set(width, srcFor(name));
    }
  }

  const candidates = [...byWidth.entries()].sort(([a], [b]) => a - b);
  const defaultName: ImageVariantName = widths.medium
    ? "medium"
    : widths.large
      ? "large"
      : "thumb";

  return {
    defaultSrc: srcFor(defaultName),
    srcSet: candidates.length
      ? candidates.map(([width, url]) => `${url} ${width}w`).join(", ")
      : undefined,
  };
}

/**
 * 最適化済み画像の URL を large バリアントへ置き換える。
 *
 * ブログ本文のクリックで拡大表示する際、`srcset` が選んだ thumb / medium を
 * 高解像度の large に昇格させる。large 以外や最適化前の URL はそのまま返す。
 * バリアント名の定義は `scripts/optimize-images.mjs` の SIZES と揃えること。
 */
export function resolveLargeVariant(src: string): string {
  return src
    .replace(/-thumb\.webp(\?.*)?$/i, "-large.webp$1")
    .replace(/-medium\.webp(\?.*)?$/i, "-large.webp$1");
}

export interface ImageIntrinsicSize {
  width: number;
  height: number;
}

/**
 * `/images/...` の元画像実寸を manifest から取得する。
 *
 * `<img>` の width / height 属性に指定してアスペクト比を先に予約し、
 * lazy 読み込み時のレイアウトシフト（目次ジャンプの位置ズレ）を防ぐ。
 * manifest に無い画像（外部 URL など）は `undefined` を返す。
 */
export function getImageIntrinsicSize(
  src: string,
): ImageIntrinsicSize | undefined {
  // 外部URL・data URL などは実寸が分からない
  if (/^(?:https?:|data:|blob:)/i.test(src)) {
    return undefined;
  }

  if (!LOCAL_IMAGE_PATTERN.test(src)) {
    return undefined;
  }

  const entry = normalizedEntries.get(
    src.slice("/images/".length).toLowerCase(),
  );
  const width = entry?.width;
  const height = entry?.height;

  if (
    typeof width === "number" &&
    width > 0 &&
    typeof height === "number" &&
    height > 0
  ) {
    return { width, height };
  }

  return undefined;
}
