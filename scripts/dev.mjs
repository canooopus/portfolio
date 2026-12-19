import { spawn } from "child_process";
import fs from "fs";
import { watchBlogFolders } from "./sync-blog-folders.mjs";
import { optimizeImages } from "./optimize-images.mjs";

const BASE_IMAGE_DIR = "public/images";

// 画像最適化は同じ出力・manifest を書き換えるため、同時実行しない。
// 実行中に変更イベントが来たら、完了後に 1 回だけ再実行する。
let isOptimizing = false;
let optimizationQueued = false;

async function runOptimization(reason) {
  if (isOptimizing) {
    optimizationQueued = true;
    return;
  }

  isOptimizing = true;
  try {
    await optimizeImages();
  } catch (err) {
    console.error(`${reason} image optimization error:`, err);
  } finally {
    isOptimizing = false;
    if (optimizationQueued) {
      optimizationQueued = false;
      void runOptimization("Queued");
    }
  }
}

// 1. 初回最適化＆ブログフォルダ同期
await runOptimization("Initial");

// 2. ブログ Markdown の変更監視を開始
watchBlogFolders();

// 3. public/images/ の画像ファイル追加・削除を監視して自動最適化
if (fs.existsSync(BASE_IMAGE_DIR)) {
  let optimizeTimeout = null;
  fs.watch(BASE_IMAGE_DIR, { recursive: true }, (eventType, filename) => {
    // optimized ディレクトリ内の変更はループ防止のため無視する
    if (filename) {
      const [topLevel] = filename.split(/[\\/]/);
      if (topLevel === "optimized") {
        return;
      }
    }

    clearTimeout(optimizeTimeout);
    optimizeTimeout = setTimeout(() => {
      void runOptimization("Watch");
    }, 300);
  });
}

// 4. Next.js の開発サーバーを起動
const isWindows = process.platform === "win32";
const nextCmd = isWindows ? "npx.cmd" : "npx";
const nextProcess = spawn(nextCmd, ["next", "dev"], {
  stdio: "inherit",
  shell: true,
});

nextProcess.on("exit", (code) => {
  process.exit(code ?? 0);
});
