import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { adminCustomers } from "@/server/store/customers";

export const GET = adminRoute(() => json({ customers: adminCustomers() }));
