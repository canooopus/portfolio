<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project guide

Next.js 16 App Router portfolio + Markdown blog (SSG, deployed on Vercel).

## Commands

- `npm run dev` — custom wrapper (`scripts/dev.mjs`): optimizes images, syncs blog image folders, starts watchers, then runs `next dev`. Use this; plain `next dev` skips the image pipeline.
- `npm run build` — plain `next build`. Images are **not** optimized or published during the Vercel build; do that locally with `images:publish`.
- `npm run images:publish` — optimize, then upload `public/images/optimized/**` to R2 (`--prune` removes stale remote files, `--with-originals` backs up originals under `originals/`, `--dry-run` lists targets).
- `npm run images:pull` — restore originals from R2 `originals/**` into `public/images/**` (use on a fresh clone or another machine; only works if `images:publish --with-originals` was used).
- `npm run images:deploy` — deploy `worker/` (R2 image proxy) to Cloudflare Workers.
- `npm run lint` — ESLint flat config (`eslint.config.mjs`).
- `npx tsc --noEmit` — the only typecheck; there is no `typecheck` script.
- No test suite: Playwright is installed but unused.
- `npm run optimize-images` / `npm run sync-blog` — regenerate artifacts manually.

## Layout

- `app/` — App Router routes (root `app/`, not `src/app/`).
- `src/components/` — all UI, grouped by domain: `common/`, `layout/`, `blog/`, `markdown/`, `portfolio/`, `photography/`. `src/components/common/Image.tsx` is the project's image component.
- `src/data/{blog,portfolio,photography}/` — feature data and markdown loading logic. UI components live in `src/components/`, not here.
- `content/blog/<slug>.md` — posts; `content/.cache/ogp-cache.json` — committed OGP cache.
- `public/images/` — local-only source images (gitignored); `public/images/brand/` is committed. `public/images/optimized/` — generated WebP (gitignored, published to R2).
- `worker/` — Cloudflare Worker that serves `images/optimized/**` from the R2 bucket. 出力名は内容に依存しないため、`Cache-Control` は `max-age=3600` に留める（画像差し替えを 1 時間以内に反映させる。7 日キャッシュにしない）。
- `scripts/` — image optimize/publish + blog sync pipeline.
- Alias `@/*` → `src/*`; root `app/` files import from `src/` via `@/`.

## Next.js 16

- Dynamic `params` are Promises: `const { slug } = await params` in pages, `generateMetadata`, and image routes.
- Fonts load via `next/font/google`, except OG images: `app/blog/[slug]/opengraph-image.tsx` reads bundled `public/fonts/*.ttf` to avoid build-time Google Fonts fetches (this previously timed out on Vercel). Don't reintroduce network font fetches there.

## Images (main gotcha)

- Images are hosted on **Cloudflare R2** and served by `worker/` (`images/optimized/**` only). The site still deploys to Vercel; `NEXT_PUBLIC_IMAGE_BASE_URL` points at the Worker (`https://<worker>.<account>.workers.dev`) or a custom domain. If unset, `src/lib/imageVariants.ts` falls back to local `/images/optimized/...` for development.
- Add originals under `public/images/**` (local only, gitignored) and reference the original path in Markdown (`/images/blog/<slug>/foo.jpg`) or data files. The pipeline generates `-thumb` 480, `-medium` 800, `-large` 1280 WebP variants.
- Publishing: `npm run images:publish` optimizes locally and uploads to R2 (`R2_*` in `.env.local`, see `.env.example`). `--prune` deletes remote files whose originals are gone; `--with-originals` backs up originals under `originals/**`, which the Worker never serves. Vercel does **not** run this step.
- If the originals are not local but exist in R2 (`originals/**`), restore them with `npm run images:pull` **before** optimizing or running `--prune`. Pruning with missing local originals deletes the remote optimized files they belong to.
- `scripts/optimize-images.mjs` also writes `src/generated/image-manifest.json` with each variant's actual width and the original's `width`/`height` (committed). `src/lib/imageVariants.ts` uses the widths for `srcset` descriptors, because small originals are not upscaled and fixed `480w/800w/1280w` labels would shrink images on high-DPR phones. The original size becomes the `<img>` `width`/`height` attributes in blog Markdown so lazy images reserve their aspect ratio (prevents TOC/footnote scroll drift). Don't edit the manifest by hand.
- EXIF の向きは書き出し時に `sharp().rotate()` で適用する（`autoOrient` は既定で無効）。回転を適用して生成した画像は manifest に `orientationApplied` を記録し、古い横向き画像だけを作り直す。
- 元画像が削除された optimized の自動削除は行わない（部分クローンで他マシンぶんを消さないため）。整理したいときは `npm run optimize-images -- --cleanup` を明示実行する。`--cleanup` は元画像がローカルに無い manifest エントリも削除するので、`images:pull` 済みの完全な環境で使う。
- When no source images exist (fresh clone, Vercel build), `optimizeImages()` skips cleanup and manifest writing, so the committed manifest and local `optimized/` are not wiped. Use `--allow-empty` only when intentionally removing every image.
- `getPostData` (rehype plugin) and `src/components/common/Image.tsx` rewrite `/images/...` to `<base>/images/optimized/...`; don't reference `/images/optimized` paths by hand.
- Never edit `public/images/optimized/**` manually — it is generated by `scripts/optimize-images.mjs`, and orphaned files are removed by `--cleanup`.
- `next.config.ts` sets `images.unoptimized`, so use `Image` from `@/components/common/Image`, not `next/image`.
- `public/images/brand/**` and `public/fonts/**` stay in the repo (OG image generation reads them). Don't move them to R2.
- `public/images/blog/<slug>/` is auto-created/removed to match `content/blog/<slug>.md` (`sync-blog-folders.mjs`). Only `common/` is preserved, so don't store shared images inside a post folder.

