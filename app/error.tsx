"use client";

import { useEffect } from "react";
import { useMenu } from "@/context/MenuContext";
import { caveat } from "@/lib/fonts";

// マーカーのスタイル定義（水色・スカイブルー系）
const markerStyle: React.CSSProperties = {
  background:
    "linear-gradient(102deg, rgba(186, 230, 253, 0.95) 0%, rgba(186, 230, 253, 0.35) 50%, rgba(186, 230, 253, 0.95) 100%)",
  color: "rgb(23 23 23)", // text-neutral-900相当
  padding: "0 0.4em",
  borderRadius: "1.8em 0.6em 1.4em 0.8em / 0.8em 1.3em 0.7em 1.4em",
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

export default function Error({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { setIsReady, setShowFooter } = useMenu();

  useEffect(() => {
    // 必要に応じてコンソール等にエラーを出力
    console.error(error);

    setIsReady(true);
    setShowFooter(false);

    return () => {
      setShowFooter(true);
    };
  }, [error, setIsReady, setShowFooter]);

  return (
    <div
      data-hide-footer
      className={`w-full min-h-[75vh] flex flex-col justify-center items-start selection:bg-blue-100 ${caveat.className}`}
    >
      <main className="max-w-2xl w-full mx-auto px-6 pt-20 pb-16 md:pt-32 flex flex-col items-start justify-center">
        <div className="w-full">
          {/* タイトル */}
          <h2 className="text-3xl md:text-4xl -rotate-1 origin-left text-neutral-800 mb-6">
            <mark style={markerStyle}>Something went wrong ...</mark>
          </h2>

          {/* サブタイトル */}
          <p className="text-xl md:text-2xl text-neutral-500 origin-left leading-relaxed">
            An unexpected error occurred. Please try again later.
          </p>
        </div>
      </main>
    </div>
  );
}