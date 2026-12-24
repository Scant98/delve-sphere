import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { orderList } from "@/server/store/orders";

export const GET = adminRoute(() => json({ orders: orderList() }));
