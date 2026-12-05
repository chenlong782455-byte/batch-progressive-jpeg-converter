import type { ReactNode } from "react";

/** Render approved markdown links. Bare text would show [label](/path/) brackets. */
export function renderCopy(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!match) return part;
    return <a key={i} href={match[2]}>{match[1]}</a>;
  });
}
