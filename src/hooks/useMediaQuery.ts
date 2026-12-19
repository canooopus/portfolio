"use client";

import { useSyncExternalStore } from "react";

type MediaQueryOptions = {
  defaultValue?: boolean;
};

export function useMediaQuery(query: string, options: MediaQueryOptions = {}): boolean {
  const defaultValue = options.defaultValue ?? false;

  return useSyncExternalStore(
    (callback) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", callback);
      return () => mql.removeEventListener("change", callback);
    },
    () => window.matchMedia(query).matches,
    () => defaultValue,
  );
}
