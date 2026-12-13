"use client";

import { useCallback, useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((element) => element.tabIndex !== -1);
}

/**
 * モーダル表示中のフォーカスを管理する。
 *
 * - 開いたらコンテナ（または最初の操作要素）へフォーカスを移す
 * - Tab / Shift+Tab をコンテナ内に閉じ込める
 * - 閉じたら開く前にフォーカスしていた要素へ戻す
 *
 * `restoreFocus` は AnimatePresence の `onExitComplete` など、
 * 退場アニメーション後に呼ぶ想定。
 */
export function useDialogFocus(isOpen: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const rafId = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;

      const focusable = getFocusableElements(container);
      (focusable[0] ?? container).focus({ preventScroll: true });
    });

    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab") return;

      const container = containerRef.current;
      if (!container) return;

      const focusable = getFocusableElements(container);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const restoreFocus = useCallback(() => {
    triggerRef.current?.focus({ preventScroll: true });
    triggerRef.current = null;
  }, []);

  return { containerRef, restoreFocus };
}
