// Android before 0.5.0 knows only the six standard payment methods, and silently skips an order it cannot read: a bill paid by a
// method the business added would still look unpaid there and could be collected twice. Those versions sent OkHttp's own User-Agent
// (later ones say DELVE-POS/<version>), and are told "card" instead. Quotes inside JSON strings are escaped, so typed text never matches.
export const isOldApp = (req: Request) => /^okhttp\//i.test(req.headers.get("user-agent") ?? "");
export const forOldApp = (json: string) => json.replace(/"method":"[0-9a-f]{8}-[0-9a-f-]{27}"/gi, '"method":"card"');
export async function oldAppResponse(r: Response) {
  if (!r.headers.get("content-type")?.includes("application/json")) return r;       // the event stream does this itself
  return new Response(forOldApp(await r.text()), { status: r.status, headers: r.headers });
}
