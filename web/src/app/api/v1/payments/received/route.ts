import { json, route } from "@/server/http";
import { moneyView } from "@/server/paymatch";

export const GET = route({ roles: ["cashier", "manager", "owner", "accountant"] }, (c) => json(moneyView(c.biz)));
