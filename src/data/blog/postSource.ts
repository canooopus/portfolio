import fs from "fs";
import path from "path";
import { cache } from "react";
import matter from "gray-matter";

/**
 * ブログ記事の生データだけを扱う軽量モジュール。
 *
 * `posts.ts` は rehype-mermaid（playwright）や shiki など重い依存を
 * 読み込むため、それを Route Handler（`/api/markdown`, `/api/mcp`,
 * `/api/a2a`, `/llms*.txt`）から import すると Vercel のサーバーレス
 * 関数でモジュール解決に失敗して 500 になる。
 * メタデータ・Markdown 本文だけが必要な場合は必ずこちらを使う。
 */

const postsDirectory = path.join(process.cwd(), "content", "blog");

/** slug は URL に使える英数字・ハイフン・アンダースコアのみ許可する */
const SLUG_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

/**
 * slug から記事ファイルの絶対パスを解決する。
 * 不正な slug（`..` やパス区切りを含むもの）は null を返し、
 * `content/blog` の外を読み出せないようにする。
 */
export function resolvePostPath(slug: string): string | null {
  if (!isValidSlug(slug)) {
    return null;
  }

  const fullPath = path.join(postsDirectory, `${slug}.md`);
  const relative = path.relative(postsDirectory, fullPath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }

  return fullPath;
}

export interface PostMetadata {
  slug: string;
  title: string;
  date: string;
  tags?: string[];
  externalUrl?: string;
  externalSite?: string;
}

/**
 * フロントマターの tags を解釈する。
 * - 未指定 / null / 空配列 → タグなし（undefined）
 * - 配列以外 → ビルド時に落とす（書き間違いを検出するため）
 * - 各要素は trim し、trim後に空ならエラー
 * - 大文字小文字はそのまま保持し、重複のみ除去（表示順はフロントマター順）
 *
 * 原文を保持しているため、将来タグページを作る場合は呼び出し側で
 * encodeURIComponent してURL化する想定。
 */
export function parseTags(
  data: Record<string, unknown>,
  slug: string,
): string[] | undefined {
  const raw = data.tags;

  if (raw === undefined || raw === null) {
    return undefined;
  }

  if (!Array.isArray(raw)) {
    throw new Error(
      `[blog] ${slug}.md: "tags" must be an array (e.g. ["Next.js", "TypeScript"])`,
    );
  }

  const seen = new Set<string>();
  const tags: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") {
      throw new Error(`[blog] ${slug}.md: each tag must be a string`);
    }

    const tag = item.trim();

    if (tag === "") {
      throw new Error(`[blog] ${slug}.md: empty tag found`);
    }

    if (seen.has(tag)) {
      continue;
    }

    seen.add(tag);
    tags.push(tag);
  }

  return tags.length > 0 ? tags : undefined;
}

