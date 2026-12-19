import { Caveat, Inter, Rubik } from "next/font/google";

/**
 * サイト共通のフォント。
 *
 * `next/font/google` は同じフォントでも呼び出しごとに別の @font-face を
 * 生成するため、ページやコンポーネントごとに `Inter()` を呼ぶと CSS が
 * 重複する。ここで 1 度だけ生成して使い回す。
 */
export const inter = Inter({ subsets: ["latin"] });

export const caveat = Caveat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

/** トップページの IntroText のみで使うフォント */
export const rubik = Rubik({ subsets: ["latin"] });
