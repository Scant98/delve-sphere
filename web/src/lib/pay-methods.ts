// The business's own payment methods (SPEC §3), read the same way by the back office, the till and the server.
import { METHOD_LABEL, METHOD_SHORT } from "./money.ts";
import { PAYMENT_METHODS, type Business, type PayMethod } from "./types.ts";

type Has = Pick<Business, "paymentMethods" | "payMethods"> | null | undefined;
export const isStandard = (id: string) => (PAYMENT_METHODS as readonly string[]).includes(id);
export const standardMethods = (on: (id: string) => boolean = () => true): PayMethod[] => PAYMENT_METHODS.map((id) => ({ id, needsRef: id !== "cash", on: on(id) }));

/** Every method, removed ones too. A till that has not synced since the update only knows which standard ones are on. */
export const allMethods = (b: Has): PayMethod[] => b?.payMethods ?? standardMethods((id) => !b?.paymentMethods?.length || b.paymentMethods.includes(id));
/** What the settings list. */
export const currentMethods = (b: Has) => allMethods(b).filter((m) => !m.removed);
/** What the till offers. */
export const offeredMethods = (b: Has) => currentMethods(b).filter((m) => m.on);
/** The name to show. `standard` gives the standard names (the till passes its translations). */
export const methodName = (b: Has, id: string, standard: (id: string) => string = (x) => METHOD_LABEL[x]) =>
  allMethods(b).find((m) => m.id === id)?.name ?? (isStandard(id) ? standard(id) : id);
export const methodShort = (b: Has, id: string) => methodName(b, id, (x) => METHOD_SHORT[x]);
