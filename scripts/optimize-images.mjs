import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";
import { syncBlogFolders } from "./sync-blog-folders.mjs";

const BASE_IMAGE_DIR = "public/images";
const OUTPUT_DIR = "public/images/optimized";

// 生成した画像の実寸を記録するマニフェスト（srcset の幅記述子に使用）
const MANIFEST_PATH = path.join("src", "generated", "image-manifest.json");

// 最適化する幅のバリエーション
const SIZES = [
  { name: "thumb", width: 480, quality: 80 },
  { name: "medium", width: 800, quality: 82 },
  { name: "large", width: 1280, quality: 85 },
];

const EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

// Git 管理下に置く共通アセットは最適化対象外。
// これらを対象にすると、元画像が無い新規クローンでも「元画像あり」と
// 判定されてしまい、manifest を縮小してしまうため。
const EXCLUDED_SOURCE_DIRS = new Set(["brand"]);

/**
 * ディレクトリ内を再帰的に走査し、画像ファイルの一覧を取得
 */
function getAllImageFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;

  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      // optimized ディレクトリ自体はスキップ
      if (path.resolve(fullPath) === path.resolve(OUTPUT_DIR)) {
        continue;
      }

      const relativeDir = path
        .relative(BASE_IMAGE_DIR, fullPath)
        .split(path.sep)[0]
        .toLowerCase();
      if (EXCLUDED_SOURCE_DIRS.has(relativeDir)) {
        continue;
      }

      getAllImageFiles(fullPath, fileList);
    } else {
      const ext = path.extname(file).toLowerCase();
      if (EXTENSIONS.includes(ext)) {
        fileList.push(fullPath);
      }
    }
  }
  return fileList;
}

/**
 * ディレクトリ内に指定ベース名の元画像があるか。
 * 拡張子（jpg / jpeg / png / webp）と大文字小文字を無視して比較する。
 */
function originalExistsInDir(dir, baseName) {
  if (!fs.existsSync(dir)) return false;

  const target = baseName.toLowerCase();
  return fs.readdirSync(dir).some((name) => {
    const ext = path.extname(name).toLowerCase();
    if (!EXTENSIONS.includes(ext)) return false;
    return path.basename(name, path.extname(name)).toLowerCase() === target;
  });
}

/** 最適化 manifest のキー（例: `blog/foo/a.jpg`）に対応する元画像がローカルにあるか */
function originalExistsForKey(relativePath) {
  const normalized = relativePath.split("/").join(path.sep);
  const dir = path.dirname(path.join(BASE_IMAGE_DIR, normalized));
  const baseName = path.basename(relativePath, path.extname(relativePath));
  return originalExistsInDir(dir, baseName);
}

/**
 * 元画像が削除された不要な WebP ファイルや空フォルダをクリーンアップ
 *
 * 元画像はローカルのみ（Git 管理外）なので、部分的なクローンで実行すると
 * 「ローカルに無い = 削除された」と誤判定し、他マシンぶんの optimized を
 * 消してしまう。そのため通常の最適化では呼ばず、`--cleanup` 指定時のみ実行する。
 */
export function cleanupOrphanOptimizedFiles(dir = OUTPUT_DIR) {
  if (!fs.existsSync(dir)) return 0;

  let removed = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      removed += cleanupOrphanOptimizedFiles(fullPath);
      // サブディレクトリ内を削除した結果、空になったらフォルダも削除
      if (fs.existsSync(fullPath) && fs.readdirSync(fullPath).length === 0) {
        fs.rmdirSync(fullPath);
        console.log(`🧹 [Clean] 空ディレクトリを削除: ${path.relative(".", fullPath)}`);
      }
    } else if (entry.isFile()) {
      const match = entry.name.match(/^(.+)-(thumb|medium|large)\.webp$/i);
      if (match) {
        const baseName = match[1];
        const relativeDir = path.relative(OUTPUT_DIR, dir);
        const originalDir = relativeDir
          ? path.join(BASE_IMAGE_DIR, relativeDir)
          : BASE_IMAGE_DIR;

        // 元画像が存在するか確認
        if (!originalExistsInDir(originalDir, baseName)) {
          fs.unlinkSync(fullPath);
          removed++;
          console.log(`🗑️  [Clean] 最適化ファイルを削除: ${path.relative(".", fullPath)}`);
        }
      }
    }
  }

  return removed;
}

