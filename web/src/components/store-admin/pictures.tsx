"use client";
import { useRef, useState, type ReactNode } from "react";
import { ApiRequestError } from "@/lib/client";
import { cx } from "../ui";

/** Sends one image file as the request body. */
export async function sendPicture<T>(path: string, file: File, method = "POST"): Promise<T> {
  const res = await fetch(`/api/v1${path}`, { method, body: file, headers: { "content-type": file.type || "application/octet-stream" } }).catch(() => { throw new ApiRequestError(0, "network", "Cannot reach the server. Check your connection."); });
  const data = await res.json().catch(() => ({})) as T & { error?: string; message?: string };
  if (!res.ok) throw new ApiRequestError(res.status, data.error ?? "error", data.message ?? `Upload failed (${res.status})`);
  return data;
}
/** Click, or drop pictures anywhere on the area. */
export function DropArea({ onFiles, multiple = true, busy, className, children, label }: { onFiles: (f: File[]) => void; multiple?: boolean; busy?: boolean; className?: string; children: ReactNode; label: string }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files].filter((x) => x.type.startsWith("image/")); if (f.length && !busy) onFiles(multiple ? f : f.slice(0, 1)); }}>
      <button type="button" aria-label={label} disabled={busy} onClick={() => input.current?.click()} className={cx("grid w-full place-items-center rounded-xl border border-dashed text-center text-sm transition-colors disabled:opacity-60", over ? "border-teal bg-tint" : "border-signal/50 hover:border-teal", className)}>{busy ? "Uploading…" : children}</button>
      <input ref={input} type="file" accept="image/*" multiple={multiple} hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
    </div>
  );
}
