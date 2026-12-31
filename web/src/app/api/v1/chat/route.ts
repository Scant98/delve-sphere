import { json, route } from "@/server/http";
import { chatView } from "@/server/connect";

export const GET = route({ roles: ["kitchen", "waiter", "cashier", "manager", "owner"] }, (c) => json(chatView(c.biz, c.staff)));
