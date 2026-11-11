import { adminRoute, overview } from "@/server/admin";
import { readTx } from "@/server/db";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const GET = adminRoute(() => json(readTx(() => overview())));
