import fs from "fs";
import path from "path";
import { isIP } from "node:net";

export interface OgpData {
  url: string;
  title: string;
  description: string;
  image?: string;
  domain: string;
  favicon?: string;
}

const CACHE_FILE_PATH = path.join(
  process.cwd(),
  "content",
  ".cache",
  "ogp-cache.json",
);

const MAX_OGP_REDIRECTS = 3;
const MAX_OGP_BYTES = 1024 * 1024; // 1MB

let memoryCache: Record<string, OgpData> | null = null;

/**
 * キャッシュの取得（インメモリ優先）
 */
function getCache(): Record<string, OgpData> {
  if (memoryCache !== null) {
    return memoryCache;
  }
  try {
    if (fs.existsSync(CACHE_FILE_PATH)) {
      const data = fs.readFileSync(CACHE_FILE_PATH, "utf8");
      memoryCache = JSON.parse(data);
      return memoryCache!;
    }
  } catch (error) {
    console.warn("[OGP] Failed to read OGP cache:", error);
  }
  memoryCache = {};
  return memoryCache;
}

function canPersistCache(): boolean {
  // Vercel/CI/本番実行では読み取り専用またはエフェメラルなため永続化しない。
  return !process.env.VERCEL && !process.env.CI && process.env.NODE_ENV !== "production";
}

/**
 * キャッシュファイルの保存
 */
function saveCache(): void {
  if (!memoryCache || !canPersistCache()) return;
  try {
    const dir = path.dirname(CACHE_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(
      CACHE_FILE_PATH,
      JSON.stringify(memoryCache, null, 2),
      "utf8",
    );
  } catch (error) {
    console.warn("[OGP] Failed to save OGP cache:", error);
  }
}

/**
 * HTMLエンティティの簡易デコード
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/**
 * HTML文字列からメタタグのcontent属性を抽出
 */
function extractMeta(html: string, property: string): string | null {
  const regex = new RegExp(
    `<meta[^>]+(?:property|name)=["'](?:og:)?${property}["'][^>]+content=["']([^"']*)["']`,
    "i",
  );
  const match = html.match(regex);
  if (match && match[1]) {
    return decodeHtmlEntities(match[1].trim());
  }

  // 属性の順序が逆の場合（content="..." property="..."）
  const reverseRegex = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["'](?:og:)?${property}["']`,
    "i",
  );
  const revMatch = html.match(reverseRegex);
  if (revMatch && revMatch[1]) {
    return decodeHtmlEntities(revMatch[1].trim());
  }

  return null;
}

/**
 * HTML文字列から<title>タグを抽出
 */
function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return match && match[1] ? decodeHtmlEntities(match[1].trim()) : null;
}

function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    return (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80:") ||
      normalized.startsWith("::ffff:127.") ||
      normalized.startsWith("::ffff:10.") ||
      normalized.startsWith("::ffff:192.168.") ||
      normalized.startsWith("::ffff:169.254.")
    );
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  return isBlockedIp(lower);
}

function validateOgpUrl(raw: string, base?: string): URL | null {
  try {
    const url = base ? new URL(raw, base) : new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (isBlockedHostname(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength) {
    const size = Number(contentLength);
    if (Number.isFinite(size) && size > maxBytes) {
      throw new Error(`Response too large: ${size} bytes`);
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (text.length > maxBytes) throw new Error("Response too large");
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`Response too large: ${total} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

/**
 * 相対URLを絶対URLに解決
 */
function resolveUrl(relativeUrl: string, baseUrl: string): string {
  try {
    return new URL(relativeUrl, baseUrl).href;
  } catch {
    return relativeUrl;
  }
}

/**
 * URLからOGP情報を取得（キャッシュ優先）
 */
export async function getOgpData(targetUrl: string): Promise<OgpData> {
  const cache = getCache();

  if (cache[targetUrl]) {
    return cache[targetUrl];
  }

  let domain = "";
  try {
    domain = new URL(targetUrl).hostname;
  } catch {
    domain = targetUrl;
  }

  // デフォルト（フォールバック）データ
  const fallbackData: OgpData = {
    url: targetUrl,
    title: domain || targetUrl,
    description: "",
    domain,
    favicon: domain
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
      : undefined,
  };

  const initialUrl = validateOgpUrl(targetUrl);
  if (!initialUrl) {
    cache[targetUrl] = fallbackData;
    saveCache();
    return fallbackData;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000); // 4秒タイムアウト

    let currentUrl = initialUrl;
    let response: Response | null = null;

    for (let redirectCount = 0; redirectCount <= MAX_OGP_REDIRECTS; redirectCount += 1) {
      const nextResponse = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; PortfolioBot/1.0; +https://github.com)",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (nextResponse.status >= 300 && nextResponse.status < 400) {
        const location = nextResponse.headers.get("location");
        const redirectedUrl = location ? validateOgpUrl(location, currentUrl.toString()) : null;
        if (!redirectedUrl || redirectCount === MAX_OGP_REDIRECTS) {
          clearTimeout(timeoutId);
          console.warn(`[OGP] Blocked redirect for ${targetUrl}`);
          cache[targetUrl] = fallbackData;
          saveCache();
          return fallbackData;
        }
        currentUrl = redirectedUrl;
        continue;
      }

      response = nextResponse;
      break;
    }

    clearTimeout(timeoutId);

    if (!response || !response.ok) {
      console.warn(
        `[OGP] Fetch failed for ${targetUrl}: HTTP ${response?.status ?? "no response"}`,
      );
      cache[targetUrl] = fallbackData;
      saveCache();
      return fallbackData;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      console.warn(`[OGP] Unsupported content-type for ${targetUrl}: ${contentType}`);
      cache[targetUrl] = fallbackData;
      saveCache();
      return fallbackData;
    }

    const html = await readTextWithLimit(response, MAX_OGP_BYTES);

    const title =
      extractMeta(html, "title") || extractTitle(html) || fallbackData.title;

    const description = extractMeta(html, "description") || "";

    let image = extractMeta(html, "image") || undefined;
    if (image) {
      image = resolveUrl(image, targetUrl);
    }

    const favicon = domain
      ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64`
      : undefined;

    const ogpData: OgpData = {
      url: targetUrl,
      title,
      description,
      image,
      domain,
      favicon,
    };

    cache[targetUrl] = ogpData;
    saveCache();
    return ogpData;
  } catch (error) {
    console.warn(`[OGP] Error fetching ${targetUrl}:`, error);
    cache[targetUrl] = fallbackData;
    saveCache();
    return fallbackData;
  }
}
