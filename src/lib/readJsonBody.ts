/** JSON-RPC エンドポイントで受け付ける最大リクエストサイズ（64 KiB） */
export const MAX_JSON_BODY_BYTES = 64 * 1024;

/** Content-Length / 実データが上限を超えたときに投げる */
export class RequestBodyTooLargeError extends Error {
  constructor(maxBytes = MAX_JSON_BODY_BYTES) {
    super(`Request body exceeds ${maxBytes} bytes`);
    this.name = "RequestBodyTooLargeError";
  }
}

/**
 * 上限付きでリクエストボディを読み、JSON としてパースする。
 *
 * `request.json()` はサイズを制限できず、大きなボディでメモリを消費する。
 * Content-Length があれば先に確認し、無い場合もストリームを読みながら
 * 上限を超えた時点で打ち切る。
 */
export async function readJsonBody(
  request: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<unknown> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const declared = Number(lengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new RequestBodyTooLargeError(maxBytes);
    }
  }

  if (!request.body) {
    throw new SyntaxError("Request body is empty");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new RequestBodyTooLargeError(maxBytes);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(bytes));
}
