import type { MetadataRoute } from "next";
import { getSortedPostsData } from "@/data/blog/posts";
import { SITE_URL } from "@/lib/site";

/**
 * sitemap.xml には HTML ページだけを含める（llms.txt などのアセットは含めない）。
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const posts = getSortedPostsData();
  // 外部記事は /blog/<slug> から外部サイトへリダイレクトするため sitemap には含めない
  const localPosts = posts.filter((post) => !post.externalUrl);
  const latestPostDate = localPosts[0]?.date
    ? new Date(localPosts[0].date)
    : new Date();
  const latestModified = isNaN(latestPostDate.getTime())
    ? new Date()
    : latestPostDate;

  // ブログ個別記事の URL 一覧
  const postUrls: MetadataRoute.Sitemap = localPosts.map((post) => {
    let lastModified = latestModified;
    if (post.date) {
      const parsedDate = new Date(post.date);
      if (!isNaN(parsedDate.getTime())) {
        lastModified = parsedDate;
      }
    }

    return {
      url: `${SITE_URL}/blog/${post.slug}`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    };
  });

  // 静的ページの URL
  const staticUrls: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: latestModified,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/photography`,
      lastModified: latestModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/blog`,
      lastModified: latestModified,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];

  return [...staticUrls, ...postUrls];
}
