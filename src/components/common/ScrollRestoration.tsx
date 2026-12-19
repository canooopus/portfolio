"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export default function ScrollRestoration() {
  const pathname = usePathname();

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }

    // ハッシュ付き URL（#section）はブラウザのアンカージャンプを優先する。
    // ここで scrollTo(0, 0) すると目次リンクの直リンクが壊れる。
    if (window.location.hash) {
      return;
    }

    // ホームはイントロ演出側がスクロール位置を管理する。
    if (pathname === "/") {
      return;
    }

    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
