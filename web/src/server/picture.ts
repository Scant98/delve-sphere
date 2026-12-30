// Uploaded photographs. Every one is decoded and re-encoded: only a clean WebP is stored or served, and hidden data (location, camera) is dropped.
import { bad, unprocessable } from "./http.ts";

export async function readBytes(req: Request, max: number) {
  const big = () => bad(`The picture is too big. Use one under ${Math.floor(max / 1024 / 1024)} MB.`);
  if (Number(req.headers.get("content-length")) > max) throw big();
  const chunks: Uint8Array[] = []; let size = 0;
  for await (const c of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) { size += c.length; if (size > max) throw big(); chunks.push(c); }
  if (!size) throw bad("No picture was sent");
  return Buffer.concat(chunks);
}
export const FORMATS = ["jpeg", "png", "webp", "avif", "heif", "gif"];
export const unreadable = () => unprocessable("This file is not a picture we can read. Use a JPG, PNG or WebP.");

const FULL = 800, SMALL = 192, LEAST = 240;
/** A dish photograph becomes a square: cut from the middle, or, for a cut-out on a clear background, kept whole. */
export async function readDishPicture(req: Request) {
  const bytes = await readBytes(req, 4 * 1024 * 1024), sharp = (await import("sharp")).default, open = () => sharp(bytes, { limitInputPixels: 60_000_000 });
  let w = 0, h = 0, data: Buffer, small: Buffer;
  try {
    const m = await open().metadata(); w = m.width; h = m.height;
    if (!FORMATS.includes(m.format ?? "")) throw new Error("format");
    const clear = m.hasAlpha && !(await open().stats()).isOpaque, side = Math.min(FULL, clear ? Math.max(w, h) : Math.min(w, h));
    data = await open().rotate().resize(side, side, clear ? { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } } : { fit: "cover" }).webp({ quality: 84 }).toBuffer();
    small = await sharp(data).resize(SMALL, SMALL).webp({ quality: 80 }).toBuffer();
  } catch { throw unreadable(); }
  if (Math.min(w, h) < LEAST) throw unprocessable(`The picture is too small. Use one of at least ${LEAST} by ${LEAST} pixels.`);
  return { data, small };
}