/**
 * 画像の実寸マニフェストを書き出す。
 *
 * `withoutEnlargement: true` により元画像が小さい場合は拡張されないため、
 * srcset の幅記述子（480w / 800w / 1280w 固定）と実ファイルの幅がずれる。
 * そのずれがスマホ（高 DPR）で画像が小さく表示される原因になるので、
 * 実際に生成された幅を JSON に保存して srcset 生成側で参照する。
 *
 * 併せて元画像の実寸（width / height）も記録する。こちらは `<img>` の
 * width / height 属性に使い、lazy 読み込み時のレイアウトシフトを防ぐ。
 */
function writeImageManifest(manifest) {
  const sorted = Object.fromEntries(
    Object.keys(manifest)
      .sort()
      .map((key) => [key, manifest[key]])
  );
  const content = JSON.stringify(sorted, null, 2) + "\n";

  if (
    fs.existsSync(MANIFEST_PATH) &&
    fs.readFileSync(MANIFEST_PATH, "utf8") === content
  ) {
    return;
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });

  // 直接上書きすると、中断や並行実行で manifest が壊れる。
  // 同一ディレクトリの tmp に書いてから rename する（同一ファイルシステム内で原子的）。
  const tmpPath = `${MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, MANIFEST_PATH);
  console.log(
    `📝 [Manifest] 実寸を書き出し: ${MANIFEST_PATH} (${Object.keys(sorted).length} images)`
  );
}

/**
 * 既存 manifest を読み込む。
 *
 * 元画像がローカルに無い画像（別マシンで追加された等）の実寸を
 * 失わないよう、生成結果は既存 manifest にマージする。
 */
function readImageManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("JSON のルートがオブジェクトではありません");
    }
    return parsed;
  } catch (err) {
    // 壊れた manifest を空で上書きすると、`images:publish --prune` が
    // R2 上の正常な画像を削除してしまう。復旧は手動に任せて中断する。
    throw new Error(
      `${MANIFEST_PATH} を読み込めませんでした。破損している可能性があります: ${err.message}`
    );
  }
}

/**
 * 画像最適化メイン処理
 */
export async function optimizeImages({ allowEmpty = false, cleanup = false } = {}) {
  // 1. ブログ画像用フォルダを md ファイルと同期
  syncBlogFolders();

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const imageFiles = getAllImageFiles(BASE_IMAGE_DIR);

  // 元画像は Git 管理外（ローカルのみ）なので、新規クローンや CI では
  // 1 枚も存在しないことがある。その状態で cleanup や manifest の書き出しを
  // 行うと、コミット済みの manifest と optimized を消してしまうため何もしない。
  if (imageFiles.length === 0 && !allowEmpty) {
    console.log(
      "ℹ️  元画像が見つからないため画像最適化をスキップしました（manifest / optimized はそのまま保持）"
    );
    return { processedCount: 0, skipped: true };
  }

  // 2. 元画像が削除された WebP をクリーンアップ
  //    部分クローンで他マシンぶんの optimized を消さないよう、明示指定時のみ実行する。
  const shouldCleanup = cleanup || allowEmpty;
  if (shouldCleanup) {
    const removed = cleanupOrphanOptimizedFiles();
    if (removed > 0) {
      console.log(`🧹 [Clean] 不要な最適化ファイルを ${removed} 件削除しました`);
    }
  }

  console.log("🚀 Starting image optimization with sharp...");
  let processedCount = 0;
  // ローカルに無い画像のエントリを保持するため、既存 manifest を引き継ぐ。
  // --allow-empty は「すべての画像を意図的に消した」ときの明示フラグ。
  const previousManifest = allowEmpty ? {} : readImageManifest();
  const manifest = { ...previousManifest };

  // 明示的にクリーンアップしたときだけ、元画像が消えたエントリも manifest から落とす
  if (cleanup && !allowEmpty) {
    for (const key of Object.keys(manifest)) {
      if (!originalExistsForKey(key)) {
        delete manifest[key];
      }
    }
  }

  for (const inputPath of imageFiles) {
    // ファイル名からは元の拡張子で取り除く
    // （`IMG_1234.JPG` を `IMG_1234.JPG-thumb.webp` にしてしまわないため）
    const originalExt = path.extname(inputPath);
    const fileName = path.basename(inputPath);
    const baseName = path.basename(inputPath, originalExt);

    const relativeDir = path.relative(BASE_IMAGE_DIR, path.dirname(inputPath));
    const relativeImagePath = path
      .relative(BASE_IMAGE_DIR, inputPath)
      .split(path.sep)
      .join("/");
    const targetOutputDir = relativeDir
      ? path.join(OUTPUT_DIR, relativeDir)
      : OUTPUT_DIR;

    if (!fs.existsSync(targetOutputDir)) {
      fs.mkdirSync(targetOutputDir, { recursive: true });
    }

    const originalStat = fs.statSync(inputPath);
    const originalSize = originalStat.size;

    // 元画像の実寸と EXIF 回転を先に読む。
    // sharp の autoOrient は既定で無効なので、`.rotate()` を明示しないと
    // スマホ写真が横向きのまま出力される（manifest の縦横も食い違う）。
    const metadata = await sharp(inputPath).metadata();
    const orientation = metadata.orientation;
    const needsOrientation =
      typeof orientation === "number" && orientation >= 2;
    const swapsAxes = typeof orientation === "number" && orientation >= 5;
    const orientedWidth = swapsAxes ? metadata.height : metadata.width;
    const orientedHeight = swapsAxes ? metadata.width : metadata.height;
    const previousEntry = previousManifest[relativeImagePath];

    // 既に各サイズの最適化ファイルが存在し、更新日時が元画像以降ならスキップ（高速化）
    let needOptimization = false;
    for (const size of SIZES) {
      const outputFilePath = path.join(targetOutputDir, `${baseName}-${size.name}.webp`);
      if (!fs.existsSync(outputFilePath)) {
        needOptimization = true;
        break;
      }
      const outputStat = fs.statSync(outputFilePath);
      if (outputStat.mtimeMs < originalStat.mtimeMs) {
        needOptimization = true;
        break;
      }
    }

    // EXIF 回転を適用する前に生成した画像は、向きを直すため作り直す
    if (needsOrientation && previousEntry?.orientationApplied !== true) {
      needOptimization = true;
    }

    if (needOptimization) {
      console.log(
        `\n📸 Processing: ${path.join(relativeDir, fileName)} (${(
          originalSize /
          1024 /
          1024
        ).toFixed(2)} MB)`
      );

      for (const size of SIZES) {
        const targetWidth = Math.min(size.width, orientedWidth || size.width);
        const outputFileName = `${baseName}-${size.name}.webp`;
        const outputPath = path.join(targetOutputDir, outputFileName);

        await sharp(inputPath)
          .rotate()
          .resize({ width: targetWidth, withoutEnlargement: true })
          .webp({ quality: size.quality, effort: 4 })
          .toFile(outputPath);

        const newSize = fs.statSync(outputPath).size;
        console.log(
          `  -> Generated ${path.join(relativeDir, outputFileName)}: ${(
            newSize / 1024
          ).toFixed(1)} KB (w: ${targetWidth}px)`
        );
      }

      processedCount++;
    }

    // 元画像の実寸（EXIF 回転を適用した縦横）を記録する。
    // `<img>` の width / height 属性に使い、lazy 読み込み時のレイアウトシフトを防ぐ。
    manifest[relativeImagePath] = {
      ...(needsOrientation ? { orientationApplied: true } : {}),
      ...(orientedWidth && orientedHeight
        ? { width: orientedWidth, height: orientedHeight }
        : {}),
      ...Object.fromEntries(
        SIZES.map((size) => [
          size.name,
          Math.min(size.width, orientedWidth || size.width),
        ])
      ),
    };
  }

  // 終了後に空ディレクトリを再クリーンアップ
  if (shouldCleanup) {
    cleanupOrphanOptimizedFiles();
  }

  writeImageManifest(manifest);

  if (processedCount > 0) {
    console.log(`\n✨ Finished optimizing ${processedCount} images!`);
  } else {
    console.log("✨ All images are already up-to-date.");
  }

  return { processedCount, skipped: false };
}

// スクリプト直接実行時
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  optimizeImages({
    allowEmpty: process.argv.includes("--allow-empty"),
    cleanup: process.argv.includes("--cleanup"),
  }).catch((err) => {
    console.error("Error optimizing images:", err);
    process.exit(1);
  });
}
