"use client";

import { useEffect } from "react";

export default function TaskListScript() {
  useEffect(() => {
    const checkboxes = document.querySelectorAll<HTMLInputElement>(
      ".blog-content li input[type='checkbox']",
    );

    if (checkboxes.length === 0) return;

    checkboxes.forEach((checkbox) => {
      checkbox.disabled = false;
    });
  }, []);

  return null;
}
