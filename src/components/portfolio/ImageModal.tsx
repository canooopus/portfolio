"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Image } from "@/components/common/Image";
import { motion, AnimatePresence } from "framer-motion";
import { GalleryItem } from "@/data/portfolio/types";
import { useIsMounted } from "@/hooks/useIsMounted";
import { useScrollLock } from "@/hooks/useScrollLock";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { getImageIntrinsicSize } from "@/lib/imageVariants";

interface ImageModalProps {
  selectedItem: GalleryItem | null;
  onClose: () => void;
  caveatClass: string;
}

export function ImageModal({
  selectedItem,
  onClose,
  caveatClass,
}: ImageModalProps) {
  const mounted = useIsMounted();
  const { unlockScroll } = useScrollLock(Boolean(selectedItem));
  const { containerRef, restoreFocus } = useDialogFocus(
    Boolean(selectedItem),
    onClose
  );

  useEffect(() => {
    return () => {
      // モーダルがアンマウントされた場合もフォーカスを戻す
      restoreFocus();
    };
  }, [restoreFocus]);

  // 読み込み前に実寸比を予約し、画像ロード時の高さ変化で Close ボタンがズレるのを防ぐ
  const intrinsic = selectedItem
    ? getImageIntrinsicSize(selectedItem.src)
    : undefined;

  const handleExitComplete = () => {
    unlockScroll();
    restoreFocus();
  };

  if (!mounted) return null;

  return createPortal(
    // onExitComplete でフェードアウト完了後にスクロールバーとガターを復元
    <AnimatePresence onExitComplete={handleExitComplete}>
      {selectedItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          role="dialog"
          aria-modal="true"
          aria-label={selectedItem.description}
          className="fixed inset-0 z-100 flex items-center justify-center bg-black/30 backdrop-blur-md p-4 cursor-zoom-out select-none"
          onClick={onClose}
        >
          <motion.div
            ref={containerRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="relative max-w-xl w-full flex flex-col items-center outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 画像ボックス */}
            <div className="bg-white p-2 md:p-4 shadow-2xl rounded-sm">
              <Image
                src={selectedItem.src}
                alt={selectedItem.description}
                width={intrinsic?.width ?? 1200}
                height={intrinsic?.height ?? 900}
                sizes="(max-width: 768px) 90vw, 576px"
                className="max-h-[65vh] w-auto object-contain"
                priority
                variant="large"
              />
              <p
                className={`text-center mt-2 text-xl md:text-2xl text-neutral-800 ${caveatClass}`}
              >
                {selectedItem.description}
              </p>
            </div>

            {/* Close ボタン */}
            <button
              onClick={onClose}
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
