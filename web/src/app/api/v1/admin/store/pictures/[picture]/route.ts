import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { deletePicture, makeMainPicture } from "@/server/store/catalog";

export const PATCH = adminRoute((c) => json({ product: makeMainPicture(c.params.picture) }));
export const DELETE = adminRoute((c) => json({ product: deletePicture(c.params.picture) }));
