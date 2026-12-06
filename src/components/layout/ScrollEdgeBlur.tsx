"use client";

import { useEffect, useRef } from "react";

// ページ最上端・最下端からこの距離をスクロールする間で帯をフェードさせる
const FADE_DISTANCE = 80;

/**
 * ビューポート上端・下端の固定ブラー帯。
 *
 * コンテンツが帯の下を通過するときだけぼけ、
 * ページ最上端・最下端では滑らかに消える。
 */
export default function ScrollEdgeBlur() {
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const { scrollY, innerHeight } = window;
      const maxScroll = document.documentElement.scrollHeight - innerHeight;

      // 上端では 0 → スクロールすると 1
      const top = Math.min(1, Math.max(0, scrollY / FADE_DISTANCE));
      // 下端では 0 → 下端から離れると 1
      const bottom =
        maxScroll <= 0
          ? 0
          : Math.min(1, Math.max(0, (maxScroll - scrollY) / FADE_DISTANCE));

      if (topRef.current) {
        topRef.current.style.opacity = String(top);
      }
      if (bottomRef.current) {
        bottomRef.current.style.opacity = String(bottom);
      }
    };

    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  return (
    <>
      <div
        ref={topRef}
        aria-hidden="true"
        className="scroll-edge-blur scroll-edge-blur--top"
      />
      <div
        ref={bottomRef}
        aria-hidden="true"
        className="scroll-edge-blur scroll-edge-blur--bottom"
      />
    </>
  );
}
