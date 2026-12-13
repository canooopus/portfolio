export const dynamic = "force-dynamic";

/**
 * /api/health — API health status endpoint for API Catalog (RFC 9727).
 * ビルド時に固定されないよう動的に生成する（監視用途で時刻が古くならない）。
 */
export async function GET() {
  return Response.json(
    {
      status: "pass",
      timestamp: new Date().toISOString(),
      service: "canooopus-api",
      version: "1.0.0",
    },
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
