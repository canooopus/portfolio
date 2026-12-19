import fs from "fs";
import { cache } from "react";
import type { Root as HastRoot, RootContent as HastNode } from "hast";
import type { Root as MdastRoot, RootContent as MdastNode } from "mdast";
import matter from "gray-matter";
import { unified, type Transformer } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkDeflist from "remark-deflist"; // ★追加: 定義リスト (17. Definition Lists)
import remarkGithubBlockquoteAlert from "remark-github-blockquote-alert"; // ★追加: アラート (18. Alerts)
import remarkMath from "remark-math"; // ★追加: 数式記法 (19. Mathematical Expressions)
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex"; // ★追加: 数式のHTMLレンダリング
import rehypeMermaid from "rehype-mermaid"; // ★追加: Mermaid図表のSVG変換 (20-22)
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import {
  getImageIntrinsicSize,
  RESPONSIVE_IMAGE_SIZES,
  resolveOptimizedImage,
} from "@/lib/imageVariants";
import { getOgpData, OgpData } from "./ogp";

// メタデータ・本文だけを扱う軽量実装は postSource.ts に分離している。
// このファイルは rehype-mermaid（playwright）など重い依存を含むため、
// Route Handler からは直接 import しないこと。
export type { PostMetadata } from "./postSource";
export {
  getExternalSiteLabel,
  getExternalSiteLogo,
  getPostMetadata,
  getRawPostContent,
  getSortedPostsData,
} from "./postSource";
import {
  type PostMetadata,
  parseDate,
  parseExternalFields,
  parseTags,
  parseTitle,
  resolvePostPath,
} from "./postSource";

export interface TocItem {
  id: string;
  text: string;
}

export interface PostData extends PostMetadata {
  contentHtml?: string;
  hasMermaid?: boolean;
  toc?: TocItem[];
  /** フロントマター `toc: false` のとき false（目次を出さない） */
  showToc?: boolean;
}

/**
 * 記事の HTML を含む完全なデータ。目次や Mermaid 判定など、
 * レンダリング済み本文が必要なページ専用。
 */

/**
 * width / height 属性の値を正の数値として取り出す。
 * rehype-raw は `width="320"` を数値に変換するが、文字列の場合もある。
 */
function toPositiveNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : undefined;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

/**
 * Markdown内の画像（<img src="...">）を事前生成WebP & srcsetに自動変換するRehypeプラグイン
 *
 * srcset の幅は `scripts/optimize-images.mjs` が出力した実寸マニフェストを参照する。
 * 固定値だと元画像が小さいときに記述子と実ファイル幅がずれ、高 DPR 端末で
 * 画像が想定より小さい CSS 幅で表示されてしまう。
 *
 * 併せて元画像の実寸比から width / height 属性を補完する。lazy 読み込みの画像は
 * 読み込みまで高さを持たず、目次ジャンプ中にレイアウトが伸びて位置がずれるため。
 */
function rehypeOptimizeImages() {
  function visit(node: HastRoot | HastNode) {
    if (
      node.type === "element" &&
      node.tagName === "img" &&
      typeof node.properties.src === "string"
    ) {
      const originalSrc = node.properties.src;
      const resolved = resolveOptimizedImage(originalSrc);

      if (resolved.defaultSrc !== originalSrc) {
        // 属性を追加する前に著者指定のサイズを判定しておく
        const explicitWidth = toPositiveNumber(node.properties.width);
        const explicitHeight = toPositiveNumber(node.properties.height);
        const hasExplicitWidthInStyle =
          typeof node.properties.style === "string" &&
          /(?:^|;)\s*width\s*:/.test(node.properties.style);

        node.properties.src = resolved.defaultSrc;

        if (resolved.srcSet) {
          node.properties.srcSet = resolved.srcSet;

          // width 属性やインライン style でサイズ指定されている画像には
          // 誤った sizes ヒントを与えない
          if (explicitWidth === undefined && !hasExplicitWidthInStyle) {
            node.properties.sizes = RESPONSIVE_IMAGE_SIZES;
          }
        }

        // 実寸比から不足している width / height を補完する。
        // 後から高さが変わらないよう、両方揃っている画像はそのままにする。
        const intrinsic = getImageIntrinsicSize(originalSrc);
        if (intrinsic) {
          if (explicitWidth !== undefined && explicitHeight === undefined) {
            node.properties.height = Math.max(
              1,
              Math.round((explicitWidth * intrinsic.height) / intrinsic.width),
            );
          } else if (
            explicitWidth === undefined &&
            explicitHeight !== undefined
          ) {
            node.properties.width = Math.max(
              1,
              Math.round((explicitHeight * intrinsic.width) / intrinsic.height),
            );
          } else if (
            explicitWidth === undefined &&
            explicitHeight === undefined
          ) {
            node.properties.width = intrinsic.width;
            node.properties.height = intrinsic.height;
          }
        }

        node.properties.loading = node.properties.loading || "lazy";
        node.properties.decoding = node.properties.decoding || "async";
      }
    }

    if ("children" in node && Array.isArray(node.children)) {
      for (const child of node.children) {
        visit(child);
      }
    }
  }

  return (tree: HastRoot) => {
    visit(tree);
  };
}

