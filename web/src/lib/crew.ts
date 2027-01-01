// The people who sign in on this device (SPEC §9). Kept apart from the till's data, so signing out leaves their boxes on the sign-in page.
// The server gives the list only to someone who has signed in; it never leaves the device.
import type { Business, Mate } from "./types.ts";

export interface Crew { code: string; business: string; team: Mate[] }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const CREW = "delve_team";
const ORDER: Mate["role"][] = ["waiter", "cashier", "kitchen"];

// The storage is reached inside each try: a browser that blocks it throws already on `localStorage`.
export function keepCrew(b: Pick<Business, "code" | "name">, team: Mate[] | undefined, s?: Store) {
  if (!team) return;   // a server from before 0.8
  const list = team.map(({ name, username, role }) => ({ name, username, role })).sort((x, y) => ORDER.indexOf(x.role) - ORDER.indexOf(y.role) || x.name.localeCompare(y.name));
  try { (s ?? localStorage).setItem(CREW, JSON.stringify({ code: b.code, business: b.name, team: list } satisfies Crew)); } catch { /* the username is typed instead */ }
}
export function keptCrew(s?: Store): Crew | null {
  try { const c = JSON.parse((s ?? localStorage).getItem(CREW) ?? "null") as Crew | null; return c && typeof c.code === "string" && Array.isArray(c.team) && c.team.length ? c : null; } catch { return null; }
}
export function forgetCrew(s?: Store) { try { (s ?? localStorage).removeItem(CREW); } catch { /* storage unavailable */ } }

/** "Neema Joseph" -> "NJ", "Asha" -> "A". */
export const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).map((w) => [...w][0]!.toUpperCase()).filter((_, i, all) => i === 0 || i === all.length - 1).join("");
