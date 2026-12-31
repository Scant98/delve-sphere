import { json, route } from "@/server/http";
import { asRider, forgetPlace, placeBody, setPlace } from "@/server/riders";

export const PUT = route({ public: true }, async (c) => { const b = await c.body(placeBody); return json(asRider(c.req, (r) => setPlace(r, b))); });
export const DELETE = route({ public: true }, (c) => json(asRider(c.req, forgetPlace)));
