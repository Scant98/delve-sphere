import { run } from "../db.ts";
import { syncSalesDay } from "./ledger.ts";

/** Post the day's sales with the payment, but never let the books stop a sale: month end re-posts every day and checks it against the till. */
export function postSales(businessId: string, day: string, now: number) {
  run("SAVEPOINT books");
  try { syncSalesDay(businessId, day, now); }
  catch (e) { run("ROLLBACK TO books"); console.error(`[books] sales of ${day} not posted for ${businessId}`, e); }
  run("RELEASE books");
}
