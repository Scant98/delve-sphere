import { json, route } from "@/server/http";
import { readTx } from "@/server/db";
import { me } from "@/server/attendance";

export const GET = route({ clock: true }, (c) => json(readTx(() => me(c.biz, c.staff))));
