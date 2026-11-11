// Africa/Dar_es_Salaam is UTC+3 all year (no DST).
const EAT = 3 * 3600_000;
export const DAY = 86_400_000;
export const eatDayStart = (ms: number) => Math.floor((ms + EAT) / DAY) * DAY - EAT;
export const eatDate = (ms: number) => new Date(ms + EAT).toISOString().slice(0, 10);
export const eatDateToMs = (d: string) => Date.parse(`${d}T00:00:00Z`) - EAT;
