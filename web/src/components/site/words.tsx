import type { CSSProperties } from "react";

/** Splits a heading into words that rise in one after another: with the scroll reveal ([data-reveal] ancestor) or the hero
 *  copy (.reel-copy). Plain text for screen readers; without motion the words simply sit in place. */
export function Words({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <span key={i}><span className="w-word" style={{ "--w": i } as CSSProperties}>{w}</span>{i < words.length - 1 ? " " : ""}</span>
        ))}
      </span>
    </>
  );
}
