import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { arrived, asRider } from "@/server/riders";

export const POST = route({ public: true }, (c) => { const id = pathId(c); return json(asRider(c.req, (r) => tx(() => arrived(r, id)))); });