/**
 * 見出し要素などのテキストを再帰的に抽出する
 */
function getNodeText(node: HastRoot | HastNode): string {
  if (node.type === "text") {
    return node.value;
  }

  if ("children" in node && Array.isArray(node.children)) {
    return node.children.map((child) => getNodeText(child)).join("");
  }

  return "";
}

/**
 * h2 だけを目次用に収集するRehypeプラグイン。
 * `rehype-slug` で付与された id をそのまま使う。
 */
function rehypeCollectToc(toc: TocItem[]): Transformer<HastRoot> {
  return (tree) => {
    function visit(node: HastRoot | HastNode) {
      if (node.type === "element" && node.tagName === "h2") {
        const id = node.properties.id;
        const className = node.properties.className;
        // GFM の脚注見出し（sr-only の "Footnotes"）など、非表示の見出しは目次に含めない
        const isHidden =
          id === "footnote-label" ||
          (Array.isArray(className) && className.includes("sr-only"));

        if (!isHidden) {
          const text = getNodeText(node).replace(/\s+/g, " ").trim();

          if (typeof id === "string" && id && text) {
            toc.push({ id, text });
          }
        }
      }

      if ("children" in node && Array.isArray(node.children)) {
        for (const child of node.children) {
          visit(child);
        }
      }
    }

    visit(tree);
  };
}

/**
 * HTML文字列のエスケープ
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * OGPカードのHTMLレンダリング
 */
function renderOgpCardHtml(ogp: OgpData): string {
  const safeUrl = escapeHtml(ogp.url);
  const safeTitle = escapeHtml(ogp.title);
  const safeDescription = ogp.description ? escapeHtml(ogp.description) : "";
  const safeDomain = escapeHtml(ogp.domain);
  const safeFavicon = ogp.favicon ? escapeHtml(ogp.favicon) : "";
  const safeImage = ogp.image ? escapeHtml(ogp.image) : "";

  return `
<div class="ogp-card-container not-prose my-6">
  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="ogp-card group">
    <div class="ogp-card-body">
      <div class="ogp-card-title">${safeTitle}</div>
      ${safeDescription ? `<p class="ogp-card-description">${safeDescription}</p>` : ""}
      <div class="ogp-card-footer">
        ${safeFavicon ? `<img src="${safeFavicon}" alt="" class="ogp-card-favicon" loading="lazy" />` : ""}
        <span class="ogp-card-domain">${safeDomain}</span>
      </div>
    </div>
    ${
      safeImage
        ? `<div class="ogp-card-image-wrap">
        <img src="${safeImage}" alt="${safeTitle}" class="ogp-card-image" loading="lazy" />
      </div>`
        : ""
    }
  </a>
</div>
`.trim();
}

const markdownSanitizeSchema: Parameters<typeof rehypeSanitize>[0] = {
  ...defaultSchema,
  // 既存の見出しID・脚注アンカーを維持する（default は user-content- を付与する）
  clobberPrefix: "",
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "figure",
    "figcaption",
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [
      ...(defaultSchema.attributes?.["*"] ?? []),
      "className",
      "id",
      "style",
    ],
    a: [
      ...(defaultSchema.attributes?.a ?? []),
      "className",
      "id",
      "rel",
      "target",
    ],
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ["className", /^language-./],
      "style",
    ],
    details: [...(defaultSchema.attributes?.details ?? []), "open"],
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      "align",
      "className",
      "id",
      "style",
    ],
    figure: [...(defaultSchema.attributes?.figure ?? []), "className", "id"],
    figcaption: [
      ...(defaultSchema.attributes?.figcaption ?? []),
      "className",
      "id",
    ],
    h1: [...(defaultSchema.attributes?.h1 ?? []), "className", "id"],
    h2: [...(defaultSchema.attributes?.h2 ?? []), "className", "id"],
    h3: [...(defaultSchema.attributes?.h3 ?? []), "className", "id"],
    h4: [...(defaultSchema.attributes?.h4 ?? []), "className", "id"],
    h5: [...(defaultSchema.attributes?.h5 ?? []), "className", "id"],
    h6: [...(defaultSchema.attributes?.h6 ?? []), "className", "id"],
    img: [
      ...(defaultSchema.attributes?.img ?? []),
      "alt",
      "className",
      "decoding",
      "height",
      "id",
      "loading",
      "sizes",
      "src",
      "srcSet",
      "style",
      "title",
      "width",
    ],
    li: [
      ...(defaultSchema.attributes?.li ?? []),
      "className",
      "id",
      "value",
    ],
    ol: [...(defaultSchema.attributes?.ol ?? []), "className", "id", "start"],
    p: [...(defaultSchema.attributes?.p ?? []), "className", "id", "style"],
    pre: [...(defaultSchema.attributes?.pre ?? []), "className", "id", "style", "tabIndex"],
    section: [
      ...(defaultSchema.attributes?.section ?? []),
      ["className", /^footnotes$/],
      ["dataFootnotes", true],
      "id",
    ],
    span: [...(defaultSchema.attributes?.span ?? []), "className", "id", "style", "title"],
    summary: [...(defaultSchema.attributes?.summary ?? []), "className", "id"],
    ul: [...(defaultSchema.attributes?.ul ?? []), "className", "id"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["http", "https", "/"],
  },
};

