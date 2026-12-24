import { z } from "zod";
import { adminRoute } from "@/server/admin";
import { ApiError, json, unprocessable } from "@/server/http";
import { emailReady, sendTest } from "@/server/store/email";

/** Sends one test email and reports what the email service said. */
export const POST = adminRoute(async (c) => {
  const { to } = await c.body(z.object({ to: z.email("enter a valid email address").max(200) }));
  if (!emailReady()) throw unprocessable("Email is not set up on the server yet");
  try { await sendTest(to); } catch (e) { throw new ApiError(502, "email_failed", `The email was not sent: ${(e as Error).message}`); }
  return json({ ok: true });
});
