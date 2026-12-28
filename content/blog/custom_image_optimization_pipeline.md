---
title: "Image Optimization with Sharp"
date: "2026-11-05"
tags: ["Dev"]
---

This site uses Next.js with Static Site Generation (SSG). Article images and the homepage gallery both live directly in the repository.  
Initially, I relied on `next/image`, but Vercel's free tier limits image optimization requests. I didn't want to worry about hitting a quota while maintaining my portfolio, so I replaced it with a custom pipeline built with Sharp.

## Why Drop next/image

`next/image` transforms images on-demand on Vercel's edge and serves them via CDN. While convenient, every transformation counts toward the monthly free quota.

For this site, the image workflow had several specific characteristics:

- All images are local repository files; no external images are fetched.
- Both articles and the gallery are fully determined at build time via SSG.
- Display sizes don't vary much—basically just the content width and thumbnails.

In other words, on-demand conversion on every request is unnecessary. Generating WebP variants once at build time and serving them as static files is enough. I set `images.unoptimized: true` in `next.config.ts` and stopped using `next/image` runtime transformations.

> [!NOTE]
> Maintaining my own pipeline means I'm on the hook for adding new image sizes or AVIF support later. Still, I wanted static delivery without worrying about request quotas.

## Design

Each source image is converted into three WebP variants:

| Variant  | Width  | Quality | Primary Use Case                       |
| -------- | ------ | ------: | -------------------------------------- |
| `thumb`  | 480px  |      80 | Thumbnails in lists, small images      |
| `medium` | 800px  |      82 | Article body (max 624px display width) |
| `large`  | 1280px |      85 | High-DPR devices, full-screen display  |

The pipeline follows four rules:

- Never upscale beyond the original dimensions (`withoutEnlargement: true`)
- WebP-only output
- Store generated files in `public/images/optimized/`, mirroring the original directory structure
- Reference original image paths in content; the rendering side resolves the optimized URLs automatically

For `thumb`, the quality is dialed back slightly, while `large` gets a higher quality setting to avoid compression artifacts when viewed enlarged. I set `effort` to 4 (Sharp accepts 0 to 6), which gives decent compression without slowing down builds.

```javascript
const SIZES = [
  { name: "thumb", width: 480, quality: 80 },
  { name: "medium", width: 800, quality: 82 },
  { name: "large", width: 1280, quality: 85 },
];
```

## Pipeline Overview

The optimization script runs on `npm run dev` startup and during the `prebuild` hook right before `npm run build`.

```mermaid
flowchart TD
    A["npm run dev / npm run build"] --> B["optimizeImages()"]
    B --> C["Sync blog image folders"]
    C --> D["Delete obsolete WebPs"]
    D --> E["Recursively scan public/images"]
    E --> F{"All 3 sizes exist and<br/>newer than source?"}
    F -- "Yes" --> G["Get actual dimensions only"]
    F -- "No" --> H["Generate 3 sizes with Sharp"]
    H --> I["public/images/optimized/**"]
    G --> J["image-manifest.json"]
    I --> J
    J --> K["rehype plugin / Image component"]
    K --> L["Output src / srcset"]
```

Both the generated assets and the manifest file are committed to git. Although the script still runs during Vercel builds, existing images are normally detected and skipped, so incremental builds usually add little time. Because the check relies on file modification times (which Git does not preserve), a fresh checkout can occasionally re-encode everything; content-based caching would make this fully deterministic in the future.

## Implementation Highlights

### Incremental Builds

Transforming every image on every run would make `npm run dev` noticeably slower as the image count grows. To prevent this, the script checks if all three sizes exist and are newer than the original file before deciding whether to skip:

```javascript
let needOptimization = false;
for (const size of SIZES) {
  const outputFilePath = path.join(
    targetOutputDir,
    `${baseName}-${size.name}.webp`,
  );
  if (!fs.existsSync(outputFilePath)) {
    needOptimization = true;
    break;
  }
  const outputStat = fs.statSync(outputFilePath);
  if (outputStat.mtimeMs < originalStat.mtimeMs) {
    needOptimization = true;
    break;
  }
}
```

Even when conversion is skipped, the script still reads the original image dimensions to build the manifest.

### Asset Cleanup

When you replace or delete an image, stale WebP files can linger under `optimized/`. If left unchecked, this bloats repository size with dead assets.

The cleanup phase recursively scans `optimized/`, reconstructs the original path from filenames like `foo-medium.webp`, and verifies whether a matching source image (`jpg / jpeg / png / webp`) still exists. If missing, it deletes the generated files along with any empty directories.

```javascript
const match = entry.name.match(/^(.+)-(thumb|medium|large)\.webp$/i);
if (match) {
  const originalExists = EXTENSIONS.some((ext) =>
    fs.existsSync(path.join(originalDir, `${match[1]}${ext}`)),
  );

  if (!originalExists) {
    fs.unlinkSync(fullPath);
  }
}
```

### Folder Sync

Blog images are placed under `public/images/blog/<slug>/`. Manually creating a directory each time you write a new post is easy to forget, so the script scans `content/blog/<slug>.md` and automatically creates corresponding image folders. If a post is removed, its folder and cached WebPs are cleaned up automatically.

```javascript
for (const slug of activeSlugs) {
  const targetDir = path.join(BLOG_IMAGES_DIR, slug);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
}
```

Note that the `common/` directory is explicitly excluded from deletion so shared assets can be reused across multiple posts.

### Dev Watcher

Manually re-running the script whenever adding an image during local development is tedious. Instead, `fs.watch` monitors `public/images/` and triggers re-optimization with a 300ms debounce:

