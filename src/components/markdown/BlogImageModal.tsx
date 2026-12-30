"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Image } from "@/components/common/Image";
import { resolveLargeVariant } from "@/lib/imageVariants";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useScrollLock } from "@/hooks/useScrollLock";
import { useDialogFocus } from "@/hooks/useDialogFocus";

interface SelectedImage {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

export default function BlogImageModal() {
  const [selectedImage, setSelectedImage] = useState<SelectedImage | null>(
    null,
  );
  const mounted = useIsMounted();
  const { unlockScroll } = useScrollLock(Boolean(selectedImage));
  const close = useCallback(() => setSelectedImage(null), []);
  const { containerRef, restoreFocus } = useDialogFocus(
    Boolean(selectedImage),
    close
  );

  const handleExitComplete = () => {
    unlockScroll();
    restoreFocus();
  };

  useEffect(() => {
    const handleImageClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName.toLowerCase() === "img") {
        const img = target as HTMLImageElement;

        // リンクで囲まれている画像（a:has(img)）はモーダル対象外
        if (img.closest("a")) {
          return;
        }

        e.preventDefault();

        // 最適化画像の場合は large サイズへ昇格して高解像度表示
        const highResSrc = resolveLargeVariant(img.currentSrc || img.src);

        const altText = img.alt || img.getAttribute("title") || "";

        // 元画像の縦横比をモーダルにも渡し、large 読み込み時のレイアウトシフトを防ぐ
        const width =
          Number(img.getAttribute("width")) || img.naturalWidth || undefined;
        const height =
          Number(img.getAttribute("height")) || img.naturalHeight || undefined;

        setSelectedImage({
          src: highResSrc,
          alt: altText,
          width,
          height,
        });
      }
    };

    const container = document.querySelector(".blog-content");
    if (container) {
      container.addEventListener("click", handleImageClick as EventListener);
    }

    return () => {
      if (container) {
        container.removeEventListener(
          "click",
          handleImageClick as EventListener,
        );
      }
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    // onExitComplete でフェードアウト完了後にスクロールバーを元に戻す（閉じる際のカクつき防止）
    <AnimatePresence onExitComplete={handleExitComplete}>
      {selectedImage && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          role="dialog"
          aria-modal="true"
          aria-label={selectedImage.alt || "Image preview"}
          className="fixed inset-0 z-100 flex items-center justify-center bg-black/50 backdrop-blur-md p-4 md:p-8 cursor-zoom-out select-none"
          onClick={close}
        >
          <motion.div
            ref={containerRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className="relative max-w-5xl w-auto flex flex-col items-center cursor-zoom-out outline-none"
            onClick={close}
          >
            {/* 拡大前と同じ角丸・ボーダー・シャドウスタイルのまま拡大 */}
            <Image
              src={selectedImage.src}
              alt={selectedImage.alt}
              width={selectedImage.width}
              height={selectedImage.height}
              priority
              className="max-h-[85vh] max-w-[90vw] md:max-w-4xl w-auto h-auto object-contain rounded-2xl border border-white/10 shadow-2xl"
            />

            {/* Close ボタン */}
            <button
              onClick={close}
              className="mt-6 px-6 py-1.5 bg-[#E5E7EB] hover:bg-[#D1D5DB] text-[#4B5563] rounded-full transition-all duration-200 text-sm font-medium cursor-pointer active:scale-95"
            >
              Close
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
