// A phone photograph is 3 to 8 MB. It is cut to a square and made small here, before it is sent: quick on a weak connection, and under the 256 KB the server's proxy lets through.
const SIDE = 800, MOST = 240 * 1024;
const blobOf = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));

/** Null when the browser cannot read the file as a picture. */
export async function shrinkPhoto(file: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement("canvas"), g = c.getContext("2d");
    if (!w || !h || !g) return null;
    const draw = (whole: boolean, ground?: string) => {
      const from = whole ? Math.max(w, h) : Math.min(w, h), side = Math.min(SIDE, from), k = side / from;
      c.width = c.height = side; g.imageSmoothingQuality = "high";
      if (ground) { g.fillStyle = ground; g.fillRect(0, 0, side, side); }
      g.drawImage(img, (side - w * k) / 2, (side - h * k) / 2, w * k, h * k);
    };
    draw(false);
    // A cut-out on a clear background is kept whole. A square picture without clear parts has none in its corners either.
    const px = g.getImageData(0, 0, c.width, c.height).data; let clear = false;
    for (let i = 3; i < px.length && !clear; i += 4 * 97) clear = px[i] < 250;
    if (clear) draw(true);
    for (const type of clear ? ["image/webp"] : ["image/webp", "image/jpeg"]) for (const q of [0.88, 0.75, 0.6]) {
      const b = await blobOf(c, type, q);
      if (b?.type === type && b.size <= MOST) return b;   // Safari cannot make WebP and hands back a PNG
    }
    if (clear) { draw(true, "#ffffff"); const b = await blobOf(c, "image/jpeg", 0.8); if (b && b.size <= MOST) return b; }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
