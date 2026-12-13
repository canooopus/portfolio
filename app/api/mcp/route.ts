import { type NextRequest } from "next/server";
import { getSortedPostsData, getRawPostContent } from "@/data/blog/postSource";
import { BOND_PROJECT, SITE_AUTHOR, SITE_URL } from "@/lib/site";
import {
  readJsonBody,
  RequestBodyTooLargeError,
} from "@/lib/readJsonBody";

export const dynamic = "force-dynamic";

const TOOLS = [
  {
    name: "get_profile",
    description: "Get Canooopus's profile, biography, tech stack, and featured projects like Bond.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_posts",
    description: "List all published blog posts with titles, dates, tags, and slugs.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_post",
    description: "Get full Markdown content of a specific blog post by its slug.",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description: "Post slug identifier (e.g. custom_image_optimization_pipeline)",
        },
      },
      required: ["slug"],
    },
  },
];

export async function GET() {
  return Response.json(
    {
      name: "canooopus-portfolio-mcp",
      version: "1.0.0",
      protocolVersion: "2024-11-05",
      tools: TOOLS,
    },
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}

export async function POST(request: NextRequest) {
  return withCors(await handlePost(request));
}

export async function OPTIONS() {
  return withCors(new Response(null, { status: 204 }));
}

/** ブラウザから呼べるよう、全 JSON-RPC 応答に CORS ヘッダを付ける */
function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handlePost(request: NextRequest) {
  try {
    const body = (await readJsonBody(request)) as {
      id?: unknown;
      method?: string;
      params?: { name?: string; arguments?: { slug?: unknown } };
    } | null;
    const id = body?.id ?? null;
    const method = body?.method;

    if (method === "initialize") {
      return Response.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: {
            name: "canooopus-portfolio-mcp",
            version: "1.0.0",
          },
          capabilities: {
            tools: {},
          },
        },
      });
    }

    if (method === "tools/list") {
      return Response.json({
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOLS,
        },
      });
    }

    if (method === "tools/call") {
      const toolName = body?.params?.name;
      const args = body?.params?.arguments ?? {};

      if (toolName === "get_profile") {
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    author: SITE_AUTHOR,
                    featuredProject: BOND_PROJECT,
                    siteUrl: SITE_URL,
                  },
                  null,
                  2,
                ),
              },
            ],
          },
        });
      }

      if (toolName === "list_posts") {
        const posts = getSortedPostsData();
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(posts, null, 2),
              },
            ],
          },
        });
      }

      if (toolName === "get_post") {
        const slug = String(args.slug || "");
        const post = getRawPostContent(slug);
        if (!post) {
          return Response.json({
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: `Post not found: ${slug}` },
          });
        }
        return Response.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: post.metadata.externalUrl
                  ? `This post is published externally.\n\nTitle: ${post.metadata.title}\nURL: ${post.metadata.externalUrl}\n`
                  : post.content,
              },
            ],
          },
        });
      }

      return Response.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
    }

    if (method === "ping") {
      return Response.json({ jsonrpc: "2.0", id, result: {} });
    }

    return Response.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Request body too large" },
        },
        { status: 413 },
      );
    }

    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      },
      { status: 400 },
    );
  }
}