function parseExternalUrl(
  data: Record<string, unknown>,
  slug: string,
): string | undefined {
  const raw = data.externalUrl;
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error(`[blog] ${slug}.md: "externalUrl" must be a string`);
  }
  const value = raw.trim();
  if (value === "") {
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`[blog] ${slug}.md: "externalUrl" must be a valid URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`[blog] ${slug}.md: "externalUrl" must be http or https`);
  }
  return value;
}

function parseExternalSite(
  data: Record<string, unknown>,
  slug: string,
): string | undefined {
  const raw = data.externalSite;
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new Error(`[blog] ${slug}.md: "externalSite" must be a string`);
  }
  const value = raw.trim();
  return value === "" ? undefined : value;
}

export function parseExternalFields(
  data: Record<string, unknown>,
  slug: string,
): Pick<PostMetadata, "externalUrl" | "externalSite"> {
  const externalUrl = parseExternalUrl(data, slug);
  const externalSite = parseExternalSite(data, slug);
  return {
    ...(externalUrl ? { externalUrl } : {}),
    ...(externalSite ? { externalSite } : {}),
  };
}

const EXTERNAL_SITE_LOGOS: Record<string, string> = {
  zenn: "/images/brand/external/zenn.svg",
  note: "/images/brand/external/note.svg",
  sizu: "/images/brand/external/sizu.svg",
};

function normalizeExternalSiteName(value: string): string {
  return value.trim().toLowerCase();
}

export function getExternalSiteLabel(
  post: Pick<PostMetadata, "externalUrl" | "externalSite">,
): string | undefined {
  if (!post.externalUrl) return undefined;
  if (post.externalSite) return post.externalSite;
  try {
    return new URL(post.externalUrl).hostname.replace(/^www\./, "");
  } catch {
    return "External";
  }
}

export function getExternalSiteLogo(
  post: Pick<PostMetadata, "externalUrl" | "externalSite">,
): string | undefined {
  if (!post.externalUrl) return undefined;
  const candidates = [post.externalSite];
  try {
    const hostname = new URL(post.externalUrl).hostname.replace(/^www\./, "");
    candidates.push(hostname, hostname.split(".")[0]);
  } catch {
    // ignore invalid URL; label fallback handles display
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    const logo = EXTERNAL_SITE_LOGOS[normalizeExternalSiteName(candidate)];
    if (logo) return logo;
  }
  return undefined;
}

/** フロントマターの title を検証する（未指定・空文字はビルド時に落とす） */
export function parseTitle(data: Record<string, unknown>, slug: string): string {
  const raw = data.title;

  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error(`[blog] ${slug}.md: "title" must be a non-empty string`);
  }

  return raw.trim();
}

/** フロントマターの date を検証する（YYYY-MM-DD のみ許可） */
export function parseDate(data: Record<string, unknown>, slug: string): string {
  const raw = data.date;

  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error(
      `[blog] ${slug}.md: "date" is required and must be a YYYY-MM-DD string`,
    );
  }

  const value = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new Error(
      `[blog] ${slug}.md: "date" must be a YYYY-MM-DD string (received ${JSON.stringify(raw)})`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error(`[blog] ${slug}.md: "date" is not a valid calendar date`);
  }

  return value;
}

/** メタデータ（title, date）のみを高速に取得（HTMLパースをスキップ） */
export const getPostMetadata = cache((slug: string): PostMetadata | null => {
  const fullPath = resolvePostPath(slug);

  if (!fullPath || !fs.existsSync(fullPath)) {
    return null;
  }

  const fileContents = fs.readFileSync(fullPath, "utf8");
  const { data } = matter(fileContents);

  return {
    slug,
    title: parseTitle(data, slug),
    date: parseDate(data, slug),
    tags: parseTags(data, slug),
    ...parseExternalFields(data, slug),
  };
});

/**
 * Markdown 本文（生テキスト）とメタデータを取得する。
 * llms-full.txt や Markdown negotiation（Accept: text/markdown）用。
 */
export const getRawPostContent = cache(
  (slug: string): { metadata: PostMetadata; content: string } | null => {
    const fullPath = resolvePostPath(slug);

    if (!fullPath || !fs.existsSync(fullPath)) {
      return null;
    }

    const fileContents = fs.readFileSync(fullPath, "utf8");
    const { data, content } = matter(fileContents);

    return {
      metadata: {
        slug,
        title: parseTitle(data, slug),
        date: parseDate(data, slug),
        tags: parseTags(data, slug),
        ...parseExternalFields(data, slug),
      },
      content,
    };
  },
);

export const getSortedPostsData = cache((): PostMetadata[] => {
  if (!fs.existsSync(postsDirectory)) {
    return [];
  }

  const fileNames = fs.readdirSync(postsDirectory);
  const allPostsData = fileNames
    .filter((fileName) => fileName.endsWith(".md"))
    .map((fileName) => {
      const slug = fileName.replace(/\.md$/, "");
      const fullPath = path.join(postsDirectory, fileName);
      const fileContents = fs.readFileSync(fullPath, "utf8");
      const { data } = matter(fileContents);

      return {
        slug,
        title: parseTitle(data, slug),
        date: parseDate(data, slug),
        tags: parseTags(data, slug),
        ...parseExternalFields(data, slug),
      } as PostMetadata;
    });

  return allPostsData.sort((a, b) => (a.date < b.date ? 1 : -1));
});
