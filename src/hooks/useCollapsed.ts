import { useCallback, useState } from "react";

// A UI preference only, so the web view's own storage is enough; no need for the Rust side.
const STORAGE_KEY = "collapsedCards";

function readCollapsed(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

/** Whether the card with this id is folded to its header; remembered between starts. */
export function useCollapsed(id: string) {
  const [collapsed, setCollapsed] = useState(() => readCollapsed().has(id));

  const toggle = useCallback(() => {
    const next = !collapsed;
    const ids = readCollapsed();
    if (next) ids.add(id);
    else ids.delete(id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    setCollapsed(next);
  }, [collapsed, id]);

  return { collapsed, toggle };
}
