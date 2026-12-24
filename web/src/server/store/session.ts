import { cookies } from "next/headers";
import { CUSTOMER_COOKIE, customerByToken } from "./customers";

/** The signed-in customer, for shop pages. */
export const currentShopper = async () => customerByToken((await cookies()).get(CUSTOMER_COOKIE)?.value);
/** Only ever send people back to a shop page. */
export const safeNext = (v: string | string[] | undefined) => (typeof v === "string" && /^\/hardware(\/[\w./-]*)?$/.test(v) ? v : "/hardware/account");