```javascript
fs.watch(BASE_IMAGE_DIR, { recursive: true }, (eventType, filename) => {
  if (filename && filename.startsWith("optimized")) {
    return;
  }

  clearTimeout(optimizeTimeout);
  optimizeTimeout = setTimeout(() => {
    optimizeImages();
  }, 300);
});
```

You have to ignore events inside `optimized/`, or newly created WebP files will trigger watch events in an infinite loop.

## The srcset Width Trap

This was where I spent the most time debugging.

Initially, I hardcoded width descriptors in `srcset` as `480w / 800w / 1280w`. However, because `withoutEnlargement: true` is enabled, an image with an original width of only 700px produces both `medium` and `large` files at 700px. Claiming that this file is `1280w` introduces a discrepancy between the descriptor and the actual file dimensions.

On high-DPR screens (like smartphones), the browser selects the optimal candidate by computing `displayed width × DPR`. If you tell the browser an image is 1280px wide when it is actually only 700px, the browser assumes it has enough resolution and selects it. As a result, higher-density displays stretch a lower-resolution file, making images look blurry.

To solve this, I recorded the actual generated dimensions in a JSON manifest and used those exact values for the `srcset` descriptors:

```json
{
  "blog/building_my_personal_website/gallery.png": {
    "thumb": 480,
    "medium": 772,
    "large": 772
  }
}
```

This manifest is generated automatically by `scripts/optimize-images.mjs` during the build, requiring no manual editing.

The image component also deduplicates variants that ended up with identical widths before generating `srcset`. In the scenario above, declaring both `medium` and `large` as `700w` serves no purpose.

```typescript
const byWidth = new Map<number, string>();
for (const name of VARIANT_ORDER) {
  const width = widths[name];
  if (typeof width === "number" && width > 0) {
    byWidth.set(width, srcFor(name));
  }
}

const candidates = [...byWidth.entries()].sort(([a], [b]) => a - b);
```

For images not listed in the manifest, the component falls back to using just `medium` without misrepresenting widths.

## Path Rewriting

In Markdown, authors simply write standard paths pointing to the source image:

```markdown
![Gallery Albums](/images/blog/building_my_personal_website/gallery.png)
```

During HTML transformation, a custom rehype plugin swaps these references for optimized WebP paths under `/images/optimized/...` and attaches `srcset`.

```typescript
function rehypeOptimizeImages() {
  return (tree: HastRoot) => {
    // Traverse <img src="/images/...">
    // Attach src / srcSet / sizes / loading / decoding
  };
}
```

The `sizes` attribute matches the article content container. The body width is constrained by Tailwind CSS's `max-w-2xl` (672px) with 24px horizontal padding, making the maximum display width 624px:

```typescript
export const RESPONSIVE_IMAGE_SIZES =
  "(min-width: 672px) 624px, calc(100vw - 48px)";
```

However, images that explicitly define a `width` attribute or an inline `style="width: ..."` do not receive this `sizes` rule. Mismatches between explicit dimensions and the `sizes` directive would cause the browser to pick the wrong candidate.

When rendering images directly in JSX, I use `@/components/common/Image` instead of `next/image`. It shares the same path-resolution logic as the rehype plugin, applying `loading="lazy"` and `decoding="async"` by default unless `priority` is specified.

## Results

Comparing file sizes before and after shows that `medium` variants (used in article content) are reduced to just a small fraction of their original size:

| Source File   | Original Size | medium |   large | medium Reduction |
| ------------- | ------------: | -----: | ------: | ---------------: |
| sample(1).jpg |     1,040.6KB | 73.4KB | 225.1KB |             ~93% |
| sample(2).jpg |     4,862.2KB | 53.7KB | 151.7KB |             ~99% |

Even when source photos are several megabytes, the payload downloaded in the article stays well under a few hundred kilobytes. Because conversion happens at build time, runtime delivery is just static file hosting with no request counters to watch.

The images embedded in this article are processed through this exact pipeline. Below are two sample images; what you see rendered in the browser are the auto-generated `medium` WebP files.

<figure>
  <img src="/images/blog/custom_image_optimization_pipeline/sample(1).jpg" alt="2600×1548 sample photo" />
  <figcaption>sample(1).jpg: 2600×1548 / 1,040.6KB → medium 800px / 73.4KB (~93% reduction)</figcaption>
</figure>

<figure>
  <img src="/images/blog/custom_image_optimization_pipeline/sample(2).jpg" alt="7360×4912 sample photo" />
  <figcaption>sample(2).jpg: 7360×4912 / 4,862.2KB → medium 800px / 53.7KB (~99% reduction)</figcaption>
</figure>

`sample(2)` (a 36MP image) actually ended up smaller than `sample(1)` due to differences in original compression and image detail. The compression ratio depends on the source file's encoding as much as its resolution.

## Trade-offs & Next Steps

Building this myself has a few downsides:

- **Fixed at 3 sizes**: It can't generate arbitrary widths on the fly like `next/image`.
- **No AVIF support yet**: Sharp supports AVIF, so I may add it if the size savings are worth it.
- **Build times scale with image count**: Incremental skips help for now, though a much larger library would need a different setup.

Next, I'm thinking about adding AVIF support, content-hash filenames for cache busting, and low-quality image placeholders (LQIP).

## Conclusion

Building the pipeline myself took care of the Vercel quota issue without changing how I write Markdown. Recording actual widths in the manifest also fixed the blurry high-DPR scaling bug for smaller images.
