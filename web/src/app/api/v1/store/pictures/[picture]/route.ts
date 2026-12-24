import { notFound, route } from "@/server/http";
import { pictureFile } from "@/server/store/catalog";

// Ids are random and a picture never changes, so browsers may keep it for good.
export const GET = route({ public: true }, (c) => {
  const data = pictureFile(c.params.picture);
  if (!data) throw notFound("Picture");
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
});
