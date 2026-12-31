import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { fromProvider, received } from "@/server/paymatch";

// Signed, not signed in: see docs/API.md. 200 means "kept", also for a repeat, so the sender can stop trying.
export const POST = route({ public: true }, async (c) => json(await fromProvider(c.req, (biz, b) => tx(() => received(biz, b)))));
