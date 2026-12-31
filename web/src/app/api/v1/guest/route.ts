import { json, route } from "@/server/http";
import { asGuest, guestView } from "@/server/connect";

export const GET = route({ public: true }, (c) => json(asGuest(c.req, guestView)));
