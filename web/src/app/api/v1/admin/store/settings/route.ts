import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { saveSettings, settings, settingsBody } from "@/server/store/catalog";
import { emailStatus } from "@/server/store/email";
import { onlineReady, onlineTestMode } from "@/server/store/pesapal";

const view = () => json({ settings: settings(), online: onlineReady() ? (onlineTestMode() ? "test" : "live") : "off", email: emailStatus() });
export const GET = adminRoute(view);
export const PUT = adminRoute(async (c) => { saveSettings(await c.body(settingsBody)); return view(); });
