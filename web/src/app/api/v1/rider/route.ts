import { json, route } from "@/server/http";
import { asRider, myRound } from "@/server/riders";

export const GET = route({ public: true }, (c) => json(asRider(c.req, myRound)));