## Blog content

- Frontmatter: `title`, `date` (YYYY-MM-DD), optional `tags` as a YAML array. Non-array, empty, or non-string tags throw during build. `toc: false` hides the TOC (and its desktop left column spacing) for that post.
- Enabled Markdown: GFM, definition lists, GitHub alerts (`> [!NOTE]`), KaTeX (`$...$`, `$$...$$`), Mermaid, `[card](url)` OGP cards, pretty-code highlighting.
- `[card](url)` fetches OGP metadata at render/build (4s timeout) and caches in `content/.cache/ogp-cache.json`; delete that entry to refresh a card.
- Headings get `id`s from `rehype-slug`; `getPostData` collects `h2`s into `PostData.toc`, rendered by `src/components/blog/TableOfContents.tsx` (fixed left, 1080px+ only, hidden when fewer than 2 `h2`s).

## Git hooks

`npm install` の `prepare` で `core.hooksPath=.githooks` を設定する（`.githooks/*` は `.gitattributes` で LF 固定。CRLF だと `bad interpreter` になる）。

- CI（`.github/workflows/ci.yml`）で `npm ci` → `lint` → `tsc --noEmit` → `next build` を実行する。画像はダミーの `NEXT_PUBLIC_IMAGE_BASE_URL` で解決し、R2 には触れない。

- `pre-commit` — `optimize-images` → 更新された `image-manifest.json` を自動ステージ → ステージした JS/TS に ESLint、TS があれば `tsc --noEmit`。失敗するとコミット中止。
- `pre-push` — **全ブランチ**で `images:publish --with-originals`（元画像も `originals/**` にバックアップ。`--prune` は自動化しない）。R2 認証情報が無い / アップロード失敗時は push 中止。
- `post-merge` / `post-rewrite` / `post-checkout` — manifest か `content/blog/*.md` が変わったら `images:pull`（認証情報が無ければ警告のみ）。
- clone 後は `npm install` がフック登録と初回 `images:pull` を行う（`.env.local` 未設定ならスキップ）。

手動実行は `npm run git:sync` / `npm run git:publish`。回避は `git commit --no-verify` / `SKIP_IMAGE_PUBLISH=1 git push`。`worker/**` を変更した場合は `npm run images:deploy` を手動で実行する。

## AI / agent discovery

- Site-wide metadata (URL, description, social links, Bond, AI crawler list) lives in `src/lib/site.ts`. Use it instead of re-declaring constants.
- Discovery endpoints: `/llms.txt`, `/llms-full.txt`, `/robots.txt`, `/sitemap.xml`, `/openapi.json`, `/.well-known/ai-plugin.json`, `/.well-known/api-catalog`, `/.well-known/agent-card.json`, `/.well-known/mcp/server-card.json`, `/.well-known/agent-skills/index.json`, `/.well-known/ai-catalog.json`, `/.well-known/poppy.json`, `/auth.md`. WebMCP tools registered via `src/components/common/WebMcpProvider.tsx`. OAuth / OpenID metadata is intentionally not published (the site has no authorization server).
- `proxy.ts` implements Markdown negotiation: HTML pages return Markdown when `Accept: text/markdown` is preferred. The handler lives in `app/api/markdown/route.ts` and accepts a `path` query (`/api/markdown?path=/blog/...`) or the `x-markdown-path` header used by the proxy.
- JSON-LD lives in `src/lib/structuredData.ts`; pages render it through `JsonLd` from `@/components/common`.
- Security headers (CSP, X-Frame-Options, Referrer-Policy, HSTS, Permissions-Policy) are set in `next.config.ts`. If you add a third-party script/style/font provider, update the CSP there too.
- Keep `sitemap.xml` limited to HTML pages; discovery files are not listed there.

## Conventions

- UI copy and comments are mostly Japanese; keep that style.
- Tailwind CSS v4 via `@tailwindcss/postcss`; no `tailwind.config.*`. Theme and blog styles live in `app/globals.css`.
- Site URL comes from `NEXT_PUBLIC_SITE_URL` (default `https://canooopus-me.vercel.app`).
- `CLAUDE.md` just imports `@AGENTS.md`; keep this file as the single source of truth.
- The Next.js block above is rewritten by `next dev`; put project notes outside it.
- A code-review skill lives at `.agents/skills/code-review/`.
