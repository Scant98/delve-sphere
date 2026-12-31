import type { Metadata } from "next";
import { cookies } from "next/headers";
import { authFonts } from "../fonts";
import { SignIn } from "@/components/auth/sign-in";
import { COOKIE } from "@/server/auth";
import { settings } from "@/server/store/catalog";

export const metadata: Metadata = { title: "Sign in" };
export default async function Page() {
  // Only says whether it is worth asking /me; the API decides who is signed in.
  const signedIn = (await cookies()).has(COOKIE);
  return <SignIn fonts={authFonts} signedIn={signedIn} whatsapp={settings().whatsapp.replace(/\D/g, "")} />;
}
