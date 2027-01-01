import { json, PAYERS, route } from "@/server/http";
import { readTx } from "@/server/db";
import { tillReport } from "@/server/shifts";

export const GET = route({ roles: PAYERS }, (c) => json(readTx(() => tillReport(c.biz, c.req.nextUrl.searchParams.get("day")))));
