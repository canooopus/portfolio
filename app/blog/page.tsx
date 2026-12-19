import Link from "next/link";
import { getExternalSiteLabel, getExternalSiteLogo, getSortedPostsData } from "@/data/blog/posts";
import TagList from "@/components/blog/TagList";
import { JsonLd } from "@/components/common";
import { blogListStructuredData } from "@/lib/structuredData";
import { caveat, inter } from "@/lib/fonts";

export const metadata = {
  title: "Blog",
  description: "Technical articles, architecture breakdowns, and notes by Canooopus.",
};

interface BlogListPageProps {
  searchParams?: Promise<{ q?: string | string[] }>;
}

export default async function BlogListPage({ searchParams }: BlogListPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const rawQuery = resolvedSearchParams.q;
  const query = (Array.isArray(rawQuery) ? rawQuery[0] : rawQuery ?? "").trim();
  const normalizedQuery = query.toLowerCase();

  const allPosts = getSortedPostsData();
  const filteredPosts = normalizedQuery
    ? allPosts.filter((post) => {
        const haystack = [
          post.title,
          post.date,
          post.slug,
          ...(post.tags ?? []),
          getExternalSiteLabel(post) ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      })
    : allPosts;

  // 年ごとに記事をグループ化
  const postsByYear = filteredPosts.reduce<Record<string, typeof filteredPosts>>(
    (acc, post) => {
      const year = new Date(post.date).getUTCFullYear().toString();
      if (!acc[year]) {
        acc[year] = [];
      }
      acc[year].push(post);
      return acc;
    },
    {},
  );

  // 年を降順（最新順）に並び替え
  const sortedYears = Object.keys(postsByYear).sort(
    (a, b) => Number(b) - Number(a),
  );

  // "MMM D" (例: "Oct 24", "Jan 5") 形式のフォーマッター
  const formatMonthDay = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  };

  return (
    <div
      className={`w-full min-h-screen bg-white text-neutral-900 overflow-x-hidden ${inter.className}`}
    >
      <JsonLd data={blogListStructuredData(allPosts)} />
      {/* 手描き線アニメーション用のキーフレーム定義 */}
      <style>{`
        @keyframes drawArrow {
          to {
            stroke-dashoffset: 0;
          }
        }
      `}</style>

      <div className="max-w-2xl mx-auto px-6 pt-24 pb-24 selection:bg-blue-100 animate-fade-up">
        {/* ブログのヘッダーセクション */}
        <header className="mb-14">
          <h1
            className={`text-3xl font-medium tracking-tight text-neutral-900 ${caveat.className}`}
          >
            Blog
          </h1>
          <p className="mt-4 text-sm text-neutral-500 leading-relaxed">
            Technical writing, thoughts, and updates.
          </p>
          {query ? (
            <p className="mt-3 text-xs text-neutral-400">
              Search: <span className="text-neutral-600">{query}</span> ({filteredPosts.length})
            </p>
          ) : null}
        </header>

        {/* 記事一覧コンテナ */}
        {sortedYears.length === 0 ? (
          <p className="text-sm text-neutral-400">
            {query ? `No posts found for "${query}".` : "No posts found."}
          </p>
        ) : (
          <div className="space-y-8 sm:space-y-4">
            {sortedYears.map((year, yearIndex) => (
              <div
                key={year}
                className="flex flex-col sm:flex-row gap-1 sm:gap-10 items-start"
              >
                {/* 年（スマホは上、PCは左カラム） */}
                <div className="w-auto sm:w-16 shrink-0 pt-0 sm:pt-3.5 text-sm sm:text-base font-medium sm:font-normal text-neutral-400">
                  {year}
                </div>

                {/* 記事リスト */}
                <div className="w-full sm:flex-1 min-w-0 divide-y divide-neutral-100 group/list">
                                    {postsByYear[year].map((post, postIndex) => {
                    const isNew = yearIndex === 0 && postIndex === 0;
                    const externalSiteLabel = getExternalSiteLabel(post);
                    const externalSiteLogo = getExternalSiteLogo(post);
                    const content = (
                      <>
                        <div className="flex flex-col gap-1.5 min-w-0 pr-4">
                          {/* 記事タイトル + Newバッジ & 手書き矢印 */}
                          <div className="flex items-start sm:items-center gap-2 min-w-0">
                            {/* スマホは text-sm かつ 2行、PCは text-base かつ 1行省略 */}
                            <span className="text-sm sm:text-base font-medium text-neutral-900 line-clamp-2 sm:line-clamp-none sm:truncate">
                              {post.title}
                            </span>
                            {externalSiteLogo && (
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-neutral-200 bg-white p-0.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={externalSiteLogo}
                                  alt={externalSiteLabel ?? ""}
                                  className="h-full w-full object-contain"
                                  loading="lazy"
                                  decoding="async"
                                />
                              </span>
                            )}
                            {isNew && (
                              <div className="inline-flex items-center gap-1 shrink-0 select-none leading-none pt-0.5 sm:pt-0">
                                {/* 手書き風矢印（スマホ時は少し小さめにスケール） */}
                                <svg
                                  className="w-6 h-4 sm:w-7 sm:h-5 text-orange-500 shrink-0 -rotate-6 translate-y-px"
                                  viewBox="0 0 42 20"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path
                                    d="M 38 13 C 32 5 26 4 23 7 C 20 10 21 14 24 14 C 28 14 30 10 26 7 C 21 4 12 10 4 10"
                                    style={{
                                      strokeDasharray: 70,
                                      strokeDashoffset: 70,
                                      animation:
                                        "drawArrow 0.6s cubic-bezier(0.4, 0, 0.2, 1) 0.85s forwards",
                                    }}
                                  />
                                  <path
                                    d="M 9 6 L 4 10 L 9 14"
                                    style={{
                                      strokeDasharray: 20,
                                      strokeDashoffset: 20,
                                      animation:
                                        "drawArrow 0.25s ease-out 1.4s forwards",
                                    }}
                                  />
                                </svg>

                                {/* New文字（スマホ時は text-xl、PC時は text-2xl） */}
                                <span
                                  className={`inline-flex items-center text-xl sm:text-2xl font-regular text-orange-500 tracking-tight shrink-0 leading-none -translate-y-0.5 ${caveat.className}`}
                                >
                                  New
                                </span>
                              </div>
                            )}
                          </div>

                          {/* タグ */}
                          {post.tags?.length ? (
                            <TagList
                              tags={post.tags}
                              className="flex flex-wrap gap-1"
                            />
                          ) : null}
                        </div>

                        {/* 日付（スマホ時は text-xs にしてタイトルを引き立てる） */}
                        <time
                          dateTime={post.date}
                          className="text-xs sm:text-sm text-neutral-400 shrink-0 pt-0.5 sm:pt-0"
                        >
                          {formatMonthDay(post.date)}
                        </time>
                      </>
                    );

                    return (
                      <article
                        key={post.slug}
                        className="transition-opacity duration-200 group-hover/list:opacity-35 hover:opacity-100!"
                      >
                        {post.externalUrl ? (
                          <a
                            href={post.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start justify-between py-3.5 w-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 rounded"
                          >
                            {content}
                          </a>
                        ) : (
                          <Link
                            href={`/blog/${post.slug}`}
                            className="flex items-start justify-between py-3.5 w-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 rounded"
                          >
                            {content}
                          </Link>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
