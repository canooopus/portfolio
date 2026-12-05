import imageManifest from "@/generated/image-manifest.json";

export type ImageVariantName = "thumb" | "medium" | "large";
export type ImageVariant = ImageVariantName | "auto";

type VariantSize = { width: number; height?: number };
type VariantValue = number | VariantSize;
type VariantSizes = Partial<Record<ImageVariantName, VariantValue>>;

const sizesByPath = imageManifest as unknown as Record<string, VariantSizes>;

const normalizedSizes = new Map(
  Object.entries(sizesByPath).map(([key, sizes]) => [key.toLowerCase(), sizes]),
);

function readSize(value: VariantValue | undefined): VariantSize | undefined {
  if (typeof value === "number") {
    return value > 0 ? { width: value } : undefined;
  }
  if (value && typeof value.width === "number" && value.width > 0) {
    return {
      width: value.width,
      ...(typeof value.height === "number" && value.height > 0
        ? { height: value.height }
        : {}),
    };
  }
  return undefined;
}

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
  width?: number;
  height?: number;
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

  const sizes = normalizedSizes.get(src.slice("/images/".length).toLowerCase());

  if (variant !== "auto") {
    const selected = readSize(sizes?.[variant]);
    return {
      defaultSrc: srcFor(variant),
      ...(selected ? { width: selected.width, height: selected.height } : {}),
    };
  }

  if (!sizes) {
    // 実寸が不明な場合は幅記述子を偽らず、medium を単体で使う
    return { defaultSrc: srcFor("medium") };
  }

  // 元画像が小さいと同じ幅のバリアントが複数できるため 1 つにまとめる
  const byWidth = new Map<number, { url: string; height?: number }>();
  for (const name of VARIANT_ORDER) {
    const size = readSize(sizes[name]);
    if (size) {
      byWidth.set(size.width, {
        url: srcFor(name),
        height: size.height,
      });
    }
  }

  const candidates = [...byWidth.entries()].sort(([a], [b]) => a - b);
  const defaultName: ImageVariantName = readSize(sizes.medium)
    ? "medium"
    : readSize(sizes.large)
      ? "large"
      : "thumb";
  const defaultSize = readSize(sizes[defaultName]);

  return {
    defaultSrc: srcFor(defaultName),
    srcSet: candidates.length
      ? candidates.map(([width, item]) => `${item.url} ${width}w`).join(", ")
      : undefined,
    ...(defaultSize
      ? { width: defaultSize.width, height: defaultSize.height }
      : {}),
  };
}
