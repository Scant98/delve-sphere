import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { resetLink } from "@/server/store/customers";

export const POST = adminRoute((c) => json({ path: resetLink(c.params.customer) }));
