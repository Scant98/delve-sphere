/** Relays live under this name only. The till's page may talk to no other local address (next.config.ts), so a wrong or hostile setting can never send orders elsewhere. */
export const RELAY_ZONE = "relay.delve.africa";
export const isRelayUrl = (s: string, dev = false): boolean => {
  try {
    const u = new URL(s);
    if (u.origin !== s) return false;
    return (u.protocol === "https:" && u.hostname.endsWith(`.${RELAY_ZONE}`)) || (dev && u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname));
  } catch { return false; }
};
