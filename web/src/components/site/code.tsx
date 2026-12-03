import type { CSSProperties, ReactNode } from "react";

// Developer page pieces: code windows whose lines type in as they scroll into view, and a webhook retry timeline.

function paint(line: string): ReactNode {
  if (/^\s*\/\//.test(line)) return <span className="text-white/40">{line}</span>;
  return line.split(/("(?:[^"\\]|\\.)*")/g).map((part, i) =>
    part.startsWith('"') ? <span key={i} className="text-[#f3d28a]">{part}</span> : <span key={i}>{part}</span>);
}

/** A code window. With `head`, the first line is the request and is highlighted. */
export function CodeCard({ title, lines, head = true, className = "" }: { title: string; lines: string[]; head?: boolean; className?: string }) {
  return (
    <div data-reveal className={`overflow-hidden rounded-2xl bg-[#06292b] text-white shadow-[0_2rem_4rem_-2rem_rgb(0_0_0/0.8)] ring-1 ring-white/12 ${className}`}>
      <div className="flex h-9 items-center gap-1.5 bg-[#0d3335] px-4">
        {[0, 1, 2].map((k) => <span key={k} className="size-2.5 rounded-full bg-white/25" />)}
        <span className="ml-3 truncate font-mono text-xs text-white/55">{title}</span>
      </div>
      <pre className="overflow-x-auto px-5 py-4 font-mono text-[0.8rem] leading-[1.7] md:text-[0.85rem]">
        <code>
          {lines.map((l, i) => (
            <span key={i} className={`code-line block ${i === 0 && head ? "font-semibold text-brand-hi" : "text-white/85"}`} style={{ "--l": i } as CSSProperties}>{l === "" ? " " : i === 0 && head ? l : paint(l)}</span>
          ))}
          <span className="code-caret inline-block h-4 w-2 translate-y-0.5 bg-brand-hi" aria-hidden="true" />
        </code>
      </pre>
    </div>
  );
}

const WAITS = ["5 s", "30 s", "2 min", "10 min", "1 h", "6 h"];

/** When an endpoint doesn't answer 2xx, the delivery is tried again after each of these waits, then marked failed. */
export function RetryTimeline() {
  return (
    <div data-reveal className="rounded-2xl bg-white/6 p-6 ring-1 ring-white/12">
      <p className="text-sm font-medium text-brand-hi">If your system doesn&apos;t answer with a 2xx</p>
      <p className="mt-1 text-white/80">DELVE tries again after each wait, then marks the delivery failed.</p>
      <div className="retry relative mt-8 pb-1">
        <div className="absolute left-[calc(100%/14)] right-[calc(100%/14)] top-[0.55rem] h-0.5 rounded-full bg-white/15">
          <div className="retry-fill absolute inset-0 origin-left rounded-full bg-brand-hi" />
        </div>
        <ol className="relative grid grid-cols-7">
          {["Sent", ...WAITS].map((w, i) => (
            <li key={w} className="flex flex-col items-center gap-2" style={{ "--at": i / WAITS.length } as CSSProperties}>
              <span className="grid size-[1.2rem] place-items-center rounded-full bg-ink ring-2 ring-white/25">
                <span className="retry-node size-2 rounded-full bg-brand-hi" />
              </span>
              <span className="whitespace-nowrap font-mono text-[0.7rem] text-white/70 sm:text-xs">{w}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
