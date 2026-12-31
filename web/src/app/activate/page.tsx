import { redirect } from "next/navigation";

/** Handoffs from DELVE name this address. The same key now opens the guided setup. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams, keep = new URLSearchParams();
  for (const k of ["code", "username"]) if (typeof q[k] === "string") keep.set(k, q[k]);
  redirect(keep.size ? `/signup?${keep}` : "/signup");
}