/**
 * [card](url) 記法をOGPリンクカードに変換するRemarkプラグイン
 */
function remarkOgpCard() {
  return async (tree: MdastRoot) => {
    async function processNode(node: MdastNode): Promise<MdastNode[]> {
      // 単独の段落にある [card](url) をチェック
      if (node.type === "paragraph") {
        const nonWhitespace = node.children.filter(
          (c) => !(c.type === "text" && c.value.trim() === ""),
        );

        if (nonWhitespace.length === 1 && nonWhitespace[0].type === "link") {
          const linkNode = nonWhitespace[0];
          const linkText = linkNode.children
            .map((c) => ("value" in c ? c.value : ""))
            .join("")
            .trim();

          if (linkText === "card" && linkNode.url) {
            const ogp = await getOgpData(linkNode.url);
            return [
              {
                type: "html",
                value: renderOgpCardHtml(ogp),
              },
            ];
          }
        }
      }

      // それ以外でインラインの [card](url) があった場合も置換対応
      if ("children" in node && Array.isArray(node.children)) {
        const newChildren: MdastNode[] = [];
        for (const child of node.children) {
          if (child.type === "link") {
            const linkText = child.children
              .map((c) => ("value" in c ? c.value : ""))
              .join("")
              .trim();
            if (linkText === "card" && child.url) {
              const ogp = await getOgpData(child.url);
              newChildren.push({
                type: "html",
                value: renderOgpCardHtml(ogp),
              });
              continue;
            }
          }
          newChildren.push(child);
        }
        (node as { children: MdastNode[] }).children =
          await processNodes(newChildren);
      }

      return [node];
    }

    async function processNodes(nodes: MdastNode[]): Promise<MdastNode[]> {
      const results = await Promise.all(nodes.map(processNode));
      return results.flat();
    }

    if (Array.isArray(tree.children)) {
      tree.children = await processNodes(tree.children);
    }
  };
}

export const getPostData = cache(async (slug: string): Promise<PostData | null> => {
  const fullPath = resolvePostPath(slug);

  if (!fullPath || !fs.existsSync(fullPath)) {
    return null;
  }

  const fileContents = fs.readFileSync(fullPath, "utf8");
  const { data, content } = matter(fileContents);

  const toc: TocItem[] = [];

  // unifiedエコシステムで Markdown -> HTML 変換
  const processedContent = await unified()
    .use(remarkParse)                       // 1. Markdown をASTにパース
    .use(remarkGfm)                         // 2. GFM (テーブル、タスクリスト等)
    .use(remarkDeflist)                     // 3. 定義リストを解析 (<dl>, <dt>, <dd>)
    .use(remarkGithubBlockquoteAlert)       // 4. [!NOTE] などのアラート記法を解析
    .use(remarkMath)                        // 5. $...$ や $$...$$ の数式記法を解析
    .use(remarkOgpCard)                     // 6. [card](url) 記法をOGPカードに変換
    .use(remarkRehype, { allowDangerousHtml: true }) // 7. AST を HTML構造 (rehype) に変換
    .use(rehypeRaw)                         // 7. 生HTMLノードを rehype AST 要素に変換
    .use(rehypeSanitize, markdownSanitizeSchema) // 8. 生HTMLを許可リストでサニタイズ
    .use(rehypeSlug)                        // 9. 見出しに id を付与（目次のアンカー用）
    .use(rehypeCollectToc, toc)             // 10. h2 のみを目次データとして収集
    .use(rehypeOptimizeImages)              // 11. 画像を WebP & srcset に自動変換
    .use(rehypeKatex)                       // 12. 数式を KaTeX による表示用HTMLへ変換
    .use(rehypeMermaid, {                   // 13. Mermaid コードブロックを pre.mermaid に変換 (ビルド時エラー防止)
      strategy: "pre-mermaid",
    })
    .use(rehypePrettyCode, {                // 14. コードブロックのシンタックスハイライト
      theme: "github-light",
      keepBackground: false,
    })
    .use(rehypeStringify)                   // 15. HTML文字列として出力
    .process(content);

  const contentHtml = processedContent.toString();
  const hasMermaid = content.includes("```mermaid") || contentHtml.includes('class="mermaid"');

  return {
    slug,
    title: parseTitle(data, slug),
    date: parseDate(data, slug),
    tags: parseTags(data, slug),
    ...parseExternalFields(data, slug),
    contentHtml,
    hasMermaid,
    toc,
    // フロントマターで `toc: false` を指定した記事は目次を表示しない
    showToc: data.toc !== false,
  };
});
