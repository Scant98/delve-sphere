import type { Metadata } from "next";
import { cookies } from "next/headers";
import { authFonts } from "../fonts";
import { SignUp } from "@/components/auth/sign-up";
import { COOKIE } from "@/server/auth";
import { settings } from "@/server/store/catalog";

export const metadata: Metadata = { title: "Set up your restaurant" };
export default async function Page() {
  // Only says whether it is worth asking /me; the API decides who is signed in.
  const signedIn = (await cookies()).has(COOKIE);
  return <SignUp fonts={authFonts} signedIn={signedIn} whatsapp={settings().whatsapp.replace(/\D/g, "")} />;
}
