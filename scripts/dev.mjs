import { spawn } from "child_process";
import fs from "fs";
import path from "path";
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

function shouldIgnoreImagePath(filename) {
  if (!filename) return false;
  const [topLevel] = filename.split(/[\\/]/);
  return topLevel === "optimized";
}

const imageWatchers = new Map();
let optimizeTimeout = null;

function watchDir(dir) {
  if (imageWatchers.has(dir)) return;
  try {
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (shouldIgnoreImagePath(filename ?? undefined)) {
        return;
      }
      // 新しいサブディレクトリが作られた場合に備えて再スキャンする
      refreshImageWatchers();
      scheduleOptimization();
    });
    imageWatchers.set(dir, watcher);
  } catch (err) {
    console.warn(`Could not watch ${dir}:`, err);
  }
}

function refreshImageWatchers() {
  if (!fs.existsSync(BASE_IMAGE_DIR)) return;

  const seen = new Set();
  const stack = [BASE_IMAGE_DIR];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) continue;
    const baseName = path.basename(dir);
    if (baseName === "optimized") continue;
    seen.add(dir);
    watchDir(dir);

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "optimized") continue;
      stack.push(path.join(dir, entry.name));
    }
  }

  for (const [dir, watcher] of imageWatchers) {
    if (!seen.has(dir)) {
      watcher.close();
      imageWatchers.delete(dir);
    }
  }
}

function scheduleOptimization() {
  clearTimeout(optimizeTimeout);
  optimizeTimeout = setTimeout(() => {
    void runOptimization("Watch");
  }, 300);
}

// 1. 初回最適化＆ブログフォルダ同期
await runOptimization("Initial");

// 2. ブログ Markdown の変更監視を開始
watchBlogFolders();

// 3. public/images/ の画像ファイル追加・削除を監視して自動最適化
// Node の recursive watch は Linux で非対応なので、非再帰でディレクトリごとに監視する。
refreshImageWatchers();

// 4. Next.js の開発サーバーを起動
const isWindows = process.platform === "win32";
const nextCmd = isWindows ? "npx.cmd" : "npx";
const nextProcess = spawn(nextCmd, ["next", "dev"], {
  stdio: "inherit",
  shell: true,
});

nextProcess.on("exit", (code) => {
  for (const watcher of imageWatchers.values()) watcher.close();
  process.exit(code ?? 0);
});
