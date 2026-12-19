"use client";

import { useEffect } from "react";

export default function ScrollRestoration() {
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }

    // ハッシュ付き URL（#section）はブラウザのアンカージャンプを優先する。
    // ここで scrollTo(0, 0) すると目次リンクの直リンクが壊れる。
    if (window.location.hash) {
      return;
    }

    window.scrollTo(0, 0);
  }, []);

  return null;
}
