import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Glass } from "@/components/glass";
import { SignUp } from "@/components/auth/sign-up";
import { COOKIE } from "@/server/auth";
import { settings } from "@/server/store/catalog";

export const metadata: Metadata = { title: "Set up your restaurant" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams, one = (k: string) => (typeof q[k] === "string" ? q[k] : "");
  // Only says whether it is worth asking /me; the API decides who is signed in.
  const signedIn = (await cookies()).has(COOKIE);
  return <><SignUp code={one("code")} username={one("username")} signedIn={signedIn} whatsapp={settings().whatsapp.replace(/\D/g, "")} /><Glass /></>;
}
